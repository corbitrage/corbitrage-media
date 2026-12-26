-- For a database created from the earlier 0001 (before name/picture existed). Skip if 0001 already has these columns.
ALTER TABLE auth_users ADD COLUMN name TEXT;
ALTER TABLE auth_users ADD COLUMN picture_url TEXT;
