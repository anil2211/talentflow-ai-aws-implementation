# ECS and ALB deployment foundation

All AWS infrastructure remains opt-in. Defaults are `enable_container_platform=false`, `enable_public_alb=false`, `enable_managed_database=false` and `enable_ecs_services=false`.

## Compute

The container module defines five Fargate task definitions and service resources:
- API (Node/Express, port 3000)
- Web (Nginx, port 8080)
- Resume scan worker
- Resume extraction worker
- Notification worker

ECS services are created only when `enable_ecs_services=true`. The dev environment validates the ECS/ALB feature flags, non-placeholder immutable image tags and required secret mappings before allowing service creation. API/web desired counts default to one; worker desired counts default to one after the explicit service-enable gate.

The API and web services attach to dedicated IP target groups. The HTTPS ALB sends `/api`, `/api/*` and `/health` to the API target group; all other paths go to the web target group. API health uses `/health`; web health uses `/`. ECS deployment circuit breakers and rollback are enabled. ECS Exec is disabled.

## IAM and secrets

Execution roles are separated by component (`api`, `web`, `resume_scan`, `resume_extraction`, `notification`). Each role has ECR/CloudWatch execution permissions and can read only its own explicitly listed Secrets Manager ARNs. Task roles are separately scoped:
- API: read/write only the resume quarantine prefix and send resume scan events.
- Scan: read/delete quarantine objects, write clean objects, consume scan events and publish extraction events.
- Extraction: read clean objects and consume extraction events.
- Notification: send/receive/delete/change visibility only on the notification queue.
- Web: no application task role.

Use `container_task_secret_environment` and `container_task_secret_arns` in the dev environment. Every backend task requires `DATABASE_URL`; API additionally requires `JWT_SECRET`; notification requires `SMTP_HOST` and `MAIL_FROM`. Keep SMTP username/password only in the notification component. The scan task receives `CLAMAV_HOST`/`CLAMAV_PORT`.

## Networking and cost

The dev environment intentionally uses public subnets with public IP assignment to avoid a NAT Gateway's ongoing hourly and data-processing charges. Task security groups allow inbound API/web ports only from the ALB security group; worker tasks have no inbound rule. Outbound access is needed for ECR pulls, CloudWatch Logs, S3, SQS, PostgreSQL, SMTP and ClamAV. This is a cost-conscious development topology, not the preferred production isolation model. Production should use private app subnets with required NAT or VPC endpoints after a cost/security review.

The resume scan worker requires a reachable ClamAV daemon. This repository does not provision ClamAV. PostgreSQL and SMTP are external dependencies supplied through secrets. Do not enable ECS services until all dependencies are reachable; set any worker desired count to zero if its dependency is not ready.

## Release gates

1. Build and scan API/web images; push immutable tags only after explicit approval.
2. Supply the real HTTPS origin, ACM certificate, task-scoped Secrets Manager selectors and matching ARNs.
3. Verify database connectivity, ClamAV reachability, SMTP delivery, SQS permissions, target health and outbound access.
4. Review Terraform plan and cost estimates.
5. Obtain explicit approval before any `terraform apply`.

CI only builds local images, runs Terraform format/validation and never pushes images or applies infrastructure.


## Cost warning

This topology is not zero-cost when enabled. Fargate vCPU/memory runtime, ALB hours/LCUs, public IPv4 addresses, ECR image storage, CloudWatch logs, SQS requests, S3 storage/requests and any database/SMTP/ClamAV service may incur charges. Avoid enabling ECS/ALB/RDS for a zero-budget demo. Terraform defaults remain disabled, and CI never applies or pushes images.
