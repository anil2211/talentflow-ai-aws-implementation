# SQS consumer contract

The shared runtime in `apps/api/src/services/queue-consumer.ts` provides long polling, event-envelope validation, event-type isolation, delete-after-success acknowledgement, and leave-for-redrive behavior when a message is malformed or its handler fails.

## Connected event flows

- `resume.scan.requested`: API upload confirmation publishes the resume ID. The scan worker consumes the event and atomically claims a pending resume before scanning it.
- `resume.extraction.requested`: after a clean scan, the scan worker publishes the resume ID. The extraction worker consumes the event and atomically claims an available resume before parsing it.
- `notification.delivery.requested`: the notification worker dispatches due transactional outbox rows to SQS, then consumes the notification ID and atomically claims the pending outbox row before SMTP delivery.

Set the corresponding `SQS_*_QUEUE_URL` environment variables and provide AWS SDK default credential-chain permissions to enable each consumer. If a resume queue URL is absent, its worker continues using the PostgreSQL polling path. Notification delivery uses PostgreSQL polling when `SQS_NOTIFICATION_QUEUE_URL` is absent. Resume workers retain the database polling loop as a recovery/fallback path even when SQS is enabled.

## Delivery and failure semantics

- Standard SQS queues provide at-least-once delivery. Duplicate events are guarded by conditional database state transitions on each aggregate (resume status/attempt state and notification status/attempt state).
- Messages are deleted only after the handler resolves successfully.
- Malformed envelopes, unexpected event types, and failed handlers are not acknowledged. The configured queue redrive policy controls retry and DLQ routing.
- Resume scanning/extraction failures also update durable database retry/failure state. The polling fallback can recover work even if a queue event reaches its DLQ.
- Notification outbox dispatch applies a short dispatch lease to avoid flooding SQS with duplicate pending IDs. SMTP failures are persisted with exponential backoff and re-enqueued when due. SMTP send followed by a database update remains inherently at-least-once: a crash after SMTP accepts the message but before the SENT update can cause a duplicate email.
- The consumer requests a 120-second visibility timeout and extends visibility every 60 seconds while a handler runs. This heartbeat reduces duplicate concurrent extraction, but it must still be verified with real cloud processing durations.
- Unit tests exercise acknowledgement ordering, poison-message retention, and an idempotent-handler contract. They do not connect to AWS or prove live DLQ redrive behavior.

## Remaining production gates

- Add durable event-ID inbox/deduplication and verify heartbeat behavior with long-running jobs.
- Add local integration tests with an SQS-compatible service or a dedicated AWS test account to verify redrive/DLQ behavior. No AWS test resources are created by this repository's CI.
- Keep the PostgreSQL polling fallback enabled until the queue retry/DLQ path is verified end-to-end.

## Local checks

```powershell
pnpm --filter @talentflow/api test
pnpm --filter @talentflow/api typecheck
```

These tests do not contact AWS or create AWS resources.
