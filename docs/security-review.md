# Security and release gate review

## Controls present
- API uses Helmet, an explicit CORS allow-list, JSON body-size limits, API rate limiting, Zod validation, bcrypt password hashing and JWT role authorization.
- Candidate data handlers apply candidate ownership filters; recruiter/admin routes use role guards.
- Resume uploads are limited by declared MIME type and size, stored in a private bucket, signature-validated and scanned before promotion to the clean prefix.
- SQS queues use encryption and DLQ redrive. Consumers acknowledge only after handlers complete.
- ECS task IAM roles are separated for API, resume scan, extraction and notifications. Task ingress is limited to ALB security group sources.
- ECS resources/services remain opt-in. CI does not apply Terraform or push container images.

## Required before production
- Configure secret environment mappings and exact secret ARNs for DATABASE_URL, JWT_SECRET and SMTP variables. Keep execution-role permissions synchronized with secret ARNs.
- Replace bootstrap image tags with immutable tags only after an approved image build/push.
- Configure web_origins to the real HTTPS origin and use a certificate matching the application domain.
- Initial Fargate wiring uses public subnets with public IPs to avoid NAT gateway cost. Task security groups have no public ingress and allow application ports only from the ALB. This is a cost trade-off, not private-subnet isolation. Private-only deployment requires NAT or ECR, Logs, S3 and SQS VPC endpoints.
- The optional RDS security group still requires explicit ingress from the ECS task security group before managed database enablement.
- Validate /health readiness, ALB target health, SQS visibility timeout and runtime permissions against the release image.
- Add durable event-ID inbox/deduplication and extend visibility for extraction jobs exceeding 120 seconds.
- SMTP send followed by SENT-state persistence remains at-least-once; a crash between them can duplicate mail.
- Run dependency audit, secret scanning, IDOR/authorization tests, upload malware tests and a human-reviewed threat model against the release commit.

## Verification boundary
Playwright tests mock API responses and verify browser flows/layout. Docker Compose starts PostgreSQL, applies migrations/seeds sample data, then starts API and web. Neither creates AWS resources. S3 upload, ClamAV-backed cloud scanning, SQS redrive and SMTP delivery require separate service configuration and isolated integration verification.
