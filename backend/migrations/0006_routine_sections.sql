-- The routine's sections are the owner's own now (renamed, reordered, added, removed),
-- instead of the fixed times of day. Every supplement sits in the bank; one with a
-- section is in the routine. Seeded from the old fixed list so nothing moves.
CREATE TABLE routine_sections (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  sort       INTEGER NOT NULL DEFAULT 0,
  color      TEXT NOT NULL DEFAULT 'grey'
             CHECK (color IN ('amber','orange','red','green','teal','blue','violet','grey')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO routine_sections (name, sort, color) VALUES
  ('On waking', 1, 'amber'), ('With breakfast', 2, 'orange'), ('Midday', 3, 'green'), ('With dinner', 4, 'blue'),
  ('Bedtime', 5, 'violet'), ('Apart from meals', 6, 'teal'), ('Any time', 7, 'grey');
-- timing stays as a legacy column (SQLite can't drop its CHECK in place); section_id replaces it.
ALTER TABLE supplements ADD COLUMN section_id INTEGER REFERENCES routine_sections(id) ON DELETE SET NULL;
UPDATE supplements SET section_id = (SELECT id FROM routine_sections WHERE sort = CASE timing
  WHEN 'waking' THEN 1 WHEN 'breakfast' THEN 2 WHEN 'midday' THEN 3 WHEN 'dinner' THEN 4
  WHEN 'bedtime' THEN 5 WHEN 'apart' THEN 6 ELSE 7 END);
