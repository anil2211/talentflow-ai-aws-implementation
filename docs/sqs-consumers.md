# SQS consumer contract

The shared runtime in `apps/api/src/services/queue-consumer.ts` provides long polling, envelope validation, event-type isolation, delete-after-success acknowledgement, visibility heartbeat and leave-for-redrive behavior when a message is malformed or its handler fails.

## Connected event flows

- `resume.scan.requested`: API upload confirmation publishes the resume ID. The scan worker consumes the event and atomically claims a pending resume before scanning it.
- `resume.extraction.requested`: after a clean scan, the scan worker publishes the resume ID. The extraction worker consumes the event and atomically claims an available resume before parsing it.
- `notification.delivery.requested`: the notification worker dispatches due transactional outbox rows to SQS, then consumes the notification ID and atomically claims the pending outbox row before SMTP delivery.

All three workers wrap handlers with a durable Prisma inbox backed by `processed_queue_events`. Successfully handled event IDs are recorded uniquely; redelivery of the same event ID is acknowledged without repeating the handler. Domain-level conditional claims remain in place as a second idempotency layer. The PostgreSQL polling loops remain enabled as recovery paths for work whose queue delivery is lost or reaches a DLQ.

## Delivery and failure semantics

- Standard SQS queues provide at-least-once delivery. The event inbox uses a unique event ID; resume and notification state transitions add aggregate-level idempotency.
- Messages are deleted only after the handler and inbox write complete successfully.
- Malformed envelopes, unexpected event types, failed handlers and failed inbox writes are not acknowledged. The configured redrive policy controls retries and DLQ routing.
- The consumer requests a 120-second visibility timeout and extends it every 60 seconds while a handler runs. This reduces concurrent duplicate extraction when parsing takes longer than two minutes.
- Notification outbox dispatch applies a short dispatch lease to avoid repeatedly publishing the same pending row. SMTP failures are persisted with exponential backoff and re-enqueued when due.
- SMTP send followed by SENT-state persistence remains at-least-once: a process crash after SMTP accepts the message but before the database update can still cause a duplicate email.
- The inbox table grows over time. Define an operational retention/partitioning policy before high-volume production use; do not purge events within the maximum SQS redrive/replay window.

## Integration tests

- Unit tests cover acknowledgement ordering, malformed/wrong-type messages, handler failures, duplicate event IDs and inbox write failures.
- CI starts LocalStack SQS and verifies an unacknowledged poison message is moved to its configured DLQ after the redrive receive limit.
- LocalStack validates queue/redrive semantics but does not prove IAM policies, AWS regional behavior or production account configuration. A dedicated AWS test account validation remains a release gate.

## Local checks

```powershell
pnpm --filter @talentflow/api test
pnpm --filter @talentflow/api typecheck
```

The SQS integration test is skipped unless `SQS_TEST_ENDPOINT_URL` is set. For a local test instance:

```powershell
docker run --rm -d --name talentflow-localstack -p 4566:4566 -e SERVICES=sqs -e DEFAULT_REGION=us-east-1 localstack/localstack:3.8
$env:SQS_TEST_ENDPOINT_URL = "http://localhost:4566"
$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:AWS_REGION = "us-east-1"
pnpm --filter @talentflow/api test
docker stop talentflow-localstack
```

These tests do not contact AWS or create AWS resources.
