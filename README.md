# TalentFlow AI — Recruitment Intelligence & AWS Implementation

A full-stack recruitment and talent-management platform with a React + Tailwind CSS workspace, TypeScript API, PostgreSQL data model, AI-assisted screening roadmap and AWS infrastructure-as-code foundation.

> **Project provenance:** This is an independent implementation created from the TalentFlow AI architecture and Week 11–12 guidelines shared by the project owner. Davine Technologies' original application source repository was not supplied. This repository is not represented as Davine's original source code. Confirm acceptance of an independently built implementation with the internship coordinator before submission.

## Current implementation

- **Web:** React 18, TypeScript, Vite, Tailwind CSS 3, Lucide icons; responsive recruitment dashboard.
- **API:** Express, TypeScript, Helmet, CORS allowlist, JSON payload limits and API rate limiting.
- **Database:** PostgreSQL with Prisma schema and initial migration for users, jobs, candidates, applications, resumes, interviews and audit logs.
- **API endpoints:** candidate registration/login with bcrypt password hashing and expiring JWTs; role-guarded recruiter operations; job creation, candidate application intake, candidate listing, application pipeline/stage changes, interview listing/creation, resume presigned upload intake, deterministic skill matching and overview analytics.
- **Infrastructure:** Terraform foundation for VPC and public/private subnet tiers, private encrypted/versioned S3 resume storage, encrypted SQS processing/DLQ queues and CloudWatch alarms. Optional ECS cluster, ECR repositories and task IAM foundation are available behind a disabled-by-default flag. ECS Fargate task definitions for API/web/three workers, CloudWatch logs, task security groups, per-task IAM policies, optional ECS services and ALB API/web routing are implemented behind separate disabled-by-default flags. No AWS resources are created automatically.
- **Queue processing:** Versioned event producers and SQS consumers are wired for resume scan and extraction. The notification worker dispatches transactional outbox rows to SQS and consumes notification events when `SQS_NOTIFICATION_QUEUE_URL` is configured. Database polling remains active as a recovery/fallback path. A durable `processed_queue_events` inbox deduplicates event IDs after successful handlers; LocalStack DLQ redrive integration is part of CI. Live AWS redrive validation and SMTP exactly-once delivery are not claimed. See [SQS consumer contract](docs/sqs-consumers.md).
- **Browser E2E:** Playwright covers candidate registration/application, failed login, recruiter login/job creation and responsive layout checks at 320, 375, 768, 1024, 1440 and 1920 CSS pixels. API responses are mocked for deterministic UI tests.\n- **Local Docker:** Compose provisions PostgreSQL, applies migrations, seeds sample data, starts API/web and checks readiness in CI. CI also runs `scripts/smoke-api.mjs` against the live Compose API/database to verify admin login, job creation, candidate registration/application and role-based access denials. S3, SQS, SMTP and ClamAV remain external integrations.\n- **CI:** GitHub Actions typecheck, unit tests, builds, Playwright, full local Compose startup, Docker image builds (no push) and Terraform format/validation.

The web workspace supports administrator/recruiter login and candidate self-registration. Candidates can browse open jobs, submit applications tied to their authenticated profile, track their own application statuses, edit their profile and upload PDF/DOCX resumes into private quarantine storage. The candidate and recruiter workspaces use responsive layouts for mobile, tablet and desktop. Configure ADMIN_EMAIL, ADMIN_PASSWORD, JWT_SECRET and DATABASE_URL on the API, then run the seed command to bootstrap the administrator. The skill score is a transparent deterministic requirements-overlap baseline. Optional Ollama narrative generation can only select source-backed matched/missing skills and cannot change the score or make hiring decisions. Recruiter review is mandatory. The authenticated dashboard loads overview metrics, job openings, candidate profiles, application pipeline and interviews from the API. Job creation, application-stage updates and recruiter evidence reviews are connected to protected API endpoints. The optional Ollama narrative is constrained to declared and source-validated extracted skill evidence and falls back deterministically.

## Local development

Requirements: Node.js 22+, pnpm 9+, PostgreSQL 15+.

1. Copy `.env.example` to `.env` and set a strong local `JWT_SECRET` and PostgreSQL `DATABASE_URL`.
2. Install dependencies and generate the Prisma client:

```bash
corepack enable
pnpm install
pnpm --filter @talentflow/api db:generate
```

