import "dotenv/config";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PrismaClient } from "@prisma/client";
import { extractResumeText, extractStructuredEvidence, validateResumeEvidence } from "../services/resume-extraction.js";
import { validateResumeFileSignature } from "../services/resume-security.js";
import { runQueueConsumer } from "../services/queue-consumer.js";
import { createPrismaQueueEventInbox, withQueueEventIdempotency } from "../services/queue-idempotency.js";

const prisma = new PrismaClient();
const queueInbox = createPrismaQueueEventInbox(prisma);
const bucket = process.env.S3_RESUME_BUCKET;
const s3 = new S3Client({ region: process.env.AWS_REGION ?? "ap-south-1" });
const pollMs = Number(process.env.RESUME_EXTRACTION_POLL_MS ?? 5000);
const maxAttempts = Number(process.env.RESUME_EXTRACTION_MAX_ATTEMPTS ?? 3);

if (!bucket) throw new Error("S3_RESUME_BUCKET must be configured for the extraction worker.");
if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) throw new Error("RESUME_EXTRACTION_MAX_ATTEMPTS must be between 1 and 10.");

async function processResume(resume: { id: string; storageKey: string; mimeType: string; sizeBytes: number }): Promise<void> {
  const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: resume.storageKey }));
  if (!object.Body) throw new Error("Clean resume object has an empty body.");
  const bytes = Buffer.from(await object.Body.transformToByteArray());
  if (bytes.length !== resume.sizeBytes) throw new Error("Stored resume size does not match the database record.");
  validateResumeFileSignature(bytes, resume.mimeType);
  const { text, parser } = await extractResumeText(bytes, resume.mimeType);
  const evidence = extractStructuredEvidence(text, parser);
  if (!validateResumeEvidence(text, evidence)) throw new Error("Extracted resume fields failed source-evidence validation.");
  await prisma.resume.update({ where: { id: resume.id }, data: {
    extractionStatus: "COMPLETED", extractionStartedAt: null, extractedData: evidence, extractedAt: new Date(), extractionError: null
  } });
  try {
    await prisma.auditLog.create({ data: {
      action: "RESUME_EXTRACTION_COMPLETED", entityType: "RESUME", entityId: resume.id,
      metadata: { parser, textLength: evidence.textLength, skillCount: evidence.skills.length }
    } });
  } catch (error) { console.error("Unable to write extraction audit event:", error); }
}

async function runBatch(): Promise<void> {
  await prisma.resume.updateMany({
    where: { extractionStatus: "PROCESSING", extractionStartedAt: { lt: new Date(Date.now() - 15 * 60_000) } },
    data: { extractionStatus: "PENDING", extractionStartedAt: null, extractionError: "Previous extraction worker lease expired; retrying." }
  });
  const pending = await prisma.resume.findMany({
    where: { status: "AVAILABLE", extractionStatus: "PENDING", extractionAttempts: { lt: maxAttempts } },
    orderBy: { createdAt: "asc" }, take: 5
  });
  for (const item of pending) {
    const claimed = await prisma.resume.updateMany({
      where: { id: item.id, status: "AVAILABLE", extractionStatus: "PENDING", extractionAttempts: { lt: maxAttempts } },
      data: { extractionStatus: "PROCESSING", extractionStartedAt: new Date(), extractionAttempts: { increment: 1 }, extractionError: null }
    });
    if (claimed.count !== 1) continue;
    try {
      await processResume(item);
      console.info(`Resume ${item.id} extraction completed.`);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 1000) : "Unknown extraction error";
      await prisma.resume.update({ where: { id: item.id }, data: {
        extractionStatus: item.extractionAttempts + 1 >= maxAttempts ? "FAILED" : "PENDING",
        extractionStartedAt: null, extractionError: message
      } });
      console.error(`Resume ${item.id} extraction failed: ${message}`);
    }
  }
}


async function handleResumeExtractionEvent(resumeId: string): Promise<void> {
  const item = await prisma.resume.findUnique({ where: { id: resumeId } });
  if (!item || item.status !== "AVAILABLE" || item.extractionStatus !== "PENDING" || item.extractionAttempts >= maxAttempts) return;
  const claimed = await prisma.resume.updateMany({
    where: { id: resumeId, status: "AVAILABLE", extractionStatus: "PENDING", extractionAttempts: { lt: maxAttempts } },
    data: { extractionStatus: "PROCESSING", extractionStartedAt: new Date(), extractionAttempts: { increment: 1 }, extractionError: null }
  });
  if (claimed.count !== 1) return;
  const current = await prisma.resume.findUnique({ where: { id: resumeId } });
  if (!current) return;
  try {
    await processResume(current);
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 1000) : "Unknown extraction error";
    const attempts = current.extractionAttempts;
    await prisma.resume.update({ where: { id: resumeId }, data: {
      extractionStatus: attempts >= maxAttempts ? "FAILED" : "PENDING",
      extractionStartedAt: null, extractionError: message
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

console.info("TalentFlow resume extraction worker started.");
if (process.env.SQS_EXTRACTION_QUEUE_URL) {
  void runQueueConsumer({ queueUrl: process.env.SQS_EXTRACTION_QUEUE_URL, eventType: "resume.extraction.requested", handler: withQueueEventIdempotency(queueInbox, (event) => handleResumeExtractionEvent(event.aggregateId)), signal: controller.signal });
}
while (!stopping) {
  try { await runBatch(); }
  catch (error) { console.error("Resume extraction batch failed:", error); }
  await new Promise((resolve) => setTimeout(resolve, pollMs));
}
