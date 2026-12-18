import { randomUUID } from "node:crypto";
import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { z } from "zod";

const envelopeSchema = z.object({
  version: z.literal(1),
  eventId: z.string().uuid(),
  eventType: z.enum(["resume.scan.requested", "resume.extraction.requested", "notification.delivery.requested"]),
  aggregateId: z.string().uuid(),
  occurredAt: z.string().datetime()
});

export type QueueEvent = z.infer<typeof envelopeSchema>;

export function createQueueEvent(
  eventType: QueueEvent["eventType"],
  aggregateId: string,
  eventId = randomUUID()
): QueueEvent {
  return envelopeSchema.parse({
    version: 1,
    eventId,
    eventType,
    aggregateId,
    occurredAt: new Date().toISOString()
  });
}

export function parseQueueEvent(value: unknown): QueueEvent {
  return envelopeSchema.parse(value);
}

const queueUrls: Partial<Record<QueueEvent["eventType"], string | undefined>> = {
  "resume.scan.requested": process.env.SQS_RESUME_QUEUE_URL,
  "resume.extraction.requested": process.env.SQS_EXTRACTION_QUEUE_URL,
  "notification.delivery.requested": process.env.SQS_NOTIFICATION_QUEUE_URL
};

let client: SQSClient | undefined;

export async function publishQueueEvent(event: QueueEvent): Promise<boolean> {
  const queueUrl = queueUrls[event.eventType];
  if (!queueUrl) return false;
  client ??= new SQSClient({ region: process.env.AWS_REGION ?? "ap-south-1" });
  await client.send(new SendMessageCommand({
    QueueUrl: queueUrl,
    MessageBody: JSON.stringify(event),
    MessageAttributes: {
      eventType: { DataType: "String", StringValue: event.eventType },
      eventId: { DataType: "String", StringValue: event.eventId }
    }
  }));
  return true;
}

export async function closeQueueClient(): Promise<void> {
  client?.destroy();
  client = undefined;
}
