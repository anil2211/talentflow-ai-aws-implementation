CREATE TYPE "ExtractionStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');
ALTER TABLE "resumes"
  ADD COLUMN "extraction_status" "ExtractionStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "extracted_data" JSONB,
  ADD COLUMN "extracted_at" TIMESTAMP(3),
  ADD COLUMN "extraction_error" TEXT;
CREATE INDEX "resumes_extraction_status_created_at_idx" ON "resumes"("extraction_status", "created_at");
