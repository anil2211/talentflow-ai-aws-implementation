output "vpc_id" { value = module.network.vpc_id }
output "public_subnet_ids" { value = module.network.public_subnet_ids }
output "private_app_subnet_ids" { value = module.network.private_app_subnet_ids }
output "private_db_subnet_ids" { value = module.network.private_db_subnet_ids }
output "resume_bucket_name" { value = module.storage.resume_bucket_name }
output "resume_bucket_arn" { value = module.storage.resume_bucket_arn }

output "resume_processing_queue_url" {
  description = "Encrypted SQS queue URL for future event-driven resume processing."
  value       = module.messaging.resume_queue_url
}

output "resume_dead_letter_queue_url" {
  description = "Encrypted SQS dead-letter queue URL for operator inspection."
  value       = module.messaging.resume_dlq_url
}

output "extraction_processing_queue_url" {
  description = "Encrypted SQS queue URL for resume extraction events."
  value       = module.messaging.extraction_queue_url
}

output "extraction_dead_letter_queue_url" {
  description = "Encrypted SQS dead-letter queue URL for failed extraction events."
  value       = module.messaging.extraction_dlq_url
}

output "notification_processing_queue_url" {
  description = "Encrypted SQS queue URL for notification events."
  value       = module.messaging.notification_queue_url
}

output "notification_dead_letter_queue_url" {
  description = "Encrypted SQS dead-letter queue URL for failed notification events."
  value       = module.messaging.notification_dlq_url
}

output "database_endpoint" {
  description = "Private RDS endpoint when the optional database is enabled."
  value       = try(module.database[0].endpoint, null)
}

output "database_security_group_id" {
  description = "Database security group ID when the optional database is enabled."
  value       = try(module.database[0].security_group_id, null)
}

output "database_master_user_secret_arn" {
  description = "Secrets Manager ARN for the RDS-managed master credential."
  value       = try(module.database[0].master_user_secret_arn, null)
}

output "application_load_balancer_dns" {
  description = "Public HTTPS ALB DNS name when enabled."
  value       = try(module.load_balancer[0].dns_name, null)
}

output "application_load_balancer_security_group_id" {
  description = "ALB security group ID when enabled."
  value       = try(module.load_balancer[0].security_group_id, null)
}

output "application_target_group_arn" {
  description = "Application target group ARN for the future ECS/EC2 service."
  value       = try(module.load_balancer[0].target_group_arn, null)
}

output "ecs_cluster_arn" {
  description = "Optional ECS cluster ARN; null while the container platform is disabled."
  value       = try(module.container_platform[0].ecs_cluster_arn, null)
}

output "api_ecr_repository_url" {
  description = "Optional API ECR repository URL; null while the container platform is disabled."
  value       = try(module.container_platform[0].api_repository_url, null)
}

output "web_ecr_repository_url" {
  description = "Optional web ECR repository URL; null while the container platform is disabled."
  value       = try(module.container_platform[0].web_repository_url, null)
}

output "ecs_task_execution_role_arn" {
  value = try(module.container_platform[0].task_execution_role_arn, null)
}

output "ecs_application_task_role_arn" {
  value = try(module.container_platform[0].application_task_role_arn, null)
}

output "ecs_task_security_group_id" {
  value = try(module.container_platform[0].task_security_group_id, null)
}
output "ecs_api_task_definition_arn" {
  value = try(module.container_platform[0].api_task_definition_arn, null)
}
output "ecs_web_task_definition_arn" {
  value = try(module.container_platform[0].web_task_definition_arn, null)
}
output "ecs_worker_task_definition_arns" {
  value = try(module.container_platform[0].worker_task_definition_arns, {})
}
output "ecs_api_service_name" {
  value = try(module.container_platform[0].api_service_name, null)
}
output "ecs_web_service_name" {
  value = try(module.container_platform[0].web_service_name, null)
}
output "ecs_worker_service_names" {
  value = try(module.container_platform[0].worker_service_names, {})
}
