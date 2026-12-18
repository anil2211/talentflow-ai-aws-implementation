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
  value = aws_iam_role.execution.arn
}

output "application_task_role_arn" {
  value = aws_iam_role.application_task.arn
}
