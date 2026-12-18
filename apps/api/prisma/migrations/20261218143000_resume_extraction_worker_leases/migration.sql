ALTER TABLE "resumes"
  ADD COLUMN "extraction_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "extraction_started_at" TIMESTAMP(3);
