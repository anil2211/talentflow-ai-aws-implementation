export type SkillMatch = {
  score: number;
  matchedSkills: string[];
  missingSkills: string[];
  recommendation: "STRONG_MATCH" | "POTENTIAL_MATCH" | "LOW_MATCH";
};

const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9+#.]/g, "").trim();

/**
 * Transparent, deterministic baseline scoring. This is not an LLM decision
 * and must be used as recruiter assistance, never as an automatic rejection.
 */
export function calculateSkillMatch(requirements: string[], candidateSkills: string[]): SkillMatch {
  const candidateSet = new Set(candidateSkills.map(normalize).filter(Boolean));
  const normalizedRequirements = [...new Set(requirements.map(normalize).filter(Boolean))];
  const matchedSkills = normalizedRequirements.filter((skill) => candidateSet.has(skill));
  const missingSkills = normalizedRequirements.filter((skill) => !candidateSet.has(skill));
  const score = normalizedRequirements.length === 0
    ? 0
    : Math.round((matchedSkills.length / normalizedRequirements.length) * 100);
  return {
    score,
    matchedSkills,
    missingSkills,
    recommendation: score >= 75 ? "STRONG_MATCH" : score >= 45 ? "POTENTIAL_MATCH" : "LOW_MATCH"
  };
}
