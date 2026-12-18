import "dotenv/config";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { RequestHandler } from "express";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/library";
import { calculateSkillMatch } from "./services/matching.js";
import { createScreeningNarrative } from "./services/screening.js";
import { z } from "zod";
import { createQueueEvent, publishQueueEvent } from "./services/queue.js";

const app = express();
const prisma = new PrismaClient();
const port = Number(process.env.PORT ?? 3000);
const jwtSecret = process.env.JWT_SECRET;
const resumeBucket = process.env.S3_RESUME_BUCKET;
const s3 = new S3Client({ region: process.env.AWS_REGION ?? "ap-south-1" });
const allowedOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:5173")
  .split(",").map((origin) => origin.trim()).filter(Boolean);

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: (origin, callback) => {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
  return callback(new Error("Origin is not allowed by CORS"));
} }));
app.use(express.json({ limit: "1mb" }));
app.use("/api", rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-7", legacyHeaders: false }));

const jobCreateSchema = z.object({
  title: z.string().trim().min(3).max(120),
  department: z.string().trim().min(2).max(80),
  location: z.string().trim().min(2).max(120),
  employment: z.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP"]).default("FULL_TIME"),
  description: z.string().trim().min(20).max(20_000),
  requirements: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  status: z.enum(["DRAFT", "OPEN", "PAUSED", "CLOSED"]).default("DRAFT")
});
const applicationSchema = z.object({
  jobId: z.string().uuid(),
  coverLetter: z.string().trim().max(10_000).optional()
});
const registerSchema = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()), password: z.string().min(12).max(128) });
const recruiterCreateSchema = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().email().transform((value) => value.toLowerCase()), password: z.string().min(12).max(128) });
const applicationStatusSchema = z.object({ status: z.enum(["RECEIVED", "SCREENING", "SHORTLISTED", "INTERVIEW", "OFFER", "HIRED", "REJECTED"]) });
const candidateProfileSchema = z.object({ fullName: z.string().trim().min(2).max(120), phone: z.string().trim().max(30).optional().or(z.literal("")), location: z.string().trim().max(120).optional().or(z.literal("")), skills: z.array(z.string().trim().min(1).max(60)).max(50) });
const loginSchema = z.object({ email: z.string().trim().email().transform((value) => value.toLowerCase()), password: z.string().min(1).max(128) });
const resumeUploadSchema = z.object({ fileName: z.string().trim().min(1).max(180), mimeType: z.enum(["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]), sizeBytes: z.number().int().positive().max(10 * 1024 * 1024) });
const resumeConfirmSchema = resumeUploadSchema.extend({ storageKey: z.string().min(1).max(500) });
const interviewSchema = z.object({
  applicationId: z.string().uuid(),
  scheduledAt: z.coerce.date(),
  durationMins: z.number().int().min(15).max(240).default(45),
  interviewer: z.string().trim().min(2).max(120),
  meetingUrl: z.string().url().optional()
});


type AuthenticatedRequest = express.Request & { auth?: { userId: string; role: "ADMIN" | "RECRUITER" | "CANDIDATE" } };
const requireAuth: RequestHandler = (req, res, next) => {
  if (!jwtSecret || jwtSecret.length < 32) return res.status(503).json({ error: "Authentication is not configured securely" });
  const header = req.header("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ error: "Authentication required" });
  try {
    const payload = jwt.verify(token, jwtSecret) as jwt.JwtPayload;
    if (typeof payload.sub !== "string" || !["ADMIN", "RECRUITER", "CANDIDATE"].includes(String(payload.role))) {
      return res.status(401).json({ error: "Invalid authentication token" });
    }
    (req as AuthenticatedRequest).auth = { userId: payload.sub, role: payload.role as "ADMIN" | "RECRUITER" | "CANDIDATE" };
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired authentication token" });
  }
};
const requireRole = (...roles: Array<"ADMIN" | "RECRUITER" | "CANDIDATE">): RequestHandler => (req, res, next) => {
  const auth = (req as AuthenticatedRequest).auth;
  if (!auth) return res.status(401).json({ error: "Authentication required" });
  if (!roles.includes(auth.role)) return res.status(403).json({ error: "Insufficient permissions" });
  return next();
};

app.post("/api/v1/auth/register", async (req, res, next) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid registration details", details: parsed.error.flatten() });
  if (!jwtSecret || jwtSecret.length < 32) return res.status(503).json({ error: "Authentication is not configured securely" });
  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const created = await tx.user.create({ data: { name: parsed.data.name, email: parsed.data.email, passwordHash, role: "CANDIDATE" } });
      await tx.candidate.create({ data: { userId: created.id, fullName: created.name, email: created.email } });
      return created;
    });
    const token = jwt.sign({ role: user.role }, jwtSecret, { subject: user.id, expiresIn: "8h" });
    return res.status(201).json({ data: { user: { id: user.id, name: user.name, email: user.email, role: user.role }, token } });
  } catch (error) {
    if (error instanceof PrismaClientKnownRequestError && error.code === "P2002") return res.status(409).json({ error: "An account with this email already exists" });
    return next(error);
  }
});

app.post("/api/v1/auth/login", async (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid login details" });
  if (!jwtSecret || jwtSecret.length < 32) return res.status(503).json({ error: "Authentication is not configured securely" });
  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) return res.status(401).json({ error: "Email or password is incorrect" });
    const token = jwt.sign({ role: user.role }, jwtSecret, { subject: user.id, expiresIn: "8h" });
    return res.json({ data: { user: { id: user.id, name: user.name, email: user.email, role: user.role }, token } });
  } catch (error) { return next(error); }
});

