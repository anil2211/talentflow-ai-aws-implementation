# TalentFlow AI — Recruitment Intelligence & AWS Implementation

A full-stack recruitment and talent-management platform with a React + Tailwind CSS workspace, TypeScript API, PostgreSQL data model, AI-assisted screening roadmap and AWS infrastructure-as-code foundation.

> **Project provenance:** This is an independent implementation created from the TalentFlow AI architecture and Week 11–12 guidelines shared by the project owner. Davine Technologies' original application source repository was not supplied. This repository is not represented as Davine's original source code. Confirm acceptance of an independently built implementation with the internship coordinator before submission.

## Current implementation

- **Web:** React 18, TypeScript, Vite, Tailwind CSS 3, Lucide icons; responsive recruitment dashboard.
- **API:** Express, TypeScript, Helmet, CORS allowlist, JSON payload limits and API rate limiting.
- **Database:** PostgreSQL with Prisma schema and initial migration for users, jobs, candidates, applications, resumes, interviews and audit logs.
- **API endpoints:** candidate registration/login with bcrypt password hashing and expiring JWTs; role-guarded recruiter operations; job creation, candidate application intake, candidate listing, application pipeline/stage changes, interview listing/creation, resume presigned upload intake, deterministic skill matching and overview analytics.
- **Infrastructure:** Terraform foundation for VPC and public/private subnet tiers, private encrypted/versioned S3 resume storage with CORS and quarantine expiry, and encrypted SQS processing/DLQ queues with CloudWatch alarms. The current workers still poll PostgreSQL; SQS is provisioned as an event-driven integration foundation and is not yet wired into the workers. RDS and HTTPS ALB modules are implemented but disabled by default because they incur ongoing AWS charges; application compute (ECS/EC2), IAM secret access and worker-to-SQS event consumption remain future work. No AWS resources are created automatically.
- **CI:** GitHub Actions typecheck, unit tests, web/API build and Terraform format/validation workflow.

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

Without SMTP configuration, email events remain in the database outbox and are not silently discarded.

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
| POST | `/api/v1/resumes/upload-url` | Candidate-owned presigned S3 upload URL |
| POST | `/api/v1/resumes/confirm` | Verify uploaded object and record it as PENDING_SCAN |
| GET | `/api/v1/resumes` | Candidate's resume metadata and scan state |
| POST | `/api/v1/resumes/upload-url` | Candidate-owned presigned S3 upload URL (PDF/DOCX, max 10 MB) |
| POST | `/api/v1/resumes/confirm` | Verify uploaded object and record it as PENDING_SCAN |
| GET | `/api/v1/resumes` | Candidate's resume metadata and scan state |
| GET | `/api/v1/candidates` | Paginated candidate directory |
| GET | `/api/v1/interviews` | Upcoming scheduled interviews (recruiter) |
| POST | `/api/v1/interviews` | Schedule an interview |
| POST | `/api/v1/screening/match` | Deterministic skill-overlap assessment for recruiters |
| GET | `/api/v1/analytics/overview` | Recruitment overview counts |

## Security and production readiness

- Configure a restrictive `WEB_ORIGIN` allowlist and strong secrets through the hosting provider's secret manager.
- Recruiter endpoints require a JWT with ADMIN or RECRUITER role. Candidate self-registration only creates CANDIDATE accounts. Application submission and resume operations require a candidate JWT; application identity is never accepted from the request body. Bootstrap an administrator using ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in a protected environment, then run the seed command.
- Configure JWT_SECRET with at least 32 random characters. The current application does **not yet include malware scanning, LLM-based resume screening, email delivery, complete interview scheduling UI or full audit-event coverage**. Do not expose the application as production-ready until those controls are implemented and reviewed.
- Resume files and real candidate data must never be committed to Git.
- Resume uploads use short-lived presigned S3 URLs and are recorded as `PENDING_SCAN`. The scanner changes status to `SCANNING`, then either `AVAILABLE`, `REJECTED` or `SCAN_FAILED`. Never make quarantined files downloadable or available to recruiters.
- Review Terraform plans and AWS pricing before applying infrastructure. RDS, NAT Gateway, ALB, EC2 and data transfer can incur charges.
- Never run `terraform apply` or `terraform destroy` without explicit approval.

## Project documentation

- [Architecture](docs/architecture.md)
- [Development notes](docs/development.md)
- [Terraform](infrastructure/terraform/README.md)

## Verification status

Features are committed incrementally. A GitHub commit is not proof that a feature has passed a local build, integration test or production deployment. Check the Actions tab for the latest CI result before treating the current revision as verified.
