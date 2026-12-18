variable "name" {
  type = string
}

variable "resume_bucket_arn" {
  type = string
}

variable "queue_arns" {
  description = "Exact SQS processing queue ARNs the ECS application task may publish to or consume from."
  type        = list(string)
  validation {
    condition     = length(var.queue_arns) >= 3 && alltrue([for arn in var.queue_arns : can(regex("^arn:aws(-[a-z]+)?:sqs:", arn))])
    error_message = "Provide at least three valid SQS queue ARNs for resume scan, extraction, and notifications."
  }
}

variable "secret_arns" {
  description = "Exact Secrets Manager ARNs the ECS task role may read. Keep empty until secret resources are configured."
  type        = list(string)
  default     = []
}

variable "retained_release_images" {
  description = "Number of version-tagged ECR images to retain per repository."
  type        = number
  default     = 10
  validation {
    condition     = var.retained_release_images >= 1 && var.retained_release_images <= 100
    error_message = "retained_release_images must be between 1 and 100."
  }
}

variable "tags" {
  type    = map(string)
  default = {}
}

variable "aws_region" {
  type = string
}
variable "vpc_id" {
  type = string
}
variable "service_subnet_ids" {
  type = list(string)
}
variable "assign_public_ip" {
  type = bool
  default = true
}
variable "alb_security_group_id" {
  type = string
  default = ""
}
variable "api_target_group_arn" {
  type = string
  default = ""
}
variable "web_target_group_arn" {
  type = string
  default = ""
}
variable "resume_bucket_name" {
  type = string
}
variable "queue_urls" {
  type = map(string)
  validation {
    condition = alltrue([for key in ["SQS_RESUME_QUEUE_URL", "SQS_EXTRACTION_QUEUE_URL", "SQS_NOTIFICATION_QUEUE_URL"] : contains(keys(var.queue_urls), key)])
    error_message = "Provide all three SQS processing queue URLs."
  }
}
variable "secret_environment" {
  description = "Map container environment variable names to Secrets Manager ARN selectors."
  type = map(string)
  default = {}
}
variable "web_origin" {
  type = string
  default = "https://example.invalid"
}
variable "api_image_tag" {
  type = string
  default = "bootstrap"
}
variable "web_image_tag" {
  type = string
  default = "bootstrap"
}
variable "enable_ecs_services" {
  type = bool
  default = false
}
variable "api_desired_count" {
  type = number
  default = 1
}
variable "web_desired_count" {
  type = number
  default = 1
}
variable "worker_desired_counts" {
  type = map(number)
  default = { resume_scan = 0, resume_extraction = 0, notification = 0 }
}
variable "log_retention_days" {
  type = number
  default = 14
}

variable "clamav_host" {
  description = "Reachable ClamAV daemon DNS name or IP used by the resume scan worker."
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
