CREATE TABLE work_items (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  department TEXT NOT NULL CHECK (department IN ('sales', 'engineering')),
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  source_id TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (owner, id),
  UNIQUE (owner, source_id),
  FOREIGN KEY (owner, source_id) REFERENCES work_items(owner, id)
);
CREATE INDEX work_items_latest ON work_items(owner, created_at DESC, id);
CREATE TABLE runs (
  id INTEGER PRIMARY KEY,
  owner TEXT NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX runs_latest ON runs(owner, id DESC);
