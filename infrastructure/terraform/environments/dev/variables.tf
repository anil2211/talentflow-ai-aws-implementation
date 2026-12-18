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
