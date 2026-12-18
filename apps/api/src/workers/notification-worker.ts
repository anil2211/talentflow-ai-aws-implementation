import "dotenv/config";
import nodemailer from "nodemailer";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const host = process.env.SMTP_HOST;
const port = Number(process.env.SMTP_PORT ?? 587);
const secure = process.env.SMTP_SECURE === "true" || port === 465;
const from = process.env.MAIL_FROM;
const maxAttempts = Number(process.env.EMAIL_MAX_ATTEMPTS ?? 5);
const pollMs = Number(process.env.EMAIL_POLL_MS ?? 5000);

if (!host || !from) throw new Error("SMTP_HOST and MAIL_FROM are required to run the notification worker.");
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("SMTP_PORT must be a valid TCP port.");
if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 20) throw new Error("EMAIL_MAX_ATTEMPTS must be between 1 and 20.");

const transporter = nodemailer.createTransport({
  host, port, secure,
  ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } } : {}),
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000
});

async function runBatch(): Promise<void> {
  await prisma.emailNotification.updateMany({
    where: { status: "PROCESSING", processingStartedAt: { lt: new Date(Date.now() - 15 * 60_000) } },
    data: { status: "PENDING", processingStartedAt: null, nextAttemptAt: new Date(), lastError: "Previous email worker lease expired; retrying." }
  });
  const pending = await prisma.emailNotification.findMany({
    where: { status: "PENDING", attempts: { lt: maxAttempts }, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: new Date() } }] },
    orderBy: { createdAt: "asc" }, take: 20
  });
  for (const item of pending) {
    const claimed = await prisma.emailNotification.updateMany({
      where: { id: item.id, status: "PENDING", attempts: { lt: maxAttempts }, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: new Date() } }] },
      data: { status: "PROCESSING", processingStartedAt: new Date(), attempts: { increment: 1 }, lastError: null }
    });
    if (claimed.count !== 1) continue;
    try {
      await transporter.sendMail({ from, to: item.recipient, subject: item.subject, text: item.text });
      await prisma.emailNotification.update({ where: { id: item.id }, data: { status: "SENT", processingStartedAt: null, nextAttemptAt: null, sentAt: new Date(), lastError: null } });
      console.info(`Notification ${item.id} sent.`);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 1000) : "Unknown SMTP delivery error";
      await prisma.emailNotification.update({ where: { id: item.id }, data: {
        status: item.attempts + 1 >= maxAttempts ? "FAILED" : "PENDING",
        processingStartedAt: null,
        nextAttemptAt: item.attempts + 1 >= maxAttempts ? null : new Date(Date.now() + Math.min(60 * 60_000, 30_000 * (2 ** item.attempts))),
        lastError: message
      } });
      console.error(`Notification ${item.id} failed: ${message}`);
    }
  }
}

let stopping = false;
async function shutdown(): Promise<void> {
  stopping = true;
  transporter.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

console.info("TalentFlow email notification worker started.");
while (!stopping) {
  try { await runBatch(); }
  catch (error) { console.error("Notification batch failed:", error); }
  await new Promise((resolve) => setTimeout(resolve, pollMs));
}
