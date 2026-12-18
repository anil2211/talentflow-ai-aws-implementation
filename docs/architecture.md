# Architecture overview

## Application flow

1. Recruiter creates and publishes a job from the authenticated recruiter workspace.
2. Candidate registers, maintains a profile, browses open jobs and submits an application.
3. The API derives candidate identity from the JWT, validates input and records application/audit/email-outbox events transactionally.
4. Candidate uploads a PDF/DOCX file through a short-lived presigned S3 URL into the private quarantine prefix.
5. The ClamAV worker validates the file signature and scans the object. Clean files are copied to a separate private clean prefix; detected malware and malformed files are rejected.
6. The extraction worker parses selectable PDF text or DOCX text, extracts bounded contact/skill evidence and validates extracted values against the source text. Full extracted text is not persisted.
7. Recruiter screening combines candidate-declared skills and source-validated extracted skills. The deterministic overlap score remains authoritative; optional Ollama output can only select from supplied evidence. Human review remains mandatory.
8. Recruiter schedules an interview. Candidate sees interview details in their portal; application/interview events enter the transactional email outbox.
9. SMTP and resume workers deliver/process asynchronously with bounded retries, backoff and explicit failure states.
10. Audit events and operational telemetry are retained.

The SQS processing queue and DLQ are provisioned in Terraform with CloudWatch alarms, but the current local workers still poll PostgreSQL. SQS event consumption is a subsequent integration step.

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
