import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const baseUrl = (process.env.API_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const adminEmail = process.env.ADMIN_EMAIL ?? "admin@talentflow.local";
const adminPassword = process.env.ADMIN_PASSWORD;

assert.ok(adminPassword && adminPassword.length >= 12, "ADMIN_PASSWORD must be supplied by the Compose environment");

async function request(method, path, { body, token, expectedStatus = 200 } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const payload = await response.json().catch(() => ({}));
  assert.equal(response.status, expectedStatus, `${method} ${path}: expected ${expectedStatus}, received ${response.status}; ${JSON.stringify(payload)}`);
  return payload;
}

await request("GET", "/health");
const adminLogin = await request("POST", "/api/v1/auth/login", {
  body: { email: adminEmail, password: adminPassword }
});
const adminToken = adminLogin.data?.token;
assert.ok(adminToken, "Admin login should return a JWT");

const suffix = randomUUID().slice(0, 8);
const candidateEmail = `ci-candidate-${suffix}@talentflow.test`;
const registration = await request("POST", "/api/v1/auth/register", {
  expectedStatus: 201,
  body: {
    name: `CI Candidate ${suffix}`,
    email: candidateEmail,
    password: "Candidate-Password-2026!"
  }
});
const candidateToken = registration.data?.token;
assert.ok(candidateToken, "Candidate registration should return a JWT");

const candidateProfile = await request("GET", "/api/v1/candidates/me", { token: candidateToken });
assert.equal(candidateProfile.data?.email, candidateEmail);

const job = await request("POST", "/api/v1/jobs", {
  token: adminToken,
  expectedStatus: 201,
  body: {
    title: `CI Platform Engineer ${suffix}`,
    department: "Engineering",
    location: "Indore / Remote",
    employment: "FULL_TIME",
    description: "Build and operate secure cloud infrastructure and platform services.",
    requirements: ["AWS", "Terraform", "Docker"],
    status: "OPEN"
  }
});
const jobId = job.data?.id;
assert.ok(jobId, "Admin job creation should return a job ID");

await request("POST", "/api/v1/jobs", {
  token: candidateToken,
  expectedStatus: 403,
  body: {
    title: "Unauthorized role test",
    department: "Engineering",
    location: "Remote",
    description: "This request must be rejected for a candidate role.",
    status: "OPEN"
  }
});

const application = await request("POST", "/api/v1/applications", {
  token: candidateToken,
  expectedStatus: 201,
  body: { jobId, coverLetter: "I am interested in the platform engineering role." }
});
assert.ok(application.data?.id, "Candidate application should be persisted");

const ownApplications = await request("GET", "/api/v1/candidates/me/applications", { token: candidateToken });
assert.ok(ownApplications.data?.some((item) => item.jobId === jobId), "Candidate should see their own application");

await request("GET", "/api/v1/applications", { token: candidateToken, expectedStatus: 403 });
await request("GET", "/api/v1/candidates", { token: candidateToken, expectedStatus: 403 });

const recruiterPipeline = await request("GET", "/api/v1/applications", { token: adminToken });
assert.ok(recruiterPipeline.data?.some((item) => item.id === application.data.id), "Admin should see the submitted application");

console.log("API smoke workflow passed: admin login/job creation, candidate registration/profile/application, and role-based access denial.");
