-- Reading and accessibility preferences (JSON), synced across a user's devices.
ALTER TABLE users ADD COLUMN preferences TEXT;
