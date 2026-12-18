import "dotenv/config";
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PrismaClient } from "@prisma/client";
import net from "node:net";
import { parseClamAVResponse, validateResumeFileSignature } from "../services/resume-security.js";
import { createQueueEvent, publishQueueEvent } from "../services/queue.js";
import { runQueueConsumer } from "../services/queue-consumer.js";
import { createPrismaQueueEventInbox, withQueueEventIdempotency } from "../services/queue-idempotency.js";

const prisma = new PrismaClient();
const queueInbox = createPrismaQueueEventInbox(prisma);
const bucket = process.env.S3_RESUME_BUCKET;
const region = process.env.AWS_REGION ?? "ap-south-1";
const clamdHost = process.env.CLAMAV_HOST ?? "127.0.0.1";
const clamdPort = Number(process.env.CLAMAV_PORT ?? 3310);
const pollMs = Number(process.env.RESUME_SCAN_POLL_MS ?? 5000);
const maxAttempts = Number(process.env.RESUME_SCAN_MAX_ATTEMPTS ?? 5);
const s3 = new S3Client({ region });

if (!bucket) throw new Error("S3_RESUME_BUCKET must be configured for the resume worker.");
if (!Number.isInteger(clamdPort) || clamdPort < 1 || clamdPort > 65535) throw new Error("CLAMAV_PORT must be a valid TCP port.");
if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 20) throw new Error("RESUME_SCAN_MAX_ATTEMPTS must be between 1 and 20.");

async function write(socket: net.Socket, chunk: Buffer): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    socket.write(chunk, (error) => error ? reject(error) : resolve());
  });
}

/** Sends a bounded resume buffer to clamd using the INSTREAM protocol. */
export async function scanBufferWithClamAV(buffer: Buffer): Promise<{ clean: boolean; signature?: string }> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: clamdHost, port: clamdPort });
    const response: Buffer[] = [];
    let settled = false;
    const finish = (error?: Error, result?: { clean: boolean; signature?: string }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (error) reject(error);
      else resolve(result!);
    };
    socket.setTimeout(30_000, () => finish(new Error("ClamAV scan timed out.")));
    socket.on("error", (error) => finish(error));
    socket.on("data", (chunk) => {
      response.push(Buffer.from(chunk));
      const text = Buffer.concat(response).toString("utf8");
      if (!text.includes("\0") && !text.includes("\n")) return;
      try {
        const parsed = parseClamAVResponse(text);
        finish(undefined, parsed);
      } catch (error) {
        finish(error instanceof Error ? error : new Error("Invalid ClamAV response."));
      }
    });
    socket.on("connect", () => {
      void (async () => {
        try {
          await write(socket, Buffer.from("zINSTREAM\0", "utf8"));
          const chunkSize = 64 * 1024;
          for (let offset = 0; offset < buffer.length; offset += chunkSize) {
            const chunk = buffer.subarray(offset, Math.min(offset + chunkSize, buffer.length));
            const length = Buffer.alloc(4);
            length.writeUInt32BE(chunk.length, 0);
            await write(socket, length);
            await write(socket, chunk);
          }
          await write(socket, Buffer.alloc(4));
        } catch (error) {
          finish(error instanceof Error ? error : new Error("Unable to stream file to ClamAV."));
        }
      })();
    });
  });
}

