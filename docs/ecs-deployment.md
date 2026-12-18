# ECS and ALB deployment foundation

All infrastructure is opt-in. Defaults remain enable_container_platform=false, enable_public_alb=false, enable_managed_database=false and enable_ecs_services=false.

The container module defines Fargate task definitions for API, web, resume scan, resume extraction and notification. ECS services are created only when enable_ecs_services=true, which requires both the container platform and HTTPS ALB flags.

The HTTPS ALB forwards /api/* and /health to the API target group. Other paths go to the web target group. API health uses /health; web health uses /.

Fargate tasks currently use public subnets with public IP assignment to avoid a paid NAT gateway. The task security group accepts inbound API/web ports only from the ALB security group. For private-only tasks, provision NAT or required VPC endpoints and set assign_public_ip=false while selecting private app subnets.

Default bootstrap image tags are placeholders; do not enable services until the corresponding image tags exist in ECR. CI only builds local images and never pushes them. Set immutable tags through api_image_tag and web_image_tag after a separately approved release.

Map container_secret_environment variable names to Secrets Manager ARN selectors, and include the underlying secret ARNs in container_secret_arns so the ECS execution role can retrieve them. API and worker tasks currently share the configured secret map; refine secret exposure before production. Configure web_origins and ACM certificate for the actual domain.

Before any apply, run Terraform fmt/init/validate, inspect a plan, verify database ingress, secrets, task roles, target health and network egress. No apply is authorized by the repository CI.
\nThe resume-scan worker requires a reachable ClamAV daemon. Set clamav_host and clamav_port to that endpoint and allow TCP 3310 (or the configured port) from the ECS task security group at the scanner security group. This repository does not provision a ClamAV ECS service; do not set the scan worker desired count above zero until the scanner is reachable. The notification worker also requires SMTP_HOST and MAIL_FROM, and the extraction worker requires working S3 access.\n\nWorker ECS services are created with desired count zero by default. After the S3 bucket, database URL, ClamAV endpoint and SMTP configuration have been verified, set worker_desired_counts to nonzero values for the specific workers that are ready. API and web desired counts default to one only when ECS services are explicitly enabled.\n