import assert from "node:assert/strict";
import test from "node:test";
import { parseClamAVResponse, validateResumeFileSignature } from "./resume-security.js";

test("accepts a clean ClamAV response", () => {
  assert.deepEqual(parseClamAVResponse("stream: OK\0"), { clean: true });
});

test("returns the malware signature from a FOUND response", () => {
  const result = parseClamAVResponse("stream: Eicar-Test-Signature FOUND\0");
  assert.equal(result.clean, false);
  if (!result.clean) assert.match(result.signature, /Eicar-Test-Signature/);
});

test("rejects malformed or incomplete ClamAV responses", () => {
  assert.throws(() => parseClamAVResponse("daemon unavailable"), /Unexpected ClamAV response/);
});

test("accepts a PDF with a PDF file signature", () => {
  validateResumeFileSignature(Buffer.from("%PDF-1.7 test"), "application/pdf");
});

test("accepts a DOCX ZIP container signature", () => {
  validateResumeFileSignature(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
});

test("rejects empty and mismatched resume content", () => {
  assert.throws(() => validateResumeFileSignature(Buffer.alloc(0), "application/pdf"), /empty/);
  assert.throws(() => validateResumeFileSignature(Buffer.from("not a PDF"), "application/pdf"), /does not match/);
  assert.throws(() => validateResumeFileSignature(Buffer.from("%PDF-1.7"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"), /does not match/);
});
