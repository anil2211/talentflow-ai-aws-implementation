import "dotenv/config";
import nodemailer from "nodemailer";
import { PrismaClient } from "@prisma/client";
import { createQueueEvent, publishQueueEvent } from "../services/queue.js";
import { runQueueConsumer } from "../services/queue-consumer.js";
import { createPrismaQueueEventInbox, withQueueEventIdempotency } from "../services/queue-idempotency.js";

const prisma = new PrismaClient();
const queueInbox = createPrismaQueueEventInbox(prisma);
const host = process.env.SMTP_HOST;
const port = Number(process.env.SMTP_PORT ?? 587);
const secure = process.env.SMTP_SECURE === "true" || port === 465;
const from = process.env.MAIL_FROM;
const maxAttempts = Number(process.env.EMAIL_MAX_ATTEMPTS ?? 5);
const pollMs = Number(process.env.EMAIL_POLL_MS ?? 5000);
const notificationQueueUrl = process.env.SQS_NOTIFICATION_QUEUE_URL;

if (!host || !from) throw new Error("SMTP_HOST and MAIL_FROM are required to run the notification worker.");
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("SMTP_PORT must be a valid TCP port.");
if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 20) throw new Error("EMAIL_MAX_ATTEMPTS must be between 1 and 20.");

const transporter = nodemailer.createTransport({
  host, port, secure,
  ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } } : {}),
  connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000
});

async function deliverNotification(id: string, fromQueue = false): Promise<void> {
  const item = await prisma.emailNotification.findUnique({ where: { id } });
  if (!item || item.status !== "PENDING" || item.attempts >= maxAttempts) return;

  const now = new Date();
  if (!fromQueue && item.nextAttemptAt && item.nextAttemptAt > now) return;

  const claimed = await prisma.emailNotification.updateMany({
    where: {
      id, status: "PENDING", attempts: { lt: maxAttempts },
      ...(fromQueue ? {} : { OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] })
    },
    data: { status: "PROCESSING", processingStartedAt: now, attempts: { increment: 1 }, lastError: null }
  });
  if (claimed.count !== 1) return;

  try {
    await transporter.sendMail({ from, to: item.recipient, subject: item.subject, text: item.text });
    await prisma.emailNotification.update({
      where: { id },
      data: { status: "SENT", processingStartedAt: null, nextAttemptAt: null, sentAt: new Date(), lastError: null }
    });
    console.info(`Notification ${id} sent.`);
  } catch (error) {
    const attempt = item.attempts + 1;
    const message = error instanceof Error ? error.message.slice(0, 1000) : "Unknown SMTP delivery error";
    await prisma.emailNotification.update({
      where: { id },
      data: {
        status: attempt >= maxAttempts ? "FAILED" : "PENDING",
        processingStartedAt: null,
        nextAttemptAt: attempt >= maxAttempts ? null : new Date(Date.now() + Math.min(60 * 60_000, 30_000 * (2 ** item.attempts))),
        lastError: message
      }
    });
    // SMTP failures are persisted in the outbox with exponential backoff. Ack this
    // queue delivery; the dispatcher will enqueue a fresh event when the retry is due.
    return;
  }
}

async function dispatchPendingNotifications(): Promise<void> {
  if (!notificationQueueUrl) return;
  // Recover abandoned notification claims after a worker crash. The SMTP
  // transport has bounded socket timeouts, so a 15-minute lease is conservative.
  const staleBefore = new Date(Date.now() - 15 * 60_000);
  await prisma.emailNotification.updateMany({
    where: { status: "PROCESSING", processingStartedAt: { lt: staleBefore } },
    data: {
      status: "PENDING",
      processingStartedAt: null,
      nextAttemptAt: new Date(),
      lastError: "Previous notification worker lease expired; retrying."
    }
  });
  const pending = await prisma.emailNotification.findMany({
    where: { status: "PENDING", attempts: { lt: maxAttempts }, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: new Date() } }] },
    orderBy: { createdAt: "asc" }, take: 20, select: { id: true }
  });
  for (const item of pending) {
    try {
      await publishQueueEvent(createQueueEvent("notification.delivery.requested", item.id));
      await prisma.emailNotification.updateMany({
        where: { id: item.id, status: "PENDING" },
        data: { nextAttemptAt: new Date(Date.now() + 5 * 60_000) }
      });
    } catch (error) {
      // The outbox row remains pending and will be picked up by the next dispatch pass.
      console.error(`Unable to enqueue notification ${item.id}; outbox retry remains active:`, error);
    }
  }
}

async function runPollingFallback(): Promise<void> {
  const staleBefore = new Date(Date.now() - 15 * 60_000);
  await prisma.emailNotification.updateMany({
    where: { status: "PROCESSING", processingStartedAt: { lt: staleBefore } },
    data: { status: "PENDING", processingStartedAt: null, nextAttemptAt: new Date(), lastError: "Previous email worker lease expired; retrying." }
  });
  const pending = await prisma.emailNotification.findMany({
    where: { status: "PENDING", attempts: { lt: maxAttempts }, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: new Date() } }] },
    orderBy: { createdAt: "asc" }, take: 20, select: { id: true }
  });
  for (const item of pending) {
    try { await deliverNotification(item.id); }
    catch (error) { console.error(`Notification ${item.id} failed:`, error); }
  }
}

const controller = new AbortController();
let stopping = false;
async function shutdown(): Promise<void> {
  if (stopping) return;
  stopping = true;
  controller.abort();
  transporter.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

console.info(`TalentFlow notification worker started (${notificationQueueUrl ? "SQS + durable outbox dispatcher" : "database polling fallback"}).`);

if (notificationQueueUrl) {
  const consumer = runQueueConsumer({
    queueUrl: notificationQueueUrl,
    eventType: "notification.delivery.requested",
    handler: withQueueEventIdempotency(queueInbox, async (event) => deliverNotification(event.aggregateId, true)),
    signal: controller.signal
  });
  while (!stopping) {
    try { await dispatchPendingNotifications(); }
    catch (error) { console.error("Notification outbox dispatch failed:", error); }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
  await consumer;
} else {
  while (!stopping) {
    try { await runPollingFallback(); }
    catch (error) { console.error("Notification batch failed:", error); }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}
