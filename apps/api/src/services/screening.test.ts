import assert from "node:assert/strict";
import testCase from "node:test";
import { calculateSkillMatch } from "./matching.js";
import { createScreeningNarrative } from "./screening.js";

const input = {
  jobTitle: "Platform Engineer",
  requirements: ["AWS", "Terraform"],
  candidateSkills: ["AWS"],
  assessment: calculateSkillMatch(["AWS", "Terraform"], ["AWS"])
};

testCase("uses deterministic evidence when AI is disabled", async () => {
  const result = await createScreeningNarrative(input, { provider: "local" });
  assert.equal(result.provider, "deterministic");
  assert.deepEqual(result.strengths, ["aws"]);
  assert.deepEqual(result.gaps, ["terraform"]);
});

testCase("accepts Ollama narrative only when it stays within supplied evidence", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    response: JSON.stringify({ summary: "AWS is listed; Terraform is not listed.", strengths: ["aws"], gaps: ["terraform"] })
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const result = await createScreeningNarrative(input, { provider: "ollama", baseUrl: "http://ollama.test", model: "test-model" });
    assert.equal(result.provider, "ollama");
    assert.deepEqual(result.strengths, ["aws"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

testCase("falls back when Ollama invents candidate evidence", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    response: JSON.stringify({ summary: "Candidate has Kubernetes.", strengths: ["kubernetes"], gaps: [] })
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const result = await createScreeningNarrative(input, { provider: "ollama", baseUrl: "http://ollama.test", model: "test-model" });
    assert.equal(result.provider, "deterministic");
    assert.match(result.fallbackReason ?? "", /outside the supplied evidence/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
