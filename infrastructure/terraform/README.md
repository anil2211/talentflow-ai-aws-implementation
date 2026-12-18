# Terraform infrastructure

Terraform is organized into reusable modules and a development environment root. Formatting and validation do not create AWS resources.

## Modules

- **Network:** VPC with public, private application and isolated database subnet tiers across two Availability Zones.
- **Storage:** private S3 resume bucket, public-access blocks, AES256 encryption, versioning, TLS-only policy, browser CORS, quarantine expiry and noncurrent-version retention.
- **Messaging:** encrypted resume scan, extraction and notification SQS queues with redrive DLQs and CloudWatch alarms.
- **Database (opt-in):** private PostgreSQL RDS, encrypted gp3 storage, backups, deletion protection, private DB subnets and RDS-managed master credentials.
- **Load balancer (opt-in):** public HTTPS ALB, ACM certificate, TLS policy, API/web target groups, /api and /health API routing, SPA default web routing.
- **Container platform (opt-in):** ECS cluster, immutable API/web ECR repositories, five Fargate task definitions, five ECS service resources, CloudWatch log groups, ALB-only application ingress, component-specific execution/task roles and S3/SQS-scoped IAM policies.

## Safe defaults

All paid or deployment-related flags are disabled:
- `enable_managed_database = false`
- `enable_public_alb = false`
- `enable_container_platform = false`
- `enable_ecs_services = false`

ECS services require explicit enablement, the container platform and HTTPS ALB, non-placeholder immutable image tags, and per-component secret maps. Each backend task requires DATABASE_URL; API also requires JWT_SECRET; notification requires SMTP_HOST and MAIL_FROM. Secrets are fetched only by that component's execution role. Keep SMTP credentials only on the notification task.

Dev Fargate tasks use public subnets with public IP assignment to avoid NAT Gateway charges. Task security groups permit inbound API/web traffic only from the ALB security group, and workers have no ingress. This is a cost-conscious dev topology, not the preferred production isolation pattern. Private-subnet production deployment requires NAT or the required VPC endpoints and a separate cost review.

The scan worker requires a reachable ClamAV daemon; this repository does not provision it. API and workers require PostgreSQL; notification requires SMTP. Do not enable services until images and all dependencies are ready.

## Validation

```bash
terraform fmt -check -recursive infrastructure/terraform
terraform -chdir=infrastructure/terraform/environments/dev init -backend=false
terraform -chdir=infrastructure/terraform/environments/dev validate
```

CI runs these checks and never runs `terraform apply`. Review a plan and AWS pricing before any separately approved deployment. Never commit Terraform state, secret values or credentials.


## Cost warning

Enabling Fargate services, ALB, public IPv4 addresses, RDS, ECR storage, CloudWatch logs, SQS, S3 or data transfer can incur charges. The public-subnet topology avoids NAT Gateway hourly cost but public IPv4 addresses and Fargate/ALB remain billable. For a zero-budget workflow, leave all deployment flags disabled and use local Docker Compose.
