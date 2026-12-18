import { expect, test, type Page } from "@playwright/test";

const candidate = {
  id: "b7b7e2c0-1f1a-4b2d-9d31-1c3a6a8f0001",
  name: "Demo Candidate",
  email: "candidate@example.test",
  role: "CANDIDATE" as const
};
const recruiter = {
  id: "b7b7e2c0-1f1a-4b2d-9d31-1c3a6a8f0002",
  name: "Demo Recruiter",
  email: "recruiter@example.test",
  role: "RECRUITER" as const
};
const job = {
  id: "d2b9c9f0-1f1a-4b2d-9d31-1c3a6a8f0001",
  title: "AWS Cloud Engineer",
  department: "Engineering",
  location: "Indore / Remote",
  status: "OPEN",
  applicants: 0,
  employment: "FULL_TIME",
  createdAt: new Date().toISOString()
};

async function mockCandidateApi(page: Page) {
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    const path = url.pathname;
    console.log("[mock-api]", method, path);
    if (path.endsWith("/auth/register") && method === "POST") {
      return route.fulfill({ status: 201, json: { data: { user: candidate, token: "candidate-test-token" } } });
    }
    if (path.endsWith("/auth/login") && method === "POST") {
      return route.fulfill({ json: { data: { user: candidate, token: "candidate-test-token" } } });
    }
    if (path.endsWith("/candidates/me") && method === "GET") {
      return route.fulfill({ json: { data: { id: candidate.id, fullName: candidate.name, email: candidate.email, phone: "", location: "Indore", skills: ["AWS", "Linux"] } } });
    }
    if (path.endsWith("/candidates/me/applications")) return route.fulfill({ json: { data: [] } });
    if (path.endsWith("/candidates/me/interviews")) return route.fulfill({ json: { data: [] } });
    if (path.endsWith("/resumes")) return route.fulfill({ json: { data: [] } });
    if (path.endsWith("/jobs")) return route.fulfill({ json: { data: [job] } });
    if (path.endsWith("/applications") && method === "POST") return route.fulfill({ status: 201, json: { data: { id: "application-1" } } });
    return route.fulfill({ json: { data: {} } });
  });
  await page.route("**/api/v1/jobs*", (route) => { console.log("[jobs-route]", route.request().url()); return route.fulfill({ json: { data: [job] } }); });
}

async function mockRecruiterApi(page: Page) {
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (path.endsWith("/auth/login") && method === "POST") {
      return route.fulfill({ json: { data: { user: recruiter, token: "recruiter-test-token" } } });
    }
    if (path.endsWith("/analytics/overview")) return route.fulfill({ json: { data: { openJobs: 1, candidates: 1, applications: 2, scheduledInterviews: 1, hires: 0 } } });
    if (path.endsWith("/jobs")) return route.fulfill({ json: { data: [job] } });
    if (path.endsWith("/candidates")) return route.fulfill({ json: { data: [] } });
    if (path.endsWith("/applications")) return route.fulfill({ json: { data: [] } });
    if (path.endsWith("/interviews")) return route.fulfill({ json: { data: [] } });
    return route.fulfill({ json: { data: {} } });
  });
  await page.route("**/api/v1/jobs*", (route) => route.fulfill({ json: { data: [job] } }));
}

test("candidate can register and reach the candidate portal", async ({ page }) => {
  page.on("request", (request) => { if (request.url().includes("/api/v1/jobs")) console.log("[jobs-request]", request.url()); });\n  page.on("response", async (response) => {
    if (response.url().includes("/api/v1/jobs")) {
      console.log("[jobs-response]", response.status(), await response.text());
    }
  });
  page.on("console", (message) => console.log("[browser-console]", message.type(), message.text()));
  await mockCandidateApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: /new candidate/i }).click();
  await page.getByLabel("Full name").fill(candidate.name);
  await page.getByLabel("Email").fill(candidate.email);
  await page.getByLabel("Password").fill("Test-Password-2026!");
  await page.getByRole("button", { name: "Create candidate account" }).click();
  await expect(page.getByRole("heading", { name: /welcome, demo candidate/i })).toBeVisible();
  await expect(page.getByText(job.title)).toBeVisible();
});

test("candidate login failure is displayed without authenticating", async ({ page }) => {
  await page.route("**/api/v1/auth/login", (route) => route.fulfill({ status: 401, json: { error: "Email or password is incorrect" } }));
  await page.goto("/");
  await page.getByLabel("Email").fill(candidate.email);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("Email or password is incorrect");
  await expect(page.getByRole("heading", { name: "Sign in to your workspace" })).toBeVisible();
});

test("recruiter can sign in and navigate to job openings", async ({ page }) => {
  await mockRecruiterApi(page);
  await page.goto("/");
  await page.getByLabel("Email").fill(recruiter.email);
  await page.getByLabel("Password").fill("Recruiter-Test-Password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Good to see you, Demo" })).toBeVisible();
  await expect(page.getByText(job.title)).toBeVisible();
  await page.getByRole("button", { name: "Job openings" }).click();
  await expect(page.getByRole("heading", { name: "Job openings" })).toBeVisible();
});

for (const width of [320, 375, 768, 1024, 1440, 1920]) {
  test("candidate portal responsive layout at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    page.on("response", async (response) => {
      if (response.url().includes("/api/v1/jobs")) console.log("[responsive-jobs]", response.status(), await response.text());
    });
    await mockCandidateApi(page);
    await page.goto("/");
    await page.getByLabel("Email").fill(candidate.email);
    await page.getByLabel("Password").fill("Candidate-Test-Password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: /welcome, demo candidate/i })).toBeVisible();
    await expect(page.getByText(job.title)).toBeVisible();
    const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
  });
}

for (const width of [320, 375, 768, 1024, 1440, 1920]) {
  test("recruiter workspace responsive layout at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockRecruiterApi(page);
    await page.goto("/");
    await page.getByLabel("Email").fill(recruiter.email);
    await page.getByLabel("Password").fill("Recruiter-Test-Password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Good to see you, Demo" })).toBeVisible();
    const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
  });
}