3. Apply the database migration and seed sample jobs:

```bash
pnpm --filter @talentflow/api db:deploy
pnpm --filter @talentflow/api db:seed
```

4. (Optional, for resume security scanning) Start the local ClamAV daemon. Its signature database may take several minutes to initialize:

```bash
docker compose -f docker-compose.security.yml up -d
```

Then run the worker in a separate terminal after setting `S3_RESUME_BUCKET`, `AWS_REGION`, `DATABASE_URL`, `CLAMAV_HOST` and `CLAMAV_PORT`:

```bash
pnpm --filter @talentflow/api worker:resume-scan
```

The scan worker retries transient failures up to `RESUME_SCAN_MAX_ATTEMPTS`; exhausted items are held in `SCAN_FAILED` for operator review. Then run the extraction worker:

```bash
pnpm --filter @talentflow/api worker:resume-extract
```

Extraction handles at most 20 PDF pages and 100,000 characters, does not perform OCR, and leaves failed parsing in a visible `FAILED` state. If Docker is unavailable, point the scan worker to an independently managed ClamAV daemon.

## Email notifications

Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, optional `SMTP_USER`/`SMTP_PASS`, and `MAIL_FROM`, then run:

```bash
pnpm --filter @talentflow/api worker:notifications
```

Without SMTP configuration, the notification worker will not start; email events remain in the database outbox. Set `SQS_NOTIFICATION_QUEUE_URL` to enable outbox dispatch through SQS, or leave it unset to use the database polling fallback.

5. Start the web and API workspaces:

```bash
pnpm dev
```

Web: http://localhost:5173  
API readiness: http://localhost:3000/health

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/auth/register` | Candidate account registration |
| POST | `/api/v1/auth/login` | Email/password login; returns an expiring JWT |
| GET | `/health` | API and database readiness |
| GET | `/api/v1/jobs` | List open jobs |
| POST | `/api/v1/jobs` | Create a job (ADMIN/RECRUITER) |
| POST | `/api/v1/users/recruiters` | Admin provisions a recruiter account |
| GET | `/api/v1/applications` | Recruiter application pipeline |
| PATCH | `/api/v1/applications/:id/status` | Update application stage and write audit event |
| POST | `/api/v1/applications` | Submit an application as the authenticated candidate; identity is derived from the JWT |
| GET | `/api/v1/candidates/me` | Candidate's own profile |
| PATCH | `/api/v1/candidates/me` | Update candidate profile and write an audit event |
| GET | `/api/v1/candidates/me/applications` | Candidate's own application history |
| GET | `/api/v1/candidates/me/interviews` | Candidate-owned interview details and meeting link |
| POST | `/api/v1/resumes/upload-url` | Candidate-owned presigned S3 upload URL (PDF/DOCX, max 10 MB) |
| POST | `/api/v1/resumes/confirm` | Verify uploaded object and record it as PENDING_SCAN |
| GET | `/api/v1/resumes` | Candidate's resume metadata, malware scan and extraction state |
| GET | `/api/v1/candidates` | Paginated candidate directory |
| GET | `/api/v1/interviews` | Upcoming scheduled interviews (recruiter) |
| POST | `/api/v1/interviews` | Schedule an interview |
| POST | `/api/v1/screening/match` | Evidence-bounded skill assessment and optional Ollama summary for recruiters |
| GET | `/api/v1/analytics/overview` | Recruitment overview counts |

## Security and production readiness

- Configure a restrictive `WEB_ORIGIN` allowlist and store secrets through the hosting provider's secret manager.
- Recruiter endpoints require a JWT with ADMIN or RECRUITER role. Candidate self-registration only creates CANDIDATE accounts. Application identity is derived from the JWT, not trusted from the request body.
- Configure `JWT_SECRET` with at least 32 random characters. Bootstrap an administrator using `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in a protected environment.
- Resume uploads use short-lived presigned S3 URLs and remain private in quarantine until ClamAV marks them clean. Invalid signatures and detected malware are rejected; repeated scanner failures are held in `SCAN_FAILED`. Never expose quarantine objects.
- PDF/DOCX extraction stores bounded structured evidence only, validates extracted values against parsed source text and does not persist the full extracted resume text. Scanned-image OCR is not enabled.
- Screening keeps the deterministic skills-overlap score authoritative. Optional Ollama output can only select from validated evidence; no AI output can automatically reject or hire a candidate. Recruiter review is mandatory.
- Application submission, application stage changes and interview scheduling create transactional email-outbox events. Actual email delivery requires valid SMTP configuration and the notification worker.
- Recruiters can schedule interviews and candidates can view their interview details and meeting link in the candidate portal. Audit logging covers key application, resume and interview actions; it is not yet a complete compliance audit trail.
- RDS, HTTPS ALB, ECS/ECR and ECS services are opt-in and disabled by default. Five Fargate task definitions/services, API/web ALB routing, per-task execution roles/secrets and prefix-scoped S3/SQS task permissions are implemented. Production secrets, ClamAV/SMTP/database endpoints and network reachability must be configured before service enablement.
- Review Terraform plans and AWS pricing before applying infrastructure. RDS, ALB, NAT Gateway, compute, storage, requests and data transfer can incur charges.
- Never run `terraform apply` or `terraform destroy` without explicit approval.

