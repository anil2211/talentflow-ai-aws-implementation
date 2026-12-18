# Development guide

## Install

```bash
corepack enable
pnpm install
cp .env.example .env
```

Configure `DATABASE_URL` only after PostgreSQL is installed and running.

## Run

```bash
pnpm dev
```

The web dashboard runs on port 5173 and the API on port 3000.

## Current API

- `GET /health`
- `GET /api/v1/jobs`
- `POST /api/v1/applications` (validated in-memory demo endpoint; not persistent yet)

## Implementation status

This is a starter foundation, not a production-ready recruitment system. Authentication, database persistence, secure resume upload, real extraction, queue workers, audit trails and deployment modules are subsequent implementation milestones.
