import { DeleteMessageCommand, ReceiveMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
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
        const outcome = await processQueueMessage(message, options.eventType, options.handler, async () => {
          await client.send(new DeleteMessageCommand({ QueueUrl: options.queueUrl, ReceiptHandle: message.ReceiptHandle! }));
        });
        if (outcome === "retry") console.error("SQS message retained for retry.", { messageId: message.MessageId, eventType: options.eventType });
      }
    }
  } finally { client.destroy(); }
}
