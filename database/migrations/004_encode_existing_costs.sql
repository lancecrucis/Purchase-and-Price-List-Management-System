WITH canonical_codes AS (
  SELECT numerical_value, min(id) AS keep_id
  FROM unit_cost_codes
  GROUP BY numerical_value
)
UPDATE products p
SET unit_cost_code_id = c.keep_id
FROM unit_cost_codes current_code
JOIN canonical_codes c ON c.numerical_value = current_code.numerical_value
WHERE p.unit_cost_code_id = current_code.id;

WITH canonical_codes AS (
  SELECT min(id) AS keep_id
  FROM unit_cost_codes
  GROUP BY numerical_value
)
DELETE FROM unit_cost_codes cc
WHERE cc.id NOT IN (SELECT keep_id FROM canonical_codes);

UPDATE unit_cost_codes
SET code = translate(regexp_replace(numerical_value::text, '\.00$', ''), '0123456789.', 'ELTBHPXYKR-');

UPDATE purchase_items
SET unit_cost_code_snapshot = translate(regexp_replace(numerical_unit_cost_snapshot::text, '\.00$', ''), '0123456789.', 'ELTBHPXYKR-');
