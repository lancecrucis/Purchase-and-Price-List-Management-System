ALTER TABLE purchases
  ADD COLUMN corrected_at TIMESTAMPTZ,
  ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;

CREATE TABLE purchase_corrections (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  purchase_id BIGINT NOT NULL REFERENCES purchases(id) ON DELETE RESTRICT,
  admin_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (reason IN ('wrong_product', 'wrong_quantity', 'item_added_or_removed', 'other')),
  other_reason TEXT,
  before_items JSONB NOT NULL,
  after_items JSONB NOT NULL,
  before_total NUMERIC(12, 2) NOT NULL,
  after_total NUMERIC(12, 2) NOT NULL,
  revision INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((reason = 'other' AND other_reason IS NOT NULL) OR (reason <> 'other' AND other_reason IS NULL))
);

CREATE INDEX purchase_corrections_purchase_id_idx
  ON purchase_corrections (purchase_id, created_at DESC);
