import "dotenv/config";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PrismaClient } from "@prisma/client";
import { extractResumeText, extractStructuredEvidence, validateResumeEvidence } from "../services/resume-extraction.js";
import { validateResumeFileSignature } from "../services/resume-security.js";

const prisma = new PrismaClient();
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
    extractionStatus: "COMPLETED", extractionAttempts: { increment: 0 },
    extractionStartedAt: null, extractedData: evidence, extractedAt: new Date(), extractionError: null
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

let stopping = false;
async function shutdown(): Promise<void> {
  stopping = true;
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

console.info("TalentFlow resume extraction worker started.");
while (!stopping) {
  try { await runBatch(); }
  catch (error) { console.error("Resume extraction batch failed:", error); }
  await new Promise((resolve) => setTimeout(resolve, pollMs));
}
