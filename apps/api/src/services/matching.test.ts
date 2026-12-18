import assert from "node:assert/strict";
import testCase from "node:test";
import { calculateSkillMatch } from "./matching.js";

testCase("scores exact skill overlap and reports missing requirements", () => {
  const result = calculateSkillMatch(["AWS", "Terraform", "Docker"], ["AWS", "Docker", "Linux"]);
  assert.equal(result.score, 67);
  assert.deepEqual(result.matchedSkills, ["aws", "docker"]);
  assert.deepEqual(result.missingSkills, ["terraform"]);
  assert.equal(result.recommendation, "POTENTIAL_MATCH");
});

testCase("normalizes case and duplicate requirements", () => {
  const result = calculateSkillMatch(["React", "react", "TypeScript"], ["REACT", "typescript"]);
  assert.equal(result.score, 100);
  assert.equal(result.recommendation, "STRONG_MATCH");
});

testCase("does not award a score when no requirements are defined", () => {
  const result = calculateSkillMatch([], ["AWS", "Linux"]);
  assert.equal(result.score, 0);
  assert.deepEqual(result.matchedSkills, []);
  assert.equal(result.recommendation, "LOW_MATCH");
});
