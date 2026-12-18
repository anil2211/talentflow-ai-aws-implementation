import test from "node:test";
import assert from "node:assert/strict";
import { createQueueEvent } from "./queue.js";
import { processQueueMessage } from "./queue-consumer.js";

const event = createQueueEvent("resume.scan.requested", "6ba7b810-9dad-41d1-80b4-00c04fd430c8");
const message = (body: string) => ({ Body: body, ReceiptHandle: "receipt-1", MessageId: "message-1" });

test("acknowledges only after the handler succeeds", async () => {
  let handled = 0, acknowledged = 0;
  const result = await processQueueMessage(message(JSON.stringify(event)), "resume.scan.requested",
    async () => { handled += 1; }, async () => { acknowledged += 1; });
  assert.equal(result, "acknowledged"); assert.equal(handled, 1); assert.equal(acknowledged, 1);
});

test("retains failed work for SQS retry", async () => {
  let acknowledged = 0;
  const result = await processQueueMessage(message(JSON.stringify(event)), "resume.scan.requested",
    async () => { throw new Error("temporary database outage"); }, async () => { acknowledged += 1; });
  assert.equal(result, "retry"); assert.equal(acknowledged, 0);
});

test("does not acknowledge malformed, wrong-type, or incomplete messages", async () => {
  let acknowledged = 0; const ack = async () => { acknowledged += 1; };
  assert.equal(await processQueueMessage(message("{"), "resume.scan.requested", async () => {}, ack), "retry");
  assert.equal(await processQueueMessage(message(JSON.stringify(event)), "resume.extraction.requested", async () => {}, ack), "retry");
  assert.equal(await processQueueMessage({ Body: JSON.stringify(event) }, "resume.scan.requested", async () => {}, ack), "retry");
  assert.equal(acknowledged, 0);
});

test("duplicate delivery is safe when the domain handler is idempotent", async () => {
  const seen = new Set<string>(); let executions = 0;
  const handler = async (received: typeof event) => { if (seen.has(received.eventId)) return; seen.add(received.eventId); executions += 1; };
  for (let i = 0; i < 2; i += 1) {
    assert.equal(await processQueueMessage(message(JSON.stringify(event)), "resume.scan.requested", handler, async () => {}), "acknowledged");
  }
  assert.equal(executions, 1);
});

test("retains a processed message when acknowledgement fails", async () => {
  let handled = 0;
  const result = await processQueueMessage(
    message(JSON.stringify(event)),
    "resume.scan.requested",
    async () => { handled += 1; },
    async () => { throw new Error("SQS delete request failed"); }
  );
  assert.equal(result, "retry");
  assert.equal(handled, 1);
});
