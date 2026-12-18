# Security and release gate review

## Controls present
- API uses Helmet, an explicit CORS allow-list, JSON body-size limits, general and stricter authentication rate limits, Zod validation, bcrypt password hashing and HS256 JWTs with pinned algorithm, issuer, audience and expiry. Production trusts one reverse-proxy hop for correct client-IP rate limiting behind the ALB.
- Candidate data handlers apply candidate ownership filters; recruiter/admin routes use role guards.
- Resume uploads are limited by declared MIME type and size, stored in a private bucket, signature-validated and scanned before promotion to the clean prefix.
- SQS queues use encryption and DLQ redrive. Consumers acknowledge only after handlers complete.
- ECS task IAM roles and execution roles are separated by component. Secret reads are restricted to the matching execution role; task IAM scopes S3 quarantine/clean prefixes and the required individual SQS queues. Task ingress is limited to ALB security group sources.
- ECS resources/services remain opt-in. CI does not apply Terraform or push container images.

## Required before production
- Configure `container_task_secret_environment` and `container_task_secret_arns` for each backend task. Every backend task needs DATABASE_URL, API needs JWT_SECRET, and notification needs SMTP_HOST/MAIL_FROM. Keep SMTP credentials only on the notification task.
- Replace bootstrap image tags with immutable tags only after an approved image build/push.
- Configure web_origins to the real HTTPS origin and use a certificate matching the application domain.
- Dev Fargate wiring uses public subnets with public IPs to avoid NAT gateway cost. Task security groups have no public ingress and allow API/web ports only from the ALB; worker tasks have no ingress. This is a cost trade-off, not private-subnet isolation. Private-only deployment requires NAT or ECR, Logs, S3, SQS and Secrets Manager VPC endpoints.
- The optional RDS security group still requires explicit ingress from the ECS task security group before managed database enablement.
- Validate /health readiness, ALB target health, SQS visibility timeout and runtime permissions against the release image.
- Verify SQS visibility heartbeat and DLQ redrive in a dedicated AWS test account; define a retention policy for processed_queue_events before high-volume production use.
- SMTP send followed by SENT-state persistence remains at-least-once; a crash between them can duplicate mail.
- Run dependency audit, secret scanning, IDOR/authorization tests, upload malware tests and a human-reviewed threat model against the release commit.

## Verification boundary
Playwright tests mock API responses and verify browser flows/layout. Docker Compose starts PostgreSQL, applies migrations/seeds sample data, then starts API and web. Neither creates AWS resources. S3 upload, ClamAV-backed cloud scanning, SQS redrive and SMTP delivery require separate service configuration and isolated integration verification.
