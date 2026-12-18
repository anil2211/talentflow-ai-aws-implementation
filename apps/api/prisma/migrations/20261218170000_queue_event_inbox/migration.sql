CREATE TABLE "processed_queue_events" (
  "event_id" UUID NOT NULL,
  "event_type" TEXT NOT NULL,
  "aggregate_id" UUID NOT NULL,
  "processed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "processed_queue_events_pkey" PRIMARY KEY ("event_id")
);

CREATE INDEX "processed_queue_events_aggregate_id_processed_at_idx"
  ON "processed_queue_events"("aggregate_id", "processed_at");