## Project documentation

- [Architecture](docs/architecture.md)
- [Development notes](docs/development.md)
- [Terraform](infrastructure/terraform/README.md)
- [Container deployment](docs/container-deployment.md)\n- [ECS deployment foundation](docs/ecs-deployment.md)\n- [Security review](docs/security-review.md)
- [SQS consumer contract](docs/sqs-consumers.md)

## Verification status

Features are committed incrementally. A GitHub commit is not proof that a feature has passed a local build, integration test or production deployment. Check the Actions tab for the latest CI result before treating the current revision as verified.


## Browser E2E and responsive checks

Install dependencies, then run the Chromium browser tests:

```bash
pnpm exec playwright install chromium
pnpm test:e2e
```

The tests mock HTTP responses and cover candidate registration, failed login handling, recruiter login/navigation, and candidate/recruiter layout overflow checks at 320, 375, 768, 1024, 1440 and 1920 CSS pixels. They do not replace API/database integration tests or manual assistive-technology review.

## Docker Compose local stack

Copy .env.compose.example to .env, replace the JWT and admin password values, then run:

```powershell
docker compose up --build
```

Compose starts PostgreSQL, applies Prisma migrations, seeds sample jobs/admin and starts API/web. Open http://localhost:5173; API health is http://localhost:3000/health. Stop with docker compose down. Use docker compose down -v only when intentionally deleting the local database volume.

This stack does not emulate S3, SQS, SMTP or ClamAV. Resume upload/scanning and notification delivery need their external services and credentials. The stack does not create AWS resources.

## Additional implementation notes

- [ECS deployment foundation](docs/ecs-deployment.md)
- [Security review and release gates](docs/security-review.md)
- [Internship submission readiness checklist](docs/submission-checklist.md)
- [SQS consumer contract](docs/sqs-consumers.md)


## Browser E2E and responsive checks

Install the Chromium browser and run:

```bash
pnpm exec playwright install chromium
pnpm test:e2e
```

The Playwright suite mocks API responses. It verifies candidate registration, failed candidate login, recruiter login and job-opening navigation, and checks candidate/recruiter horizontal overflow at 320, 375, 768, 1024, 1440 and 1920 CSS pixels. These browser tests do not replace live API authorization/integration testing or manual assistive-technology review.

## Full local Docker Compose stack

Copy .env.compose.example to .env and replace the JWT_SECRET and ADMIN_PASSWORD values with unique local credentials. Then run:

```powershell
docker compose up --build
```

The stack starts PostgreSQL, applies Prisma migrations, seeds sample jobs/admin and starts API/web. Open http://localhost:5173; API health is http://localhost:3000/health. Stop with docker compose down. Use docker compose down -v only when intentionally deleting the local PostgreSQL volume.

This stack does not emulate S3, SQS, SMTP or ClamAV. Resume upload/scanning and email delivery require their external services and credentials. No AWS resource is created by Compose.

## Infrastructure and security references

- [ECS and ALB deployment foundation](docs/ecs-deployment.md)
- [Security review and release gates](docs/security-review.md)
- [SQS consumer contract and delivery semantics](docs/sqs-consumers.md)

ECS cluster/task definitions and services, HTTPS ALB routing, managed RDS and related infrastructure remain disabled by default. CI never runs Terraform apply and never pushes ECR images. Do not enable services until immutable images, secrets, certificate, database connectivity, ClamAV, SMTP and network egress are configured and a separate deployment approval is given.
