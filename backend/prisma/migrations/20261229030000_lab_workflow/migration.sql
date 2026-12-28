-- Why the doctor sent a result back to the laboratory.
ALTER TABLE "lab_orders" ADD COLUMN "return_reason" TEXT;

-- The same test is ordered once per visit, however often the button is clicked.
CREATE UNIQUE INDEX "lab_orders_one_test_per_visit_key"
  ON "lab_orders" ("appointment_id", lower("test_name"));

-- A released report is final. Patients may already have acted on it.
CREATE FUNCTION "reject_released_report_change"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'released lab reports cannot be changed';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "lab_orders_released_is_final"
  BEFORE UPDATE OR DELETE ON "lab_orders"
  FOR EACH ROW WHEN (OLD."status" = 'RELEASED')
  EXECUTE FUNCTION "reject_released_report_change"();
