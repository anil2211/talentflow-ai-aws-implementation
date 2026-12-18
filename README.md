# TalentFlow AI — AWS Implementation

A from-scratch implementation based on the TalentFlow AI AWS architecture and Week 11–12 project guidelines supplied by the project owner.

> **Important provenance note:** This repository is an independently created implementation because the original Davine Technologies source repository was not supplied. It is not represented as Davine's original application source code. Confirm with the internship coordinator that a self-built implementation is acceptable before final submission.

## Project goals

Talent acquisition workflow covering job management, candidate applications, resume intake, screening, interview coordination and auditability, with an AWS deployment path defined in Terraform.

## Repository status

This is the initial foundation commit. Features will be implemented and verified incrementally. Do not treat an untested feature or an un-applied Terraform plan as a completed deployment.

## Planned stack

- Web: React, TypeScript, Vite
- API: Node.js, TypeScript, Express
- Data: PostgreSQL; Prisma schema/migrations
- Infrastructure: Terraform (AWS), Docker
- AI: provider interface with deterministic local fallback; optional Ollama integration
- CI: GitHub Actions

## Local prerequisites

- Node.js 22+
- pnpm 9+
- PostgreSQL 15+ (or a compatible local PostgreSQL service)
- Terraform 1.6+ (only for infrastructure validation)
- Docker is optional for local development

## Getting started

```bash
corepack enable
pnpm install
pnpm dev
```

Web app: http://localhost:5173  
API: http://localhost:3000/health

Copy `.env.example` to `.env` and configure PostgreSQL before enabling database-backed workflows.

## Safety and cost

- No AWS resources are created by this repository automatically.
- Run `terraform plan` and review estimated costs before any apply.
- Never commit AWS credentials, database passwords, private keys, resume files or real candidate data.
- RDS, NAT Gateway, ALB, EC2 and data transfer can incur charges. Free-tier eligibility is account- and date-dependent.
- Do not run `terraform apply` or `terraform destroy` without explicit approval.

## Architecture

See [docs/architecture.md](docs/architecture.md), [docs/development.md](docs/development.md) and [infrastructure/terraform](infrastructure/terraform).

## License

No license has been assigned yet. All rights remain with the repository owner.
