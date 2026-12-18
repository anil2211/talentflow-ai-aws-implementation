data "aws_iam_policy_document" "ecs_task_assume_role" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_ecr_repository" "api" {
  name                 = "${var.name}/api"
  image_tag_mutability = "IMMUTABLE"
  image_scanning_configuration {
    scan_on_push = true
  }
  encryption_configuration {
    encryption_type = "AES256"
  }
  tags = merge(var.tags, { Component = "api" })
}

resource "aws_ecr_repository" "web" {
  name                 = "${var.name}/web"
  image_tag_mutability = "IMMUTABLE"
  image_scanning_configuration {
    scan_on_push = true
  }
  encryption_configuration {
    encryption_type = "AES256"
  }
  tags = merge(var.tags, { Component = "web" })
}

resource "aws_ecr_lifecycle_policy" "api" {
  repository = aws_ecr_repository.api.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Retain only the most recent tagged API images."
      selection = {
        tagStatus     = "tagged"
        tagPrefixList = ["v"]
        countType     = "imageCountMoreThan"
        countNumber   = var.retained_release_images
      }
      action = { type = "expire" }
    }]
  })
}

resource "aws_ecr_lifecycle_policy" "web" {
  repository = aws_ecr_repository.web.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Retain only the most recent tagged web images."
      selection = {
        tagStatus     = "tagged"
        tagPrefixList = ["v"]
        countType     = "imageCountMoreThan"
        countNumber   = var.retained_release_images
      }
      action = { type = "expire" }
    }]
  })
}

resource "aws_ecs_cluster" "this" {
  name = var.name
  setting {
    name  = "containerInsights"
    value = "disabled"
  }
  tags = var.tags
}


