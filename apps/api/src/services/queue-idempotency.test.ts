import test from "node:test";
import assert from "node:assert/strict";
import { createQueueEvent } from "./queue.js";
import { withQueueEventIdempotency, type QueueEventInbox } from "./queue-idempotency.js";

const event = createQueueEvent("resume.scan.requested", "6ba7b810-9dad-41d1-80b4-00c04fd430c8");

function memoryInbox(): QueueEventInbox {
  const ids = new Set<string>();
  return {
    has: async (eventId) => ids.has(eventId),
    mark: async (received) => { ids.add(received.eventId); }
  };
}

test("durable inbox wrapper executes a successfully processed event once", async () => {
  const inbox = memoryInbox();
  let executions = 0;
  const handler = withQueueEventIdempotency(inbox, async () => { executions += 1; });
  await handler(event);
  await handler(event);
  assert.equal(executions, 1);
  assert.equal(await inbox.has(event.eventId), true);
});

test("failed business work is not recorded as processed", async () => {
  const inbox = memoryInbox();
  const handler = withQueueEventIdempotency(inbox, async () => { throw new Error("transient failure"); });
  await assert.rejects(handler(event), /transient failure/);
  assert.equal(await inbox.has(event.eventId), false);
});

test("inbox mark failure is propagated so the SQS message is retried", async () => {
  const inbox: QueueEventInbox = {
    has: async () => false,
    mark: async () => { throw new Error("database write failed"); }
  };
  const handler = withQueueEventIdempotency(inbox, async () => {});
  await assert.rejects(handler(event), /database write failed/);
});
