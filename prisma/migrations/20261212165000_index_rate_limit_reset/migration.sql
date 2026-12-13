-- Existing counters were written using the database session's local timestamp.
ALTER TABLE "RateLimit"
  ALTER COLUMN "resetAt" TYPE TIMESTAMPTZ(3)
  USING "resetAt" AT TIME ZONE current_setting('TimeZone');

CREATE INDEX "RateLimit_resetAt_idx" ON "RateLimit"("resetAt");
