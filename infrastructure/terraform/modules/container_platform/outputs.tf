output "ecs_cluster_arn" {
  value = aws_ecs_cluster.this.arn
}

output "api_repository_url" {
  value = aws_ecr_repository.api.repository_url
}

output "web_repository_url" {
  value = aws_ecr_repository.web.repository_url
}

output "task_execution_role_arn" {
  value = aws_iam_role.execution["api"].arn
}

output "application_task_role_arn" {
  value = aws_iam_role.task["api"].arn
}

output "worker_task_role_arns" {
  value = { for key, role in aws_iam_role.task : key => role.arn }
}
output "task_security_group_id" {
  value = aws_security_group.tasks.id
}
output "api_task_definition_arn" {
  value = aws_ecs_task_definition.api.arn
}
output "web_task_definition_arn" {
  value = aws_ecs_task_definition.web.arn
}
output "worker_task_definition_arns" {
  value = { for key, task in aws_ecs_task_definition.worker : key => task.arn }
}
output "api_service_name" {
  value = try(aws_ecs_service.api[0].name, null)
}
output "web_service_name" {
  value = try(aws_ecs_service.web[0].name, null)
}
output "worker_service_names" {
  value = { for key, service in aws_ecs_service.worker : key => service.name }
}

output "task_execution_role_arns" {
  value = { for key, role in aws_iam_role.execution : key => role.arn }
}
