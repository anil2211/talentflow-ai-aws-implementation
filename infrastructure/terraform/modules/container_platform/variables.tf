variable "name" {
  type = string
}

variable "resume_bucket_arn" {
  type = string
}

variable "resume_queue_arn" {
  type = string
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