app.get("/health", async (_req, res) => {
  let database = "disconnected";
  try { await prisma.$queryRaw`SELECT 1`; database = "connected"; } catch { /* readiness is reported below */ }
  res.status(database === "connected" ? 200 : 503).json({
    status: database === "connected" ? "ok" : "degraded",
    service: "talentflow-api",
    database,
    timestamp: new Date().toISOString()
  });
});

app.get("/api/v1/jobs", async (req, res, next) => {
  try {
    const status = req.query.status ? z.enum(["DRAFT", "OPEN", "PAUSED", "CLOSED"]).safeParse(req.query.status) : null;
    if (status && !status.success) return res.status(400).json({ error: "Invalid job status filter" });
    const jobs = await prisma.job.findMany({
      where: status?.success ? { status: status.data } : { status: "OPEN" },
      include: { _count: { select: { applications: true } } },
      orderBy: { createdAt: "desc" }
    });
    return res.json({ data: jobs.map(({ _count, ...job }) => ({ ...job, applicants: _count.applications })) });
  } catch (error) { return next(error); }
});


app.post("/api/v1/users/recruiters", requireAuth, requireRole("ADMIN"), async (req, res, next) => {
  const parsed = recruiterCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid recruiter details", details: parsed.error.flatten() });
  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.user.create({ data: { name: parsed.data.name, email: parsed.data.email, passwordHash, role: "RECRUITER" }, select: { id: true, name: true, email: true, role: true, createdAt: true } });
    return res.status(201).json({ data: user });
  } catch (error) {
    if (error instanceof PrismaClientKnownRequestError && error.code === "P2002") return res.status(409).json({ error: "An account with this email already exists" });
    return next(error);
  }
});

app.get("/api/v1/applications", requireAuth, requireRole("ADMIN", "RECRUITER"), async (req, res, next) => {
  try {
    const status = req.query.status ? z.enum(["RECEIVED", "SCREENING", "SHORTLISTED", "INTERVIEW", "OFFER", "HIRED", "REJECTED"]).safeParse(req.query.status) : null;
    if (status && !status.success) return res.status(400).json({ error: "Invalid application status filter" });
    const applications = await prisma.application.findMany({
      where: status?.success ? { status: status.data } : undefined,
      include: { candidate: { select: { id: true, fullName: true, email: true, skills: true } }, job: { select: { id: true, title: true, department: true } }, interviews: true },
      orderBy: { createdAt: "desc" }, take: 100
    });
    return res.json({ data: applications });
  } catch (error) { return next(error); }
});

