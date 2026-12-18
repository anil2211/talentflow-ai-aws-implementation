variable "name" {
  type = string
}

variable "tags" {
  type    = map(string)
  default = {}
}

resource "aws_sqs_queue" "resume_dlq" {
  name                      = "${var.name}-resume-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
  tags                      = var.tags
}

resource "aws_sqs_queue" "resume_processing" {
  name                       = "${var.name}-resume-processing"
  visibility_timeout_seconds = 300
  message_retention_seconds  = 345600
  receive_wait_time_seconds  = 20
  sqs_managed_sse_enabled    = true
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.resume_dlq.arn
    maxReceiveCount     = 5
  })
  tags = var.tags
}

resource "aws_sqs_queue" "extraction_dlq" {
  name                      = "${var.name}-extraction-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
  tags                      = var.tags
}

resource "aws_sqs_queue" "extraction_processing" {
  name                       = "${var.name}-extraction-processing"
  visibility_timeout_seconds = 300
  message_retention_seconds  = 345600
  receive_wait_time_seconds  = 20
  sqs_managed_sse_enabled    = true
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.extraction_dlq.arn
    maxReceiveCount     = 5
  })
  tags = var.tags
}

resource "aws_sqs_queue" "notification_dlq" {
  name                      = "${var.name}-notification-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
  tags                      = var.tags
}

resource "aws_sqs_queue" "notification_processing" {
  name                       = "${var.name}-notification-processing"
  visibility_timeout_seconds = 300
  message_retention_seconds  = 345600
  receive_wait_time_seconds  = 20
  sqs_managed_sse_enabled    = true
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.notification_dlq.arn
    maxReceiveCount     = 5
  })
  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "resume_dlq_messages" {
  alarm_name          = "${var.name}-resume-dlq-not-empty"
  alarm_description   = "Resume processing messages have reached the dead-letter queue."
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = {
    QueueName = aws_sqs_queue.resume_dlq.name
  }
  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "resume_queue_age" {
  alarm_name          = "${var.name}-resume-queue-age"
  alarm_description   = "Resume processing messages are waiting longer than five minutes."
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateAgeOfOldestMessage"
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 2
  threshold           = 300
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = {
    QueueName = aws_sqs_queue.resume_processing.name
  }
  tags = var.tags
}

output "resume_queue_url" {
  value = aws_sqs_queue.resume_processing.url
}

output "resume_queue_arn" {
  value = aws_sqs_queue.resume_processing.arn
}

output "resume_dlq_url" {
  value = aws_sqs_queue.resume_dlq.url
}

output "extraction_queue_url" {
  value = aws_sqs_queue.extraction_processing.url
}

output "extraction_queue_arn" {
  value = aws_sqs_queue.extraction_processing.arn
}

output "extraction_dlq_url" {
  value = aws_sqs_queue.extraction_dlq.url
}

output "notification_queue_url" {
  value = aws_sqs_queue.notification_processing.url
}

output "notification_queue_arn" {
  value = aws_sqs_queue.notification_processing.arn
}

output "notification_dlq_url" {
  value = aws_sqs_queue.notification_dlq.url
}
