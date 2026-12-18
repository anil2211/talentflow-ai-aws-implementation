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
variable "tags" {
  type = map(string)
  default = {
    Project     = "TalentFlowAI"
    ManagedBy   = "Terraform"
    Environment = "dev"
  }
}
