import assert from "node:assert/strict";
import testCase from "node:test";
import { extractResumeText, extractStructuredEvidence, validateResumeEvidence } from "./resume-extraction.js";

testCase("extracts only known skills and literal contact evidence", () => {
  const text = "Anil Choudhary | anil@example.com | +91 98765 43210. Skills: AWS, Terraform, Docker and Linux.";
  const evidence = extractStructuredEvidence(text, "pdfjs");
  assert.deepEqual(evidence.emails, ["anil@example.com"]);
  assert.ok(evidence.skills.includes("AWS"));
  assert.ok(evidence.skills.includes("Terraform"));
  assert.ok(evidence.skills.includes("Docker"));
  assert.ok(evidence.skills.includes("Linux"));
  assert.equal(validateResumeEvidence(text, evidence), true);
});

testCase("rejects modified or unsupported extracted evidence", () => {
  const text = "Skills: AWS and Linux.";
  const evidence = extractStructuredEvidence(text, "mammoth");
  assert.equal(validateResumeEvidence(text, { ...evidence, skills: ["Kubernetes"] }), false);
  assert.equal(validateResumeEvidence(text, { ...evidence, textLength: 0 }), false);
});

testCase("does not extract a skill from a longer unrelated token", () => {
  const text = "The applicant worked with AWSome products and cloud tools.";
  const evidence = extractStructuredEvidence(text, "mammoth");
  assert.equal(evidence.skills.includes("AWS"), false);
});

testCase("rejects empty, unsupported and malformed resume files", async () => {
  await assert.rejects(() => extractResumeText(Buffer.alloc(0), "application/pdf"), /empty/);
  await assert.rejects(() => extractResumeText(Buffer.from("text"), "text/plain"), /Only PDF and DOCX/);
  await assert.rejects(() => extractResumeText(Buffer.from("not a zip archive"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"));
});
