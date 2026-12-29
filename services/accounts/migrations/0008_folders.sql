-- Folders for cloud files. A folder can be in another one; a file or folder without one is at the
-- top. No two folders in the same place have the same name.

CREATE TABLE folders (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	parent uuid REFERENCES folders (id) ON DELETE CASCADE,
	name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
	created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX folders_name ON folders (user_id, parent, lower(name)) NULLS NOT DISTINCT;
CREATE INDEX folders_parent ON folders (parent);

ALTER TABLE files ADD COLUMN folder uuid REFERENCES folders (id) ON DELETE SET NULL;
CREATE INDEX files_folder ON files (folder);
