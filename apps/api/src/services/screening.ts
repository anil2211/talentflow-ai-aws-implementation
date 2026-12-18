import { z } from "zod";
import type { SkillMatch } from "./matching.js";

const narrativeSchema = z.object({
  strengths: z.array(z.string().trim().min(1).max(80)).max(10),
  gaps: z.array(z.string().trim().min(1).max(80)).max(10)
}).strict();

export type ScreeningNarrative = {
  provider: "ollama" | "deterministic";
  summary: string;
  strengths: string[];
  gaps: string[];
  fallbackReason?: string;
};

type ScreeningInput = { jobTitle: string; requirements: string[]; candidateSkills: string[]; assessment: SkillMatch };
type ScreeningConfig = { provider?: string; baseUrl?: string; model?: string; timeoutMs?: number };

function deterministicNarrative(input: ScreeningInput, fallbackReason?: string): ScreeningNarrative {
  const strengths = input.assessment.matchedSkills;
  const gaps = input.assessment.missingSkills;
  const summary = strengths.length
    ? `Declared skills match ${strengths.length} of ${input.assessment.matchedSkills.length + gaps.length} listed requirements for ${input.jobTitle}.`
    : `No exact overlap was found between the declared skills and listed requirements for ${input.jobTitle}.`;
  return { provider: "deterministic", summary, strengths, gaps, ...(fallbackReason ? { fallbackReason } : {}) };
}

/**
 * Ollama may only summarize the deterministic evidence supplied to it.
 * It cannot alter the score, invent skills, or make a hiring decision.
 */
export async function createScreeningNarrative(input: ScreeningInput, config: ScreeningConfig = {}): Promise<ScreeningNarrative> {
  const provider = config.provider ?? process.env.AI_PROVIDER ?? "local";
  if (provider !== "ollama") return deterministicNarrative(input);

  const baseUrl = (config.baseUrl ?? process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434").replace(/\/$/, "");
  const model = config.model ?? process.env.OLLAMA_MODEL ?? "qwen3:1.7b";
  try {
    const response = await fetch(`${baseUrl}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(config.timeoutMs ?? 20_000),
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        options: { temperature: 0 },
        prompt: [
          "Summarize this candidate-to-job skills comparison for a recruiter.",
          "Return JSON with exactly: strengths (array), gaps (array).",
          "Only use exact skill names from the supplied matchedSkills and missingSkills lists.",
          "Do not infer experience, qualifications, seniority, protected traits, or facts not provided.",
          "Do not score, rank, recommend hiring, or reject the candidate.",
          JSON.stringify({ jobTitle: input.jobTitle, matchedSkills: input.assessment.matchedSkills, missingSkills: input.assessment.missingSkills })
        ].join("\n")
      })
    });
    if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}`);
    const payload = await response.json() as { response?: unknown };
    if (typeof payload.response !== "string") throw new Error("Ollama response did not contain structured text.");
    const parsed = narrativeSchema.safeParse(JSON.parse(payload.response));
    if (!parsed.success) throw new Error("Ollama output did not match the screening response schema.");
    const matched = new Set(input.assessment.matchedSkills);
    const missing = new Set(input.assessment.missingSkills);
    if (parsed.data.strengths.some((skill) => !matched.has(skill)) || parsed.data.gaps.some((skill) => !missing.has(skill))) {
      throw new Error("Ollama output referenced skills outside the supplied evidence.");
    }
    const summary = parsed.data.strengths.length
      ? `Evidence-backed matches: ${parsed.data.strengths.join(", ")}. Missing listed requirements: ${parsed.data.gaps.join(", ") || "none"}.`
      : `No evidence-backed strengths were selected. Missing listed requirements: ${parsed.data.gaps.join(", ") || "none"}.`;
    return { provider: "ollama", summary, ...parsed.data };
  } catch (error) {
    return deterministicNarrative(input, error instanceof Error ? error.message.slice(0, 180) : "AI provider unavailable");
  }
}
