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

module "database" {
  count  = var.enable_managed_database ? 1 : 0
  source = "../../modules/database"

  name                       = "${var.project_name}-${var.environment}"
  vpc_id                     = module.network.vpc_id
  subnet_ids                 = module.network.private_db_subnet_ids
  allowed_security_group_ids = distinct(concat(var.app_security_group_ids, var.enable_container_platform ? [module.container_platform[0].task_security_group_id] : []))
  database_name              = var.database_name
  username                   = var.database_username
  tags                       = var.tags
}

module "load_balancer" {
  count  = var.enable_public_alb ? 1 : 0
  source = "../../modules/load_balancer"

  name              = "${var.project_name}-${var.environment}"
  vpc_id            = module.network.vpc_id
  public_subnet_ids = module.network.public_subnet_ids
  certificate_arn   = var.acm_certificate_arn
  target_port       = 3000
  tags              = var.tags
}

module "container_platform" {
  count  = var.enable_container_platform ? 1 : 0
  source = "../../modules/container_platform"

  name              = "${var.project_name}-${var.environment}"
  resume_bucket_arn = module.storage.resume_bucket_arn
  queue_arns        = [module.messaging.resume_queue_arn, module.messaging.extraction_queue_arn, module.messaging.notification_queue_arn]
  aws_region = var.aws_region
  vpc_id = module.network.vpc_id
  service_subnet_ids = module.network.public_subnet_ids
  assign_public_ip = true
  alb_security_group_id = try(module.load_balancer[0].security_group_id, "")
  api_target_group_arn = try(module.load_balancer[0].api_target_group_arn, "")
  web_target_group_arn = try(module.load_balancer[0].web_target_group_arn, "")
  resume_bucket_name = module.storage.resume_bucket_name
  queue_urls = {
    SQS_RESUME_QUEUE_URL = module.messaging.resume_queue_url
    SQS_EXTRACTION_QUEUE_URL = module.messaging.extraction_queue_url
    SQS_NOTIFICATION_QUEUE_URL = module.messaging.notification_queue_url
  }
  task_secret_arns = var.container_task_secret_arns
  task_secret_environment = var.container_task_secret_environment
  web_origin = join(",", var.web_origins)
  enable_ecs_services = var.enable_ecs_services
  api_image_tag = var.api_image_tag
  web_image_tag = var.web_image_tag
  tags = var.tags
}