function encodedCopySource(key: string): string {
  return `/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

async function processResume(resume: { id: string; candidateId: string; storageKey: string; originalName: string; mimeType: string; sizeBytes: number; scanAttempts: number }): Promise<void> {
  const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: resume.storageKey }));
  if (!object.Body) throw new Error("Resume object has an empty body.");
  const bytes = Buffer.from(await object.Body.transformToByteArray());
  if (bytes.length !== resume.sizeBytes) throw new Error("Stored resume size does not match the database record.");
  try {
    validateResumeFileSignature(bytes, resume.mimeType);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Resume file signature validation failed.";
    await prisma.resume.update({ where: { id: resume.id }, data: { status: "REJECTED", scanStartedAt: null, scanNextAttemptAt: null, scanError: reason } });
    try { await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: resume.storageKey })); }
    catch (deleteError) { console.error("Invalid resume object remains in private quarantine for lifecycle cleanup:", deleteError); }
    try {
      await prisma.auditLog.create({ data: { action: "RESUME_REJECTED_INVALID_FILE", entityType: "RESUME", entityId: resume.id, metadata: { reason } } });
    } catch (auditError) { console.error("Unable to write invalid resume audit event:", auditError); }
    return;
  }
  const result = await scanBufferWithClamAV(bytes);

  if (!result.clean) {
    await prisma.resume.update({ where: { id: resume.id }, data: {
      status: "REJECTED", scanStartedAt: null,
      scanError: `Malware detected: ${result.signature ?? "unknown signature"}`
    } });
    try { await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: resume.storageKey })); }
    catch (error) { console.error("Rejected malware object remains in private quarantine for lifecycle cleanup:", error); }
    try {
      await prisma.auditLog.create({ data: { action: "RESUME_REJECTED_MALWARE", entityType: "RESUME", entityId: resume.id, metadata: { signature: result.signature ?? "unknown" } } });
    } catch (error) { console.error("Unable to write malware rejection audit event:", error); }
    return;
  }

  const safeKey = `resumes/clean/${resume.candidateId}/${resume.id}-${resume.originalName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100)}`;
  await s3.send(new CopyObjectCommand({
    Bucket: bucket, Key: safeKey, CopySource: encodedCopySource(resume.storageKey),
    ContentType: resume.mimeType, MetadataDirective: "REPLACE",
    Metadata: { candidateid: resume.candidateId, scanstatus: "clean", scannedat: new Date().toISOString() },
    ServerSideEncryption: "AES256"
  }));
  await prisma.resume.update({ where: { id: resume.id }, data: {
    storageKey: safeKey, status: "AVAILABLE", scanStartedAt: null, scanNextAttemptAt: null, scanError: null
  } });
  try {
    await publishQueueEvent(createQueueEvent("resume.extraction.requested", resume.id));
  } catch (queueError) {
    // Extraction's database claim loop remains the recovery path until the SQS consumer is enabled.
    console.error("Unable to publish resume extraction event; database fallback remains active:", queueError);
  }
  try { await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: resume.storageKey })); }
  catch (error) { console.error("Clean resume was released but quarantine cleanup failed:", error); }
  try {
    await prisma.auditLog.create({ data: { action: "RESUME_SCAN_CLEAN", entityType: "RESUME", entityId: resume.id, metadata: { storageKey: safeKey, engine: "ClamAV" } } });
  } catch (error) { console.error("Unable to write clean resume audit event:", error); }
}

async function runBatch(): Promise<void> {
  const staleBefore = new Date(Date.now() - 15 * 60_000);
  await prisma.resume.updateMany({
    where: { status: "SCANNING", scanStartedAt: { lt: staleBefore } },
    data: { status: "PENDING_SCAN", scanStartedAt: null, scanNextAttemptAt: new Date(), scanError: "Previous scan worker lease expired; retrying." }
  });
  const pending = await prisma.resume.findMany({
    where: { status: "PENDING_SCAN", scanAttempts: { lt: maxAttempts }, OR: [{ scanNextAttemptAt: null }, { scanNextAttemptAt: { lte: new Date() } }] },
    orderBy: { createdAt: "asc" }, take: 5
  });
  for (const item of pending) {
    const claim = await prisma.resume.updateMany({
      where: { id: item.id, status: "PENDING_SCAN", scanAttempts: { lt: maxAttempts }, OR: [{ scanNextAttemptAt: null }, { scanNextAttemptAt: { lte: new Date() } }] },
      data: { status: "SCANNING", scanStartedAt: new Date(), scanAttempts: { increment: 1 }, scanError: null }
    });
    if (claim.count !== 1) continue;
    try {
      await processResume({ ...item, scanAttempts: item.scanAttempts + 1 });
      console.info(`Resume ${item.id} scan completed.`);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 1000) : "Unknown scanning error";
      await prisma.resume.update({ where: { id: item.id }, data: {
        status: item.scanAttempts + 1 >= maxAttempts ? "SCAN_FAILED" : "PENDING_SCAN",
        scanStartedAt: null,
        scanNextAttemptAt: item.scanAttempts + 1 >= maxAttempts ? null : new Date(Date.now() + Math.min(60 * 60_000, 30_000 * (2 ** item.scanAttempts))),
        scanError: message
      } });
      console.error(`Resume ${item.id} scan failed: ${message}`);
    }
  }
}


async function handleResumeScanEvent(resumeId: string): Promise<void> {
  const item = await prisma.resume.findUnique({ where: { id: resumeId } });
  if (!item || item.status !== "PENDING_SCAN" || item.scanAttempts >= maxAttempts) return;
  if (item.scanNextAttemptAt && item.scanNextAttemptAt > new Date()) return;
  const claim = await prisma.resume.updateMany({
    where: { id: resumeId, status: "PENDING_SCAN", scanAttempts: { lt: maxAttempts },
      OR: [{ scanNextAttemptAt: null }, { scanNextAttemptAt: { lte: new Date() } }] },
    data: { status: "SCANNING", scanStartedAt: new Date(), scanAttempts: { increment: 1 }, scanError: null }
  });
  if (claim.count !== 1) return;
  const claimed = await prisma.resume.findUnique({ where: { id: resumeId } });
  if (!claimed) return;
  try {
    await processResume({ ...claimed, scanAttempts: claimed.scanAttempts });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 1000) : "Unknown scanning error";
    const attempts = claimed.scanAttempts;
    await prisma.resume.update({ where: { id: resumeId }, data: {
      status: attempts >= maxAttempts ? "SCAN_FAILED" : "PENDING_SCAN",
      scanStartedAt: null,
      scanNextAttemptAt: attempts >= maxAttempts ? null : new Date(Date.now() + Math.min(60 * 60_000, 30_000 * (2 ** Math.max(0, attempts - 1)))),
      scanError: message
    } });
    throw error;
  }
}

let stopping = false;
async function shutdown(): Promise<void> {
  stopping = true;
  controller.abort();
  await prisma.$disconnect();
  process.exit(0);
}
const controller = new AbortController();
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

console.info("TalentFlow resume security worker started.");
if (process.env.SQS_RESUME_QUEUE_URL) {
  void runQueueConsumer({ queueUrl: process.env.SQS_RESUME_QUEUE_URL, eventType: "resume.scan.requested", handler: withQueueEventIdempotency(queueInbox, (event) => handleResumeScanEvent(event.aggregateId)), signal: controller.signal });
}
while (!stopping) {
  try { await runBatch(); }
  catch (error) { console.error("Resume scan batch failed:", error); }
  await new Promise((resolve) => setTimeout(resolve, pollMs));
}
