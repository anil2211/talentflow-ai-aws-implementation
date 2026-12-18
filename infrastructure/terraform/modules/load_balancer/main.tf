variable "name" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "public_subnet_ids" {
  type = list(string)
}

variable "certificate_arn" {
  type = string
}

variable "target_port" {
  type    = number
  default = 3000
}

variable "tags" {
  type    = map(string)
  default = {}
}

resource "aws_security_group" "alb" {
  name        = "${var.name}-alb"
  description = "Public HTTPS ingress to the application load balancer."
  vpc_id      = var.vpc_id
  tags        = var.tags

  ingress {
    description = "HTTPS ingress"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_lb" "application" {
  name                       = substr("${var.name}-alb", 0, 32)
  internal                   = false
  load_balancer_type         = "application"
  security_groups            = [aws_security_group.alb.id]
  subnets                    = var.public_subnet_ids
  enable_deletion_protection = true
  drop_invalid_header_fields = true
  tags                       = var.tags
}

resource "aws_lb_target_group" "application" {
  name        = substr("${var.name}-api", 0, 32)
  port        = var.target_port
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = var.vpc_id
  tags        = var.tags

  health_check {
    enabled             = true
    path                = "/health"
    protocol            = "HTTP"
    matcher             = "200"
    interval            = 30
    healthy_threshold   = 2
    unhealthy_threshold = 3
    timeout             = 5
  }
}

resource "aws_lb_target_group" "web" {
  name = substr("${var.name}-web", 0, 32)
  port = 8080
  protocol = "HTTP"
  target_type = "ip"
  vpc_id = var.vpc_id
  tags = var.tags
  health_check {
    enabled = true
    path = "/"
    protocol = "HTTP"
    matcher = "200"
    interval = 30
    healthy_threshold = 2
    unhealthy_threshold = 3
    timeout = 5
  }
}
resource "aws_lb_listener" "https" {
  load_balancer_arn = aws_lb.application.arn
  port = 443
  protocol = "HTTPS"
  ssl_policy = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn = var.certificate_arn
  default_action {
    type = "forward"
    target_group_arn = aws_lb_target_group.web.arn
  }
}
resource "aws_lb_listener_rule" "api" {
  listener_arn = aws_lb_listener.https.arn
  priority = 100
  action {
    type = "forward"
    target_group_arn = aws_lb_target_group.application.arn
  }
  condition {
    path_pattern {
      values = ["/api", "/api/*"]
    }
  }
}
resource "aws_lb_listener_rule" "health" {
  listener_arn = aws_lb_listener.https.arn
  priority = 110
  action {
    type = "forward"
    target_group_arn = aws_lb_target_group.application.arn
  }
  condition {
    path_pattern {
      values = ["/health"]
    }
  }
}

output "dns_name" {
  value = aws_lb.application.dns_name
}

output "security_group_id" {
  value = aws_security_group.alb.id
}

output "target_group_arn" { value = aws_lb_target_group.application.arn }
output "api_target_group_arn" { value = aws_lb_target_group.application.arn }
output "web_target_group_arn" { value = aws_lb_target_group.web.arn }
output "listener_arn" { value = aws_lb_listener.https.arn }
