ALTER TABLE users
ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT false;

UPDATE users
SET must_change_password = true
WHERE role = 'admin' AND is_active = true;
