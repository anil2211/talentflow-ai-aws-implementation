import "dotenv/config";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { z } from "zod";

const app = express();
const port = Number(process.env.PORT ?? 3000);
const allowedOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";

app.use(helmet());
app.use(cors({ origin: allowedOrigin }));
app.use(express.json({ limit: "1mb" }));

const jobs = [
  { id: "job-001", title: "AWS Cloud Engineer", department: "Engineering", location: "Indore / Remote", status: "OPEN", applicants: 0 },
  { id: "job-002", title: "Frontend Developer", department: "Product", location: "Remote", status: "OPEN", applicants: 0 }
];

app.get("/health", (_req, res) => res.json({ status: "ok", service: "talentflow-api", timestamp: new Date().toISOString() }));

app.get("/api/v1/jobs", (_req, res) => res.json({ data: jobs }));

const applicationSchema = z.object({
  jobId: z.string().min(1),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().email(),
  skills: z.array(z.string().trim().min(1).max(60)).max(50).default([])
});

app.post("/api/v1/applications", (req, res) => {
  const parsed = applicationSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid application", details: parsed.error.flatten() });
  if (!jobs.some((job) => job.id === parsed.data.jobId)) return res.status(404).json({ error: "Job not found" });
  // Initial demo endpoint: persistence is added with the database phase.
  return res.status(201).json({ data: { id: crypto.randomUUID(), ...parsed.data, status: "RECEIVED" } });
});

app.use((_req, res) => res.status(404).json({ error: "Not found" }));

app.listen(port, () => console.log(`TalentFlow API listening on http://localhost:${port}`));