app.patch("/api/v1/applications/:id/status", requireAuth, requireRole("ADMIN", "RECRUITER"), async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const parsed = applicationStatusSchema.safeParse(req.body);
  if (!id.success || !parsed.success) return res.status(400).json({ error: "Invalid application ID or status" });
  try {
    const auth = (req as AuthenticatedRequest).auth!;
    const updated = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const previous = await tx.application.findUnique({ where: { id: id.data }, select: { status: true } });
      if (!previous) throw new PrismaClientKnownRequestError("Application not found", { code: "P2025", clientVersion: Prisma.prismaVersion.client });
      const application = await tx.application.update({
        where: { id: id.data }, data: { status: parsed.data.status },
        include: { candidate: { select: { email: true } }, job: { select: { title: true } } }
      });
      await tx.auditLog.create({ data: { userId: auth.userId, action: "APPLICATION_STATUS_CHANGED", entityType: "APPLICATION", entityId: application.id, metadata: { status: parsed.data.status } } });
      if (previous.status !== parsed.data.status) {
        await tx.emailNotification.create({ data: {
          eventType: "APPLICATION_STATUS_CHANGED", recipient: application.candidate.email,
          subject: `Application update: ${application.job.title}`,
          text: `Your application for ${application.job.title} has moved to the ${parsed.data.status.replace("_", " ")} stage. Sign in to your TalentFlow candidate portal to view the latest status.`
        } });
      }
      return application;
    });
    return res.json({ data: updated });
  } catch (error) {
    if (error instanceof PrismaClientKnownRequestError && error.code === "P2025") return res.status(404).json({ error: "Application not found" });
    return next(error);
  }
});

app.post("/api/v1/jobs", requireAuth, requireRole("ADMIN", "RECRUITER"), async (req, res, next) => {
  const parsed = jobCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid job details", details: parsed.error.flatten() });
  try {
    const job = await prisma.job.create({ data: parsed.data });
    return res.status(201).json({ data: job });
  } catch (error) { return next(error); }
});

app.post("/api/v1/applications", requireAuth, requireRole("CANDIDATE"), async (req, res, next) => {
  const parsed = applicationSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid application", details: parsed.error.flatten() });
  try {
    const auth = (req as AuthenticatedRequest).auth!;
    const [candidate, job] = await Promise.all([
      prisma.candidate.findUnique({ where: { userId: auth.userId }, select: { id: true } }),
      prisma.job.findFirst({ where: { id: parsed.data.jobId, status: "OPEN" }, select: { id: true } })
    ]);
    if (!candidate) return res.status(404).json({ error: "Candidate profile not found" });
    if (!job) return res.status(404).json({ error: "Open job not found" });
    const application = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const created = await tx.application.create({
        data: { jobId: job.id, candidateId: candidate.id, coverLetter: parsed.data.coverLetter },
        include: { candidate: { select: { id: true, fullName: true, email: true } }, job: { select: { id: true, title: true } } }
      });
      await tx.auditLog.create({ data: {
        userId: auth.userId, action: "APPLICATION_SUBMITTED", entityType: "APPLICATION",
        entityId: created.id, metadata: { jobId: job.id }
      } });
      await tx.emailNotification.create({ data: {
        eventType: "APPLICATION_SUBMITTED", recipient: created.candidate.email,
        subject: `Application received: ${created.job.title}`,
        text: `We received your application for ${created.job.title}. You can sign in to your TalentFlow candidate portal to track its progress.`
      } });
      return created;
    });
    return res.status(201).json({ data: application });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ error: "You have already applied for this position" });
    }
    return next(error);
  }
});


