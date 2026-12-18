# Internship submission readiness checklist

This document separates repository implementation from live-cloud and machine-specific verification. No AWS deployment, resource mutation or ECR image push is performed by the repository CI.

## Implementation status

| Workstream | Status | Evidence / boundary |
|---|---|---|
| SQS queues and DLQs | Implemented | Three encrypted processing queues with redrive policies and DLQ resources. |
| Versioned queue event envelope | Implemented | Zod schema validates version, event UUID, event type, aggregate UUID and timestamp. |
| Resume scan producer/consumer | Implemented | API publishes scan events; scan worker consumes them and retains PostgreSQL polling fallback. |
| Extraction producer/consumer | Implemented | Clean scan publishes extraction event; extraction worker consumes with conditional DB claim and polling fallback. |
| Notification producer/consumer | Implemented | Transactional outbox dispatcher publishes due notification IDs; consumer claims and delivers with SMTP; stale claims are recovered. |
| Idempotency and DLQ integration | Implemented in CI; AWS validation pending | Durable `processed_queue_events` inbox, domain-level claims, duplicate/failure unit tests and LocalStack redrive-to-DLQ integration. Live AWS IAM/redrive validation remains a release gate. |
| ECS task definitions | Implemented | Five Fargate task definitions, per-component execution roles, per-task secrets and runtime IAM roles. |
| ECS services | Implemented, gated | API/web and three worker services; all service resources remain disabled until explicit enablement and secret/image validation. |
| ECS networking and ALB | Implemented, gated | Public-subnet Fargate with public IPs, ALB-only API/web ingress, API/web target groups and /api + /health routing. Private-subnet production topology remains a separate cost/security gate. |
| Candidate/recruiter browser E2E | Implemented | Playwright covers candidate registration/application, failed login, recruiter login and job creation. API responses are mocked; live API authorization tests remain separate. |
| Responsive browser checks | Implemented in CI | Candidate and recruiter layouts checked at 320, 375, 768, 1024, 1440 and 1920 CSS pixels for horizontal overflow. |
| Security and failure-path review | Partially complete | API hardening, role-specific task IAM, upload controls, queue retry paths and frontend candidate/recruiter separation reviewed. Human threat model, dependency/secret audit and live authorization/malware tests remain release gates. |
| Local database/Docker workflow | CI verified; user machine pending | GitHub Actions starts PostgreSQL/Compose, applies migrations/seeds, checks API/web readiness and runs authenticated API smoke workflows for job creation, candidate application and role denials. The Windows developer machine still needs its own run. |
| Submission documentation | Implemented | README, architecture/deployment, SQS consumer, security and this checklist document the current scope and limitations. |

## Local verification on Windows

From the repository root in PowerShell:

```powershell
Copy-Item .env.compose.example .env
notepad .env
```

Set unique local values for JWT_SECRET and ADMIN_PASSWORD, then run:

```powershell
docker compose config
docker compose up --build
```

Verify:
- Web UI: http://localhost:5173
- API health: http://localhost:3000/health
- PostgreSQL migrations and seed completed in the migrate service logs.
- Candidate registration and login work in the browser.
- Recruiter login uses the ADMIN_EMAIL and ADMIN_PASSWORD values in .env.

Stop containers without deleting the local database:

```powershell
docker compose down
```

Use `docker compose down -v` only when intentionally deleting the local database volume.

Playwright browser tests:

```powershell
pnpm install
pnpm exec playwright install chromium
pnpm test:e2e
```

## Before any AWS release

1. Review Terraform plan with the correct AWS account, region, certificate, domain, secrets, database and cost estimate.
2. Build and scan immutable API/web images, then push only after separate explicit approval. CI intentionally does not push.
3. Configure DATABASE_URL, JWT_SECRET and SMTP secrets; keep Secrets Manager environment selectors and execution-role secret ARNs synchronized.
4. Provide reachable ClamAV daemon endpoint and SMTP service before setting worker desired counts above zero.
5. Decide whether public-subnet Fargate with public IPs is acceptable. For private-only tasks, implement NAT or the required VPC endpoints before setting assign_public_ip=false.
6. Add durable event-ID deduplication, long-running extraction visibility extension and live DLQ redrive tests.
7. Verify candidate ownership/IDOR, recruiter authorization, malware rejection, SMTP retry/duplicate behavior, backups, alarms and rollback in an isolated test environment.
8. Obtain explicit deployment approval before any Terraform apply or image push.

All Terraform feature flags and ECS service creation remain disabled by default. No AWS resources are created or changed by CI.
