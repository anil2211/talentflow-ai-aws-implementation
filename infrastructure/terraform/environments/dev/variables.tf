variable "aws_region" {
  type    = string
  default = "ap-south-1"
}
variable "project_name" {
  type    = string
  default = "talentflow-ai"
}
variable "environment" {
  type    = string
  default = "dev"
}
variable "vpc_cidr" {
  type    = string
  default = "10.40.0.0/16"
}
variable "resume_version_retention_days" {
  description = "Days to retain noncurrent resume object versions."
  type        = number
  default     = 90
}
variable "tags" {
  type = map(string)
  default = {
    Project     = "TalentFlowAI"
    ManagedBy   = "Terraform"
    Environment = "dev"
  }
}
variable "web_origins" {
  description = "Allowed browser origins for presigned S3 uploads."
  type        = list(string)
  default     = ["http://localhost:5173"]
}

variable "enable_managed_database" {
  description = "Enable the paid private RDS PostgreSQL instance. Disabled by default."
  type        = bool
  default     = false
}

variable "database_name" {
  type    = string
  default = "talentflow"
}

variable "database_username" {
  type    = string
  default = "talentflow_admin"
}

variable "app_security_group_ids" {
  description = "Application security group IDs permitted to connect to PostgreSQL."
  type        = list(string)
  default     = []
  validation {
    condition     = !var.enable_managed_database || length(var.app_security_group_ids) > 0
    error_message = "Provide at least one application security group ID before enabling RDS."
  }
}

variable "enable_public_alb" {
  description = "Enable the paid public HTTPS Application Load Balancer. Disabled by default."
  type        = bool
  default     = false
}

variable "acm_certificate_arn" {
  description = "ACM certificate ARN in the same AWS region as the ALB. Required when enable_public_alb is true."
  type        = string
  default     = ""
  validation {
    condition     = !var.enable_public_alb || can(regex("^arn:aws(-[a-z]+)?:acm:", var.acm_certificate_arn))
    error_message = "Provide a valid ACM certificate ARN before enabling the public ALB."
  }
}

variable "enable_container_platform" {
  description = "Create optional ECR repositories, ECS cluster, and scoped IAM roles. Disabled by default; no deployment is performed."
  type        = bool
  default     = false
}

variable "container_secret_arns" {
  description = "Exact Secrets Manager ARNs permitted to the ECS application task role."
  type        = list(string)
  default     = []
}
