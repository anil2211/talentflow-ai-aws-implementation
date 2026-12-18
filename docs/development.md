# Development guide

## Prerequisites

- Node.js 22+
- pnpm 9+
- PostgreSQL 15+
- AWS S3 bucket and least-privilege credentials only when testing resume uploads
- ClamAV daemon only when running the resume security worker
- Ollama only when enabling optional local AI summaries

## Install and configure

```bash
corepack enable
pnpm install
cp .env.example .env
```

Set a strong `JWT_SECRET` (at least 32 characters) and a valid PostgreSQL `DATABASE_URL`. For candidate resume uploads, configure `AWS_REGION` and `S3_RESUME_BUCKET`; never commit AWS credentials.

## Database

```bash
pnpm --filter @talentflow/api db:generate
pnpm --filter @talentflow/api db:deploy
pnpm --filter @talentflow/api db:seed
```

Apply new migrations before starting a newer API or worker version.

## Run the application

```bash
pnpm dev
```

- Web: http://localhost:5173
- API: http://localhost:3000
- Health: http://localhost:3000/health

## Resume security worker

Start ClamAV with:

```bash
docker compose -f docker-compose.security.yml up -d
```

Wait for the ClamAV signature database to initialize, then run:

```bash
pnpm --filter @talentflow/api worker:resume-scan
```

The worker claims pending resumes, verifies the PDF/DOCX file signature, scans using ClamAV INSTREAM, releases clean files into the `resumes/clean/` prefix, and deletes infected or malformed quarantine objects. Transient scanner failures are retried; after the configured attempt limit the record becomes `SCAN_FAILED` for operator review. Never expose `resumes/quarantine/` objects to users or recruiters.\n\nAfter a clean scan, run the extraction worker:\n\n```bash\npnpm --filter @talentflow/api worker:resume-extract\n```\n\nIt parses up to 20 PDF pages or DOCX text, extracts email/phone and a controlled skills catalogue, validates every extracted item against the parsed source text, and stores structured evidence only. Scanned-image OCR is not enabled; non-text PDFs will show extraction failure rather than fabricated data.

## Email notification worker\n\nConfigure the SMTP variables in `.env.example`, then run:\n\n```bash\npnpm --filter @talentflow/api worker:notifications\n```\n\nApplication submission, application status changes and interview scheduling are recorded in a transactional outbox. The worker retries transient SMTP failures and marks exhausted notifications as `FAILED`. Without SMTP configuration, the outbox is retained but messages are not delivered.\n\n## Ollama screening narrative

Set `AI_PROVIDER=ollama`, `OLLAMA_BASE_URL` and `OLLAMA_MODEL` to use a local Ollama instance. If Ollama is unreachable, times out or returns invalid/unverifiable output, the API returns a deterministic evidence summary. The deterministic skill score remains authoritative; the model cannot change it or make a hiring decision.

## Tests and builds

```bash
pnpm typecheck
pnpm test
pnpm build
terraform fmt -check -recursive infrastructure/terraform
terraform -chdir=infrastructure/terraform/environments/dev init -backend=false
terraform -chdir=infrastructure/terraform/environments/dev validate
```

## Current limitations

- Resume text extraction from PDF/DOCX is not yet implemented; screening currently uses candidate-declared skills.
- Candidate-facing interview details and the SMTP outbox are implemented; actual email delivery requires valid SMTP configuration.
- AWS hosting, RDS, ALB, queues and monitoring modules are still pending; no infrastructure has been applied.
- CI verifies code and Terraform configuration, not AWS deployment, live S3 uploads, ClamAV malware signatures or an actual Ollama server.