app.post("/api/v1/resumes/upload-url", requireAuth, requireRole("CANDIDATE"), async (req, res, next) => {
  const parsed = resumeUploadSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Resume must be a PDF or DOCX file no larger than 10 MB", details: parsed.error.flatten() });
  if (!resumeBucket) return res.status(503).json({ error: "Resume storage is not configured" });
  try {
    const auth = (req as AuthenticatedRequest).auth!;
    const candidate = await prisma.candidate.findUnique({ where: { userId: auth.userId }, select: { id: true } });
    if (!candidate) return res.status(404).json({ error: "Candidate profile not found" });
    const safeName = parsed.data.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "resume";
    const storageKey = `resumes/quarantine/${candidate.id}/${randomUUID()}-${safeName}`;
    const command = new PutObjectCommand({ Bucket: resumeBucket, Key: storageKey, ContentType: parsed.data.mimeType, ContentLength: parsed.data.sizeBytes, Metadata: { candidateid: candidate.id } });
    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });
    return res.json({ data: { uploadUrl, storageKey, expiresIn: 300, headers: { "Content-Type": parsed.data.mimeType } } });
  } catch (error) { return next(error); }
});

app.post("/api/v1/resumes/confirm", requireAuth, requireRole("CANDIDATE"), async (req, res, next) => {
  const parsed = resumeConfirmSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid resume confirmation details" });
  if (!resumeBucket) return res.status(503).json({ error: "Resume storage is not configured" });
  try {
    const auth = (req as AuthenticatedRequest).auth!;
    const candidate = await prisma.candidate.findUnique({ where: { userId: auth.userId }, select: { id: true } });
    if (!candidate) return res.status(404).json({ error: "Candidate profile not found" });
    if (!parsed.data.storageKey.startsWith(`resumes/quarantine/${candidate.id}/`)) return res.status(403).json({ error: "Resume storage key does not belong to this candidate" });
    const object = await s3.send(new HeadObjectCommand({ Bucket: resumeBucket, Key: parsed.data.storageKey }));
    if (object.ContentLength !== parsed.data.sizeBytes || object.ContentType !== parsed.data.mimeType || object.Metadata?.candidateid !== candidate.id) return res.status(400).json({ error: "Uploaded object metadata does not match the submitted file details" });
    const resume = await prisma.resume.create({ data: { candidateId: candidate.id, storageKey: parsed.data.storageKey, originalName: parsed.data.fileName, mimeType: parsed.data.mimeType, sizeBytes: parsed.data.sizeBytes, status: "PENDING_SCAN" } });
    try {
      await publishQueueEvent(createQueueEvent("resume.scan.requested", resume.id));
    } catch (queueError) {
      // The database remains the durable source of truth; the legacy polling worker can recover this event.
      console.error("Unable to publish resume scan event; database fallback remains active:", queueError);
    }
    return res.status(201).json({ data: resume, message: "Resume received and held for security scanning." });
  } catch (error) {
    if (error instanceof PrismaClientKnownRequestError && error.code === "P2002") return res.status(409).json({ error: "This resume upload was already confirmed" });
    return next(error);
  }
});

app.get("/api/v1/candidates/me/interviews", requireAuth, requireRole("CANDIDATE"), async (req, res, next) => {
  try {
    const auth = (req as AuthenticatedRequest).auth!;
    const candidate = await prisma.candidate.findUnique({ where: { userId: auth.userId }, select: { id: true } });
    if (!candidate) return res.status(404).json({ error: "Candidate profile not found" });
    const interviews = await prisma.interview.findMany({
      where: { application: { candidateId: candidate.id } },
      include: { application: { include: { job: { select: { title: true, department: true, location: true } } } } },
      orderBy: { scheduledAt: "asc" }, take: 50
    });
    return res.json({ data: interviews });
  } catch (error) { return next(error); }
});

app.get("/api/v1/resumes", requireAuth, requireRole("CANDIDATE"), async (req, res, next) => {
  try {
    const auth = (req as AuthenticatedRequest).auth!;
    const candidate = await prisma.candidate.findUnique({ where: { userId: auth.userId }, select: { id: true } });
    if (!candidate) return res.status(404).json({ error: "Candidate profile not found" });
    const resumes = await prisma.resume.findMany({ where: { candidateId: candidate.id }, orderBy: { createdAt: "desc" }, select: { id: true, originalName: true, mimeType: true, sizeBytes: true, status: true, extractionStatus: true, extractedAt: true, extractionError: true, createdAt: true } });
    return res.json({ data: resumes });
  } catch (error) { return next(error); }
});

