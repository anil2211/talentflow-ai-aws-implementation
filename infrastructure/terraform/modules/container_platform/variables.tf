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
