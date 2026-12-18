# Architecture overview

## Application flow

1. Recruiter creates and publishes a job.
2. Candidate submits profile and resume.
3. API validates the application and stores metadata.
4. Resume object is stored privately in S3 (planned production integration).
5. An asynchronous event is queued for resume extraction and screening.
6. AI-assisted results are presented with evidence and human review.
7. Recruiter schedules interviews and records feedback.
8. Audit events and operational telemetry are retained.

## AWS target architecture

- Route 53 and CloudFront: optional DNS and edge delivery when a domain is available.
- Application Load Balancer: HTTPS ingress to application compute.
- VPC across two Availability Zones: public ingress subnets, private application subnets, isolated database subnets.
- EC2 Auto Scaling or ECS: choose one compute path for the first deployment; do not deploy EC2 and ECS redundantly without a requirement.
- RDS PostgreSQL: private relational database with backups and encryption.
- S3: private, encrypted, versioned resume/document storage.
- SQS with DLQ: asynchronous resume-processing queue.
- Lambda: event-driven processing tasks where execution limits and dependencies fit.
- EventBridge: domain event routing.
- SNS: operational notifications.
- API Gateway: only for separately exposed serverless endpoints.
- CloudWatch: metrics, logs, dashboards and alarms.
- IAM, CloudTrail and AWS Config: access governance and audit.

## Security boundaries

- No public database access.
- No public S3 ACLs.
- Use IAM roles instead of long-lived access keys on compute.
- Store secrets in a managed secret store; never commit them.
- Enforce HTTPS at ingress and least-privilege security groups.
- Resume files and candidate data are sensitive personal data; use synthetic data during development.

## Cost posture

The target diagram is not a requirement to activate every service simultaneously. NAT Gateways, RDS, ALB, EC2, CloudFront requests, logs and data transfer can incur costs. Start with local development and validate Terraform plans before deployment.