app.get("/api/v1/candidates/me", requireAuth, requireRole("CANDIDATE"), async (req, res, next) => {
  try {
    const auth = (req as AuthenticatedRequest).auth!;
    const candidate = await prisma.candidate.findUnique({
      where: { userId: auth.userId },
      select: { id: true, fullName: true, email: true, phone: true, location: true, skills: true, createdAt: true }
    });
    if (!candidate) return res.status(404).json({ error: "Candidate profile not found" });
    return res.json({ data: candidate });
  } catch (error) { return next(error); }
});

app.patch("/api/v1/candidates/me", requireAuth, requireRole("CANDIDATE"), async (req, res, next) => {
  const parsed = candidateProfileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid candidate profile", details: parsed.error.flatten() });
  try {
    const auth = (req as AuthenticatedRequest).auth!;
    const candidate = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const updated = await tx.candidate.update({
        where: { userId: auth.userId },
        data: { fullName: parsed.data.fullName, phone: parsed.data.phone || null, location: parsed.data.location || null, skills: parsed.data.skills }
      });
      await tx.user.update({ where: { id: auth.userId }, data: { name: parsed.data.fullName } });
      await tx.auditLog.create({ data: { userId: auth.userId, action: "CANDIDATE_PROFILE_UPDATED", entityType: "CANDIDATE", entityId: updated.id } });
      return updated;
    });
    return res.json({ data: { id: candidate.id, fullName: candidate.fullName, email: candidate.email, phone: candidate.phone, location: candidate.location, skills: candidate.skills, createdAt: candidate.createdAt } });
  } catch (error) {
    if (error instanceof PrismaClientKnownRequestError && error.code === "P2025") return res.status(404).json({ error: "Candidate profile not found" });
    return next(error);
  }
});

app.get("/api/v1/candidates/me/applications", requireAuth, requireRole("CANDIDATE"), async (req, res, next) => {
  try {
    const auth = (req as AuthenticatedRequest).auth!;
    const candidate = await prisma.candidate.findUnique({ where: { userId: auth.userId }, select: { id: true } });
    if (!candidate) return res.status(404).json({ error: "Candidate profile not found" });
    const applications = await prisma.application.findMany({
      where: { candidateId: candidate.id },
      include: { job: { select: { id: true, title: true, department: true, location: true } } },
      orderBy: { createdAt: "desc" }
    });
    return res.json({ data: applications });
  } catch (error) { return next(error); }
});

app.get("/api/v1/candidates", requireAuth, requireRole("ADMIN", "RECRUITER"), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 20));
    const [data, total] = await prisma.$transaction([
      prisma.candidate.findMany({ skip: (page - 1) * pageSize, take: pageSize, orderBy: { createdAt: "desc" }, include: { _count: { select: { applications: true } } } }),
      prisma.candidate.count()
    ]);
    return res.json({ data, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
  } catch (error) { return next(error); }
});

app.get("/api/v1/interviews", requireAuth, requireRole("ADMIN", "RECRUITER"), async (req, res, next) => {
  try {
    const interviews = await prisma.interview.findMany({
      where: { status: "SCHEDULED", scheduledAt: { gte: new Date() } },
      include: { application: { include: { candidate: { select: { fullName: true, email: true } }, job: { select: { title: true } } } } },
      orderBy: { scheduledAt: "asc" }, take: 50
    });
    return res.json({ data: interviews });
  } catch (error) { return next(error); }
});

