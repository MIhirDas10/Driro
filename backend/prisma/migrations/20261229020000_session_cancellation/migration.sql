-- displaced_at: the clinic cancelled the session, so this patient is owed a new time.
-- settled_at: they have a new time, or reception reached them and closed the matter.
ALTER TABLE "appointments"
  ADD COLUMN "displaced_at" TIMESTAMPTZ(3),
  ADD COLUMN "settled_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "appointments_displaced_is_cancelled" CHECK (
    "displaced_at" IS NULL OR "status" = 'CANCELLED'
  ),
  ADD CONSTRAINT "appointments_settled_was_displaced" CHECK (
    "settled_at" IS NULL OR "displaced_at" IS NOT NULL
  );

-- Reception's list of people still waiting for a new time.
CREATE INDEX "appointments_needs_new_time_idx"
  ON "appointments" ("session_id") WHERE "displaced_at" IS NOT NULL AND "settled_at" IS NULL;
