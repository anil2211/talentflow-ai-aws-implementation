# SQS consumer contract

The shared runtime in `apps/api/src/services/queue-consumer.ts` provides long polling, envelope validation, event-type isolation, delete-after-success acknowledgement, and leave-for-redrive behavior when a message is malformed or its handler fails.

## Delivery semantics
- Standard SQS queues are at-least-once; domain handlers must be idempotent.
- Messages are deleted only after the handler resolves successfully.
- Malformed messages, unexpected event types, and failed handlers are not acknowledged; the configured redrive policy controls retry and DLQ routing.
- The consumer requests a 120-second visibility timeout. Longer work requires visibility extension or a larger queue setting.
- Unit tests exercise the idempotent-handler contract, not durable database-level event deduplication.

## Integration boundary
This is reusable consumer infrastructure, not proof that domain workers are SQS-driven. Resume scan, resume extraction, and notification entrypoints still use PostgreSQL polling as their processing/recovery path. Each needs an aggregate-ID handler with an atomic database claim before queue consumption can replace polling. Notification outbox rows also need durable dispatch of notification IDs.

## Local checks
```powershell
pnpm --filter @talentflow/api test
pnpm --filter @talentflow/api typecheck
```
These tests do not contact AWS or create AWS resources.
