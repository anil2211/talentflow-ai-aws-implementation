import { ChangeMessageVisibilityCommand, DeleteMessageCommand, ReceiveMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { parseQueueEvent, type QueueEvent } from "./queue.js";

export type QueueMessage = { Body?: string; ReceiptHandle?: string; MessageId?: string };
export type MessageOutcome = "acknowledged" | "retry";

export async function processQueueMessage(
  message: QueueMessage,
  expectedType: QueueEvent["eventType"],
  handler: (event: QueueEvent) => Promise<void>,
  acknowledge: () => Promise<void>
): Promise<MessageOutcome> {
  if (!message.Body || !message.ReceiptHandle) return "retry";
  let event: QueueEvent;
  try { event = parseQueueEvent(JSON.parse(message.Body) as unknown); }
  catch { return "retry"; }
  if (event.eventType !== expectedType) return "retry";
  try {
    await handler(event);
    await acknowledge();
    return "acknowledged";
  } catch { return "retry"; }
}

export async function runQueueConsumer(options: {
  queueUrl: string;
  eventType: QueueEvent["eventType"];
  handler: (event: QueueEvent) => Promise<void>;
  region?: string;
  signal?: AbortSignal;
}): Promise<void> {
  const client = new SQSClient({ region: options.region ?? process.env.AWS_REGION ?? "ap-south-1" });
  try {
    while (!options.signal?.aborted) {
      let response: { Messages?: QueueMessage[] };
      try {
        response = await client.send(new ReceiveMessageCommand({
          QueueUrl: options.queueUrl, MaxNumberOfMessages: 5, WaitTimeSeconds: 20,
          VisibilityTimeout: 120, MessageAttributeNames: ["All"]
        }));
      } catch (error) {
        if (options.signal?.aborted) break;
        console.error("SQS receive failed; retrying with backoff.", {
          eventType: options.eventType,
          error: error instanceof Error ? error.message : "Unknown SQS receive error"
        });
        await new Promise((resolve) => setTimeout(resolve, 5000));
        continue;
      }
      for (const message of response.Messages ?? []) {
        if (options.signal?.aborted) break;
        const heartbeat = setInterval(() => {
          void client.send(new ChangeMessageVisibilityCommand({
            QueueUrl: options.queueUrl,
            ReceiptHandle: message.ReceiptHandle!,
            VisibilityTimeout: 120
          })).catch((error: unknown) => {
            console.error("Unable to extend SQS message visibility.", {
              messageId: message.MessageId,
              error: error instanceof Error ? error.message : "Unknown visibility extension error"
            });
          });
        }, 60_000);
        try {
          const outcome = await processQueueMessage(message, options.eventType, options.handler, async () => {
            await client.send(new DeleteMessageCommand({ QueueUrl: options.queueUrl, ReceiptHandle: message.ReceiptHandle! }));
          });
          if (outcome === "retry") console.error("SQS message retained for retry.", { messageId: message.MessageId, eventType: options.eventType });
        } finally {
          clearInterval(heartbeat);
        }
      }
    }
  } finally { client.destroy(); }
}
