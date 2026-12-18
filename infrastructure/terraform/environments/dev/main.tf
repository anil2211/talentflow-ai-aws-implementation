module "network" {
  source = "../../modules/network"
  name = "${var.project_name}-${var.environment}"
  vpc_cidr = var.vpc_cidr
  availability_zones = ["${var.aws_region}a", "${var.aws_region}b"]
  tags = var.tags
}
