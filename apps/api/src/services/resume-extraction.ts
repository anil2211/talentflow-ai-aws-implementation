import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import * as mammoth from "mammoth";

const SKILL_CATALOG = [
  "AWS", "Azure", "Google Cloud", "GCP", "Linux", "Windows Server", "Docker", "Kubernetes",
  "Terraform", "Ansible", "Jenkins", "GitHub Actions", "GitLab CI", "CI/CD", "Python",
  "JavaScript", "TypeScript", "Node.js", "React", "Java", "Bash", "PowerShell", "SQL",
  "PostgreSQL", "MySQL", "MongoDB", "Redis", "Prometheus", "Grafana", "ELK", "Nginx",
  "Apache", "Helm", "Argo CD", "Istio", "Git", "Networking", "REST API", "Linux Administration"
] as const;

export type SkillEvidence = { skill: string; evidence: string };
export type ResumeEvidence = {
  emails: string[];
  phones: string[];
  skills: string[];
  skillEvidence: SkillEvidence[];
  textLength: number;
  parser: "pdfjs" | "mammoth";
};

export async function extractResumeText(buffer: Buffer, mimeType: string): Promise<{ text: string; parser: "pdfjs" | "mammoth" }> {
  if (buffer.length === 0) throw new Error("Resume file is empty.");
  if (mimeType === "application/pdf") {
    const document = await getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, disableFontFace: true }).promise;
    try {
      const pageCount = Math.min(document.numPages, 20);
      const pages: string[] = [];
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        pages.push(content.items.map((item) => "str" in item ? item.str : "").join(" "));
      }
      const text = pages.join("\n").replace(/\s+/g, " ").trim().slice(0, 100_000);
      if (!text) throw new Error("No selectable text was found in this PDF. Scanned-image OCR is not enabled.");
      return { text, parser: "pdfjs" };
    } finally {
      await document.destroy();
    }
  }
  if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    const result = await mammoth.extractRawText({ buffer });
    const text = result.value.replace(/\s+/g, " ").trim().slice(0, 100_000);
    if (!text) throw new Error("No readable text was found in this DOCX file.");
    return { text, parser: "mammoth" };
  }
  throw new Error("Only PDF and DOCX resume extraction is supported.");
}

export function extractStructuredEvidence(text: string, parser: "pdfjs" | "mammoth"): ResumeEvidence {
  const emails = [...new Set(text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [])].slice(0, 10);
  const phones = [...new Set((text.match(/(?:\+?\d[\d\s().-]{7,}\d)/g) ?? [])
    .map((phone) => phone.trim()).filter((phone) => phone.replace(/\D/g, "").length >= 10 && phone.replace(/\D/g, "").length <= 15))].slice(0, 10);
  const skillEvidence: SkillEvidence[] = [];
  for (const skill of SKILL_CATALOG) {
    const escaped = skill.replace(/[|\\{}()[\]^$+*?.]/g, "\\$&");
    const pattern = "(^|[^a-z0-9+#])(" + escaped + ")(?=$|[^a-z0-9+#])";
    const match = new RegExp(pattern, "i").exec(text);
    const matchedSkill = match?.[2];
    if (matchedSkill) skillEvidence.push({ skill, evidence: matchedSkill });
  }
  return {
    emails, phones, skills: skillEvidence.map((item) => item.skill),
    skillEvidence, textLength: text.length, parser
  };
}

/** Verifies every extracted item is literally supported by the parsed source text. */
export function validateResumeEvidence(text: string, evidence: ResumeEvidence): boolean {
  const normalized = text.toLocaleLowerCase();
  return evidence.textLength === text.length
    && evidence.skills.length === evidence.skillEvidence.length
    && evidence.skills.every((skill, index) => skill === evidence.skillEvidence[index]?.skill)
    && evidence.emails.every((email) => normalized.includes(email.toLocaleLowerCase()))
    && evidence.phones.every((phone) => normalized.includes(phone.toLocaleLowerCase()))
    && evidence.skillEvidence.every((item) => normalized.includes(item.evidence.toLocaleLowerCase())
      && SKILL_CATALOG.includes(item.skill as typeof SKILL_CATALOG[number])
      && item.evidence.toLocaleLowerCase() === item.skill.toLocaleLowerCase());
}