app.post("/api/v1/interviews", requireAuth, requireRole("ADMIN", "RECRUITER"), async (req, res, next) => {
  const parsed = interviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid interview details", details: parsed.error.flatten() });
  if (parsed.data.scheduledAt <= new Date()) return res.status(400).json({ error: "Interview must be scheduled in the future" });
  try {
    const interview = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const applicationExists = await tx.application.findUnique({ where: { id: parsed.data.applicationId }, select: { id: true } });
      if (!applicationExists) return null;
      const created = await tx.interview.create({
        data: parsed.data,
        include: { application: { include: { candidate: { select: { email: true } }, job: { select: { title: true } } } } }
      });
      await tx.emailNotification.create({ data: {
        eventType: "INTERVIEW_SCHEDULED", recipient: created.application.candidate.email,
        subject: `Interview scheduled: ${created.application.job.title}`,
        text: `An interview for ${created.application.job.title} has been scheduled for ${created.scheduledAt.toISOString()}. Interviewer: ${created.interviewer}. Duration: ${created.durationMins} minutes.${created.meetingUrl ? ` Meeting link: ${created.meetingUrl}` : ""} Sign in to your TalentFlow candidate portal for details.`
      } });
      await tx.auditLog.create({ data: {
        userId: (req as AuthenticatedRequest).auth!.userId, action: "INTERVIEW_SCHEDULED",
        entityType: "INTERVIEW", entityId: created.id, metadata: { applicationId: created.applicationId }
      } });
      return created;
    });
    if (!interview) return res.status(404).json({ error: "Application not found" });
    return res.status(201).json({ data: interview });
  } catch (error) { return next(error); }
});


app.post("/api/v1/screening/match", requireAuth, requireRole("ADMIN", "RECRUITER"), async (req, res, next) => {
  const input = z.object({ jobId: z.string().uuid(), candidateId: z.string().uuid() }).safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: "A valid jobId and candidateId are required" });
  try {
    const [job, candidate] = await Promise.all([
      prisma.job.findUnique({ where: { id: input.data.jobId } }),
      prisma.candidate.findUnique({
        where: { id: input.data.candidateId },
        include: { resumes: {
          where: { status: "AVAILABLE", extractionStatus: "COMPLETED" },
          select: { extractedData: true }
        } }
      })
    ]);
    if (!job || !candidate) return res.status(404).json({ error: "Job or candidate not found" });
    const extractedSkills = candidate.resumes.flatMap((resume) => {
      const parsed = z.object({ skills: z.array(z.string().trim().min(1).max(80)).max(50) }).safeParse(resume.extractedData);
      return parsed.success ? parsed.data.skills : [];
    });
    const evidenceSkills = [...new Set([...candidate.skills, ...extractedSkills])];
    const assessment = calculateSkillMatch(job.requirements, evidenceSkills);
    const narrative = await createScreeningNarrative({
      jobTitle: job.title, requirements: job.requirements, candidateSkills: evidenceSkills, assessment
    });
    const application = await prisma.application.upsert({
      where: { jobId_candidateId: { jobId: job.id, candidateId: candidate.id } },
      create: { jobId: job.id, candidateId: candidate.id, status: "SCREENING", matchScore: assessment.score },
      update: { matchScore: assessment.score }
    });
    return res.json({ data: {
      applicationId: application.id, candidate: { id: candidate.id, name: candidate.fullName },
      job: { id: job.id, title: job.title }, assessment, narrative,
      disclaimer: "AI narrative is limited to candidate-declared skills and source-validated extracted resume skills. The deterministic score is unchanged; a recruiter must review all context and make every hiring decision."
    } });
  } catch (error) { return next(error); }
});

app.get("/api/v1/analytics/overview", requireAuth, requireRole("ADMIN", "RECRUITER"), async (_req, res, next) => {
  try {
    const [openJobs, candidates, applications, scheduledInterviews, hires] = await Promise.all([
      prisma.job.count({ where: { status: "OPEN" } }),
      prisma.candidate.count(),
      prisma.application.count(),
      prisma.interview.count({ where: { status: "SCHEDULED", scheduledAt: { gte: new Date() } } }),
      prisma.application.count({ where: { status: "HIRED" } })
    ]);
    return res.json({ data: { openJobs, candidates, applications, scheduledInterviews, hires } });
  } catch (error) { return next(error); }
});

app.use((_req, res) => res.status(404).json({ error: "Route not found" }));
const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof Error && error.message === "Origin is not allowed by CORS") {
    res.status(403).json({ error: "Origin not allowed" }); return;
  }
  console.error("API request failed", error);
  res.status(500).json({ error: "Internal server error" });
};
app.use(errorHandler);

const server = app.listen(port, () => console.log(`TalentFlow API listening on http://localhost:${port}`));
const shutdown = async () => {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