locals {
  task_role_permissions = {
    api = [
      { actions = ["s3:PutObject", "s3:GetObject"], resources = ["${var.resume_bucket_arn}/resumes/quarantine/*"] },
      { actions = ["sqs:SendMessage"], resources = [var.queue_arns[0]] }
    ]
    resume_scan = [
      { actions = ["s3:GetObject", "s3:DeleteObject"], resources = ["${var.resume_bucket_arn}/resumes/quarantine/*"] },
      { actions = ["s3:PutObject"], resources = ["${var.resume_bucket_arn}/resumes/clean/*"] },
      { actions = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:ChangeMessageVisibility", "sqs:GetQueueAttributes"], resources = [var.queue_arns[0]] },
      { actions = ["sqs:SendMessage", "sqs:GetQueueAttributes"], resources = [var.queue_arns[1]] }
    ]
    resume_extraction = [
      { actions = ["s3:GetObject"], resources = ["${var.resume_bucket_arn}/resumes/clean/*"] },
      { actions = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:ChangeMessageVisibility", "sqs:GetQueueAttributes"], resources = [var.queue_arns[1]] }
    ]
    notification = [
      { actions = ["sqs:SendMessage", "sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:ChangeMessageVisibility", "sqs:GetQueueAttributes"], resources = [var.queue_arns[2]] }
    ]
  }
  base_environment = [
    { name = "NODE_ENV", value = "production" },
    { name = "AWS_REGION", value = var.aws_region }
  ]
  api_environment = concat(local.base_environment, [
    { name = "S3_RESUME_BUCKET", value = var.resume_bucket_name },
    { name = "WEB_ORIGIN", value = var.web_origin },
    { name = "SQS_RESUME_QUEUE_URL", value = var.queue_urls["SQS_RESUME_QUEUE_URL"] }
  ])
  worker_environment = {
    resume_scan = concat(local.base_environment, [
      { name = "S3_RESUME_BUCKET", value = var.resume_bucket_name },
      { name = "CLAMAV_HOST", value = var.clamav_host },
      { name = "CLAMAV_PORT", value = tostring(var.clamav_port) },
      { name = "SQS_RESUME_QUEUE_URL", value = var.queue_urls["SQS_RESUME_QUEUE_URL"] },
      { name = "SQS_EXTRACTION_QUEUE_URL", value = var.queue_urls["SQS_EXTRACTION_QUEUE_URL"] }
    ])
    resume_extraction = concat(local.base_environment, [
      { name = "S3_RESUME_BUCKET", value = var.resume_bucket_name },
      { name = "SQS_EXTRACTION_QUEUE_URL", value = var.queue_urls["SQS_EXTRACTION_QUEUE_URL"] }
    ])
    notification = concat(local.base_environment, [
      { name = "SQS_NOTIFICATION_QUEUE_URL", value = var.queue_urls["SQS_NOTIFICATION_QUEUE_URL"] }
    ])
  }
  execution_components = toset(concat(keys(local.task_role_permissions), ["web"]))
  secret_environment = {
    for component in local.execution_components : component => [
      for name, value_from in lookup(var.task_secret_environment, component, {}) : { name = name, valueFrom = value_from }
    ]
  }
  worker_specs = {
    resume_scan = { command = ["node", "apps/api/dist/workers/resume-scan-worker.js"], cpu = 512, memory = 1024 }
    resume_extraction = { command = ["node", "apps/api/dist/workers/resume-extraction-worker.js"], cpu = 1024, memory = 2048 }
    notification = { command = ["node", "apps/api/dist/workers/notification-worker.js"], cpu = 256, memory = 512 }
  }
}
resource "aws_iam_role" "execution" {
  for_each = local.execution_components
  name = "${var.name}-${each.key}-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_task_assume_role.json
  tags = merge(var.tags, { Component = each.key })
}
resource "aws_iam_role_policy_attachment" "execution_managed" {
  for_each = local.execution_components
  role = aws_iam_role.execution[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}
resource "aws_iam_role_policy" "execution_secrets" {
  for_each = {
    for component in local.execution_components : component => lookup(var.task_secret_arns, component, [])
    if length(lookup(var.task_secret_arns, component, [])) > 0
  }
  name = "${var.name}-${each.key}-execution-secrets"
  role = aws_iam_role.execution[each.key].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = ["secretsmanager:GetSecretValue"]
      Resource = each.value
    }]
  })
}
resource "aws_iam_role" "task" {
  for_each = local.task_role_permissions
  name = "${var.name}-${each.key}-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_task_assume_role.json
  tags = merge(var.tags, { Component = each.key })
}
resource "aws_iam_role_policy" "task" {
  for_each = local.task_role_permissions
  name = "${var.name}-${each.key}-permissions"
  role = aws_iam_role.task[each.key].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [for permission in each.value : {
      Effect = "Allow"
      Action = permission.actions
      Resource = permission.resources
    }]
  })
}
resource "aws_cloudwatch_log_group" "api" {
  name = "/ecs/${var.name}/api"
  retention_in_days = var.log_retention_days
  tags = merge(var.tags, { Component = "api" })
}
resource "aws_cloudwatch_log_group" "web" {
  name = "/ecs/${var.name}/web"
  retention_in_days = var.log_retention_days
  tags = merge(var.tags, { Component = "web" })
}
resource "aws_cloudwatch_log_group" "worker" {
  for_each = local.worker_specs
  name = "/ecs/${var.name}/${each.key}"
  retention_in_days = var.log_retention_days
  tags = merge(var.tags, { Component = each.key })
}
resource "aws_security_group" "tasks" {
  name = "${var.name}-ecs-tasks"
  description = "Fargate ingress only from the application load balancer."
  vpc_id = var.vpc_id
  tags = var.tags
  dynamic "ingress" {
    for_each = var.alb_security_group_id == "" ? [] : [1]
    content {
      description = "API traffic from ALB"
      from_port = 3000
      to_port = 3000
      protocol = "tcp"
      security_groups = [var.alb_security_group_id]
    }
  }
  dynamic "ingress" {
    for_each = var.alb_security_group_id == "" ? [] : [1]
    content {
      description = "Web traffic from ALB"
      from_port = 8080
      to_port = 8080
      protocol = "tcp"
      security_groups = [var.alb_security_group_id]
    }
  }
  egress {
    from_port = 0
    to_port = 0
    protocol = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
resource "aws_ecs_task_definition" "api" {
  family = "${var.name}-api"
  requires_compatibilities = ["FARGATE"]
  network_mode = "awsvpc"
  cpu = "512"
  memory = "1024"
  execution_role_arn = aws_iam_role.execution["api"].arn
  task_role_arn = aws_iam_role.task["api"].arn
  container_definitions = jsonencode([{
    name = "api"
    image = "${aws_ecr_repository.api.repository_url}:${var.api_image_tag}"
    essential = true
    portMappings = [{ containerPort = 3000, hostPort = 3000, protocol = "tcp" }]
    environment = local.api_environment
    secrets = local.secret_environment["api"]
    healthCheck = {
      command = ["CMD-SHELL", "node -e \"fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\""]
      interval = 30
      timeout = 5
      retries = 3
      startPeriod = 60
    }
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group = aws_cloudwatch_log_group.api.name
        awslogs-region = var.aws_region
        awslogs-stream-prefix = "api"
      }
    }
  }])
  tags = merge(var.tags, { Component = "api" })
}
resource "aws_ecs_task_definition" "web" {
  family = "${var.name}-web"
  requires_compatibilities = ["FARGATE"]
  network_mode = "awsvpc"
  cpu = "256"
  memory = "512"
  execution_role_arn = aws_iam_role.execution["web"].arn
  container_definitions = jsonencode([{
    name = "web"
    image = "${aws_ecr_repository.web.repository_url}:${var.web_image_tag}"
    essential = true
    portMappings = [{ containerPort = 8080, hostPort = 8080, protocol = "tcp" }]
    healthCheck = {
      command = ["CMD-SHELL", "wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1"]
      interval = 30
      timeout = 5
      retries = 3
      startPeriod = 10
    }
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group = aws_cloudwatch_log_group.web.name
        awslogs-region = var.aws_region
        awslogs-stream-prefix = "web"
      }
    }
  }])
  tags = merge(var.tags, { Component = "web" })
}
resource "aws_ecs_task_definition" "worker" {
  for_each = local.worker_specs
  family = "${var.name}-${each.key}"
  requires_compatibilities = ["FARGATE"]
  network_mode = "awsvpc"
  cpu = tostring(each.value.cpu)
  memory = tostring(each.value.memory)
  execution_role_arn = aws_iam_role.execution[each.key].arn
  task_role_arn = aws_iam_role.task[each.key].arn
  container_definitions = jsonencode([{
    name = each.key
    image = "${aws_ecr_repository.api.repository_url}:${var.api_image_tag}"
    essential = true
    command = each.value.command
    environment = local.worker_environment[each.key]
    secrets = local.secret_environment[each.key]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group = aws_cloudwatch_log_group.worker[each.key].name
        awslogs-region = var.aws_region
        awslogs-stream-prefix = each.key
      }
    }
  }])
  tags = merge(var.tags, { Component = each.key })
}
resource "aws_ecs_service" "api" {
  count = var.enable_ecs_services ? 1 : 0
  name = "${var.name}-api"
  cluster = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.api.arn
  desired_count = var.api_desired_count
  enable_execute_command = false
  launch_type = "FARGATE"
  platform_version = "LATEST"
  health_check_grace_period_seconds = 120
  deployment_circuit_breaker {
    enable = true
    rollback = true
  }
  network_configuration {
    subnets = var.service_subnet_ids
    security_groups = [aws_security_group.tasks.id]
    assign_public_ip = var.assign_public_ip
  }
  load_balancer {
    target_group_arn = var.api_target_group_arn
    container_name = "api"
    container_port = 3000
  }
  tags = merge(var.tags, { Component = "api" })
}
resource "aws_ecs_service" "web" {
  count = var.enable_ecs_services ? 1 : 0
  name = "${var.name}-web"
  cluster = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.web.arn
  desired_count = var.web_desired_count
  enable_execute_command = false
  launch_type = "FARGATE"
  platform_version = "LATEST"
  deployment_circuit_breaker {
    enable = true
    rollback = true
  }
  network_configuration {
    subnets = var.service_subnet_ids
    security_groups = [aws_security_group.tasks.id]
    assign_public_ip = var.assign_public_ip
  }
  load_balancer {
    target_group_arn = var.web_target_group_arn
    container_name = "web"
    container_port = 8080
  }
  tags = merge(var.tags, { Component = "web" })
}
resource "aws_ecs_service" "worker" {
  for_each = var.enable_ecs_services ? local.worker_specs : {}
  name = "${var.name}-${each.key}"
  cluster = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.worker[each.key].arn
  desired_count = lookup(var.worker_desired_counts, each.key, 1)
  enable_execute_command = false
  launch_type = "FARGATE"
  platform_version = "LATEST"
  deployment_circuit_breaker {
    enable = true
    rollback = true
  }
  network_configuration {
    subnets = var.service_subnet_ids
    security_groups = [aws_security_group.tasks.id]
    assign_public_ip = var.assign_public_ip
  }
  tags = merge(var.tags, { Component = each.key })
}
