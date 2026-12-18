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

variable "database_password" {
  description = "Sensitive database password. Required only when enable_managed_database is true."
  type        = string
  sensitive   = true
  default     = ""
  validation {
    condition     = !var.enable_managed_database || length(var.database_password) >= 16
    error_message = "Set a database password with at least 16 characters before enabling RDS."
  }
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
