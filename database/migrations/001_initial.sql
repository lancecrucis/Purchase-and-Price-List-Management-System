CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE SEQUENCE IF NOT EXISTS purchase_reference_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  code_name TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'staff')),
  can_view_costs BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX categories_name_lower_unique ON categories (lower(name));

CREATE TABLE unit_cost_codes (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  numerical_value NUMERIC(12, 2) NOT NULL CHECK (numerical_value >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_name TEXT NOT NULL,
  category_id BIGINT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  unit TEXT NOT NULL,
  unit_cost_code_id BIGINT NOT NULL REFERENCES unit_cost_codes(id) ON DELETE RESTRICT,
  selling_price NUMERIC(12, 2) NOT NULL CHECK (selling_price >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX products_active_name_category_unique
  ON products (category_id, lower(product_name))
  WHERE is_active = true;
CREATE INDEX products_category_id_idx ON products(category_id);
CREATE INDEX products_unit_cost_code_id_idx ON products(unit_cost_code_id);
CREATE INDEX products_name_trgm_idx ON products USING GIN (product_name gin_trgm_ops);

CREATE TABLE purchases (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference_number TEXT NOT NULL UNIQUE,
  staff_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX purchases_staff_created_at_idx ON purchases(staff_id, created_at DESC);
CREATE INDEX purchases_created_at_idx ON purchases(created_at DESC);

CREATE TABLE purchase_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  purchase_id BIGINT NOT NULL REFERENCES purchases(id) ON DELETE RESTRICT,
  product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name_snapshot TEXT NOT NULL,
  unit_snapshot TEXT NOT NULL,
  unit_cost_code_snapshot TEXT NOT NULL,
  numerical_unit_cost_snapshot NUMERIC(12, 2) NOT NULL CHECK (numerical_unit_cost_snapshot >= 0),
  selling_price_snapshot NUMERIC(12, 2) NOT NULL CHECK (selling_price_snapshot >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0)
);

CREATE INDEX purchase_items_purchase_id_idx ON purchase_items(purchase_id);
CREATE INDEX purchase_items_product_id_idx ON purchase_items(product_id);
