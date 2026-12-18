module "network" {
  source             = "../../modules/network"
  name               = "${var.project_name}-${var.environment}"
  vpc_cidr           = var.vpc_cidr
  availability_zones = ["${var.aws_region}a", "${var.aws_region}b"]
  tags               = var.tags
}

module "storage" {
  source                             = "../../modules/storage"
  name                               = "${var.project_name}-${var.environment}"
  tags                               = var.tags
  noncurrent_version_expiration_days = var.resume_version_retention_days
  allowed_origins                    = var.web_origins
}

module "messaging" {
  source = "../../modules/messaging"
  name   = "${var.project_name}-${var.environment}"
  tags   = var.tags
}
