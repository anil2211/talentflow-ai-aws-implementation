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
    condition     = !var.enable_managed_database || length(var.app_security_group_ids) > 0 || var.enable_container_platform
    error_message = "Provide an application security group ID or enable the ECS container platform so its task security group can be connected to RDS."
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

variable "container_task_secret_arns" {
  description = "Exact Secrets Manager ARNs allowed to each ECS task execution role."
  type = map(list(string))
  default = {}
}

variable "enable_ecs_services" {
  description = "Create running Fargate services; requires the optional ECS platform and HTTPS ALB."
  type = bool
  default = false
  validation {
    condition = !var.enable_ecs_services || (var.enable_container_platform && var.enable_public_alb && var.api_image_tag != "bootstrap" && var.web_image_tag != "bootstrap" && alltrue([for component in ["api", "resume_scan", "resume_extraction", "notification"] : contains(keys(lookup(var.container_task_secret_environment, component, {})), "DATABASE_URL") && length(lookup(var.container_task_secret_arns, component, [])) > 0]) && contains(keys(lookup(var.container_task_secret_environment, "api", {})), "JWT_SECRET") && contains(keys(lookup(var.container_task_secret_environment, "notification", {})), "SMTP_HOST") && contains(keys(lookup(var.container_task_secret_environment, "notification", {})), "MAIL_FROM"))
    error_message = "ECS services require ECS and ALB enabled, non-bootstrap image tags, DATABASE_URL and scoped secret ARNs for each backend task, plus JWT_SECRET, SMTP_HOST and MAIL_FROM secrets."
  }
}
variable "api_image_tag" {
  type = string
  default = "bootstrap"
}
variable "web_image_tag" {
  type = string
  default = "bootstrap"
}
variable "container_task_secret_environment" {
  description = "Secrets Manager environment selectors, separately scoped by api, resume_scan, resume_extraction and notification task."
  type = map(map(string))
  default = {}
}

variable "clamav_host" {
  description = "ClamAV daemon DNS name/IP reachable from Fargate task subnets."
  type = string
  default = "clamav.internal"
}
variable "clamav_port" {
  type = number
  default = 3310
  validation {
    condition = var.clamav_port >= 1 && var.clamav_port <= 65535
    error_message = "clamav_port must be a valid TCP port."
  }
}
