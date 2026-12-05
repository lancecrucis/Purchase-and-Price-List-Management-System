ALTER TABLE users ADD COLUMN full_name TEXT;
ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN phone_number TEXT;

UPDATE users SET full_name = code_name WHERE full_name IS NULL;

ALTER TABLE users ALTER COLUMN full_name SET NOT NULL;
