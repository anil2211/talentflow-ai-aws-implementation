import assert from "node:assert/strict";
import testCase from "node:test";
import { extractStructuredEvidence, validateResumeEvidence } from "./resume-extraction.js";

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
  const text = "The applicant worked with AWSome products but did not list AWS.";
  const evidence = extractStructuredEvidence(text, "mammoth");
  assert.equal(evidence.skills.includes("AWS"), false);
});
