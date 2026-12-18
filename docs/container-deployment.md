# Container build and runtime guide

The repository provides separate production container images for the API and web client. Build context is the repository root so pnpm workspace packages resolve consistently.

## Build images locally

```bash
docker build -f apps/api/Dockerfile -t talentflow-api:local .
docker build -f apps/web/Dockerfile -t talentflow-web:local .
```

The web build accepts `VITE_API_URL`. Leave it empty only when an ingress proxy routes same-origin `/api/*` requests to the API service. The included Nginx configuration serves the SPA and does not proxy API requests by itself. Otherwise, provide the public API origin (for example, `https://api.example.com`) and set the API `WEB_ORIGIN` to the exact web origin. Rebuild the web image after changing this build-time value.

## API runtime configuration

The API container listens on port 3000. Configure these values through the runtime environment or a secret manager; do not bake secrets into image layers:

- `DATABASE_URL`: PostgreSQL connection string.
- `JWT_SECRET`: random secret of at least 32 characters.
- `WEB_ORIGIN`: comma-separated browser origins allowed by CORS.
- `AWS_REGION`: AWS region, defaulting in the application to `ap-south-1`.
- `S3_RESUME_BUCKET`: private resume bucket name.
- `AI_PROVIDER` and Ollama settings: optional screening narrative provider configuration.
- SMTP settings: required only when running the notification worker.

The API `/health` endpoint checks database connectivity and returns HTTP 503 when the database is unavailable. Configure the compute platform health check against this endpoint and allow the task security group to receive traffic only from the load balancer security group.

## Worker processes

The API image is not a worker supervisor. Run the existing worker entry points as separate tasks/processes with the same application image and narrowly scoped IAM permissions:

- `pnpm --filter @talentflow/api worker:resume-scan`
- `pnpm --filter @talentflow/api worker:resume-extract`
- `pnpm --filter @talentflow/api worker:notifications`

The runtime image currently includes workspace dependencies and Prisma CLI so these commands can be invoked from a task override. ClamAV must be reachable by the resume-scan worker using its configured scanner endpoint. SMTP credentials and S3 access must be supplied only to the workers that need them.

When queue URLs are configured, the scan and extraction workers consume their corresponding SQS event types while retaining PostgreSQL claim/poll processing as a recovery path. The notification worker dispatches due transactional outbox rows to SQS and consumes notification delivery events. Configure `SQS_RESUME_QUEUE_URL`, `SQS_EXTRACTION_QUEUE_URL` and `SQS_NOTIFICATION_QUEUE_URL` with the respective processing queue URLs, plus `AWS_REGION` and task IAM permissions. Leave queue URLs unset for local database-polling mode.

SQS delivery is at-least-once. The consumer deletes messages only after handlers resolve; failed or malformed messages are left for retry and the queue redrive policy. Durable database deduplication by `eventId` and live AWS DLQ integration tests remain required before production queue-only operation. The consumer extends SQS visibility during long-running handlers. The PostgreSQL polling fallback must remain enabled until those controls are completed.

## Security and deployment boundaries

- Both images run as non-root users.
- The web container uses an unprivileged Nginx image on port 8080 and supports SPA route fallback.
- Do not pass secrets through Docker build arguments. The web API URL is public configuration, not a secret.
- Pin base images by digest before a controlled production release and enable image vulnerability scanning in the registry.
- Apply database migrations as a one-off deployment task before shifting API traffic; do not run migrations independently in every API replica.
- Use private subnets for API and worker tasks. Provide controlled egress through VPC endpoints or an explicitly cost-reviewed NAT design.
- The Terraform environment has not been applied. Image builds and CI do not create AWS resources.


## Local Docker Compose stack

Copy .env.compose.example to .env and replace JWT_SECRET and ADMIN_PASSWORD with unique local values. Then run:

```powershell
docker compose up --build
```

Compose starts PostgreSQL, waits for readiness, applies Prisma migrations and seeds sample jobs/admin, then starts API and web. Open http://localhost:5173; API health is http://localhost:3000/health. Stop with docker compose down. Add -v only when intentionally deleting the local database volume.

This local stack does not emulate S3, SQS, SMTP or ClamAV. Resume upload/scanning and notification delivery require those external services and credentials; Compose does not create AWS resources.


## ECS task deployment

The Terraform container module defines five Fargate task definitions and five service resources. See [ECS deployment foundation](ecs-deployment.md) for network topology, per-component IAM permissions, required Secrets Manager maps and explicit release gates. All flags remain disabled by default; CI does not apply Terraform or push images.
