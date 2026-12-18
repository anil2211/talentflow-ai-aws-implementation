import test from "node:test";
import assert from "node:assert/strict";
import { createQueueEvent, parseQueueEvent } from "./queue.js";

test("queue event envelope contains stable idempotency and version fields", () => {
  const id = "7a3f70b7-27b9-4e1a-9bc2-37e59abbd1f3";
  const event = createQueueEvent("resume.scan.requested", id, id);
  assert.equal(event.version, 1);
  assert.equal(event.eventId, id);
  assert.equal(event.aggregateId, id);
  assert.equal(parseQueueEvent(event).eventType, "resume.scan.requested");
});

test("queue event parser rejects unsupported versions and malformed identifiers", () => {
  assert.throws(() => parseQueueEvent({ version: 2, eventId: "bad" }));
  assert.throws(() => createQueueEvent("resume.scan.requested", "not-a-uuid"));
});
