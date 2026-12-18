# Terraform infrastructure

Terraform is organized by reusable modules and environment roots.

## Validate the development network

```bash
cd infrastructure/terraform/environments/dev
terraform init -backend=false
terraform fmt -recursive
terraform validate
terraform plan
```

The initial network module creates a VPC, public subnets and isolated private application/database subnets across two Availability Zones. It deliberately does not create NAT Gateways, EC2, ALB or RDS yet. Private subnets currently have no outbound internet route.

**No apply is authorized by this repository.** Review the plan and AWS pricing before deployment. Terraform state must be stored securely and must never be committed.
