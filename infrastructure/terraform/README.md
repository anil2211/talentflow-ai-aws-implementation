# Terraform infrastructure

Terraform is organized by reusable modules and environment roots.

## Current development foundation

- VPC with public, private application and isolated database subnet tiers across two Availability Zones.
- Private S3 resume bucket with all public access blocked, versioning, default server-side encryption, noncurrent-version lifecycle retention, incomplete multipart upload cleanup and an explicit TLS-only bucket policy.
- Outputs expose subnet identifiers and the resume bucket name/ARN for later application and IAM integration.

## Validate the development environment

```bash
cd infrastructure/terraform/environments/dev
terraform init -backend=false
terraform fmt -recursive
terraform validate
terraform plan
```

The initial network module deliberately does not create NAT Gateways, EC2, ALB or RDS. Private subnets currently have no outbound internet route. The storage module is declared in the plan but no resources are created until an explicit apply.

**No apply is authorized by this repository.** Review the plan and AWS pricing before deployment. S3 storage, requests and versioned objects may incur charges. Terraform state must be stored securely and must never be committed.
