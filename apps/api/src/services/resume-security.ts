export type ClamAVResult = { clean: true } | { clean: false; signature: string };

export function parseClamAVResponse(response: string): ClamAVResult {
  const normalized = response.replace(/\0|\r|\n/g, "").trim();
  if (normalized.includes(" FOUND")) return { clean: false, signature: normalized };
  if (normalized.endsWith(" OK")) return { clean: true };
  throw new Error(`Unexpected ClamAV response: ${normalized.slice(0, 300)}`);
}

export function validateResumeFileSignature(buffer: Buffer, mimeType: string): void {
  if (buffer.length === 0) throw new Error("Uploaded resume is empty.");
  const isPdf = mimeType === "application/pdf" && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  const isDocx = mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    && buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  if (!isPdf && !isDocx) throw new Error("Resume content does not match the declared PDF or DOCX file type.");
}
