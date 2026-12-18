# Terraform infrastructure

Terraform is organized into reusable modules and a development environment root. Configuration validation does not create AWS resources.

## Modules

- **Network:** VPC with public, private application and isolated database subnet tiers across two Availability Zones.
- **Storage:** private S3 resume bucket, public-access blocks, AES256 encryption, versioning, TLS-only policy, browser CORS, quarantine expiry and noncurrent-version retention.
- **Messaging:** encrypted SQS resume-processing queue and DLQ, plus CloudWatch alarms for DLQ depth and queue age.
- **Database (opt-in):** private PostgreSQL RDS, encrypted gp3 storage, backups, deletion protection, private DB subnets, ingress restricted to explicitly supplied application security groups, and RDS-managed master credentials in Secrets Manager.
- **Load balancer (opt-in):** public HTTPS ALB, ACM certificate, TLS 1.3/1.2 policy, invalid-header dropping, target registration interface and /health target health check.

## Safe defaults

The paid RDS database and public ALB are disabled by default:

- enable_managed_database = false
- enable_public_alb = false

Enabling RDS requires app_security_group_ids to contain the actual application security group IDs. The database does not permit public access. RDS master credentials are managed by AWS Secrets Manager; the secret ARN is exposed as a Terraform output, but application IAM access to that secret must be implemented with the future compute module.

Enabling the ALB requires an ACM certificate ARN in the same AWS region. The ALB target group is created, but no ECS/EC2 application service is attached yet. Do not enable the ALB until an application target service is ready.

The SQS queue and DLQ are included in the development plan. Current resume workers poll PostgreSQL; SQS event consumption and producer wiring remain a future integration step.

## Validate the development environment

From the repository root:

```bash
terraform fmt -check -recursive infrastructure/terraform
terraform -chdir=infrastructure/terraform/environments/dev init -backend=false
terraform -chdir=infrastructure/terraform/environments/dev validate
```

Review a plan before any deployment:

```bash
terraform -chdir=infrastructure/terraform/environments/dev plan
```

No Terraform apply is authorized by this repository. Review AWS pricing before enabling RDS, ALB, NAT Gateway, ECS/EC2 or CloudWatch resources. RDS and ALB have ongoing hourly costs even when idle. Terraform state can contain infrastructure metadata and must be stored securely; never commit state files or secret values.
