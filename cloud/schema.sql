-- PROFIN cloud: users, companies with roles, projects with every saved version, assets, sign-in.
-- Runs on SQLite (development, node:sqlite) and PostgreSQL (production); only portable types are used.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

-- role: owner (manages members) · designer (edits projects) · viewer (reads)
CREATE TABLE IF NOT EXISTS members (
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('owner', 'designer', 'viewer')),
  PRIMARY KEY (company_id, user_id)
);

-- magic links: only the SHA-256 of the token is kept
CREATE TABLE IF NOT EXISTS login_tokens (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at BIGINT NOT NULL,
  updated_by TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);

-- every save is kept: version n of a project is its JSON at that save
CREATE TABLE IF NOT EXISTS project_versions (
  project_id TEXT NOT NULL REFERENCES projects(id),
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  created_at BIGINT NOT NULL,
  created_by TEXT NOT NULL,
  PRIMARY KEY (project_id, version)
);

-- large data (imported meshes, plan drawings, swatch photos): metadata here, bytes in the file store
CREATE TABLE IF NOT EXISTS assets (
  company_id TEXT NOT NULL REFERENCES companies(id),
  id TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (company_id, id)
);

-- phone scans: the desktop opens a slot, the phone uploads one photo into it with the slot's secret key (15 minutes)
CREATE TABLE IF NOT EXISTS scans (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  key_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  mime TEXT,
  bytes INTEGER
);

-- public, read-only links (3D model, panorama, hotspots) a designer shares with a client; revocable
CREATE TABLE IF NOT EXISTS shares (
  token TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  project_id TEXT,
  name TEXT NOT NULL,
  meta TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);

-- client portals: a public page per project (renders, plan, quote, option sets) where the client chooses, approves
-- with a signature and pays the deposit
CREATE TABLE IF NOT EXISTS portals (
  token TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  project_id TEXT,
  meta TEXT NOT NULL,
  choices TEXT NOT NULL DEFAULT '{}',
  approval TEXT,
  payment TEXT,
  created_by TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);

-- the project timeline: what happened, when, by whom (designer or client)
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  project_id TEXT,
  portal TEXT,
  at BIGINT NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  by_whom TEXT NOT NULL
);

-- production orders (roadmap item 16): the parts of a project sent to the shop floor, each with its route through
-- the stations (cut, edge, drill, assembly); data = { units: [...], parts: [{ barcode, unit, code, name, role, route, ... }] }
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  project_id TEXT,
  name TEXT NOT NULL,
  data TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  closed INTEGER NOT NULL DEFAULT 0
);

-- a part done at a station (one row per part and station)
CREATE TABLE IF NOT EXISTS order_marks (
  order_id TEXT NOT NULL,
  barcode TEXT NOT NULL,
  station TEXT NOT NULL,
  at BIGINT NOT NULL,
  by_whom TEXT NOT NULL,
  PRIMARY KEY (order_id, barcode, station)
);

-- shop-floor stations: a tablet opens profin-studio/station.html with the station's token (no account); revocable
CREATE TABLE IF NOT EXISTS stations (
  token TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  station TEXT NOT NULL,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);

-- comments pinned to an instance (or a wall / opening) of a project, in threads (roadmap item 20)
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  target TEXT NOT NULL,
  parent TEXT,
  text TEXT NOT NULL,
  by_whom TEXT NOT NULL,
  at BIGINT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0
);

-- cloud render farm (roadmap item 11): a job is a project (stored as a file), render settings and the scenes to render;
-- GPU workers claim jobs, report progress and upload the images
CREATE TABLE IF NOT EXISTS render_jobs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  project_id TEXT,
  name TEXT NOT NULL,
  settings TEXT NOT NULL,
  scenes TEXT NOT NULL,
  status TEXT NOT NULL,
  progress REAL NOT NULL DEFAULT 0,
  note TEXT,
  files TEXT NOT NULL DEFAULT '[]',
  price REAL NOT NULL DEFAULT 0,
  worker TEXT,
  error TEXT,
  cancel INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  started_at BIGINT,
  beat_at BIGINT,
  finished_at BIGINT
);

-- templates and marketplace (roadmap item 22): items a company publishes (a unit, a style, a whole kitchen) with a
-- licence and a price; every version kept (data in the file store); installs, purchases and reviews
CREATE TABLE IF NOT EXISTS market_items (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  publisher TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  licence TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'eur',
  version INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  thumb TEXT,
  installs INTEGER NOT NULL DEFAULT 0,
  rating_sum INTEGER NOT NULL DEFAULT 0,
  rating_n INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  withdrawn INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS market_owned (
  item_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  paid TEXT,
  at BIGINT NOT NULL,
  PRIMARY KEY (item_id, company_id)
);
CREATE TABLE IF NOT EXISTS market_reviews (
  item_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  stars INTEGER NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  at BIGINT NOT NULL,
  PRIMARY KEY (item_id, user_id)
);

-- opt-in usage telemetry (roadmap item 28): anonymous install id (hashed), event kind and name, a number; no project data
CREATE TABLE IF NOT EXISTS telemetry (
  day TEXT NOT NULL,
  install TEXT NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  value REAL,
  at BIGINT NOT NULL
);

-- dealer certification (roadmap item 29): graded on the server against cloud/quiz.json; the code verifies it publicly
CREATE TABLE IF NOT EXISTS certificates (
  code TEXT PRIMARY KEY,
  quiz TEXT NOT NULL,
  name TEXT NOT NULL,
  user_id TEXT NOT NULL,
  company TEXT NOT NULL,
  score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  at BIGINT NOT NULL
);

-- audit log for quotes, approvals and payments (roadmap item 30): append-only, each entry hashed with the one before
-- it per company, so a changed or removed entry breaks the chain
CREATE TABLE IF NOT EXISTS audit (
  company_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  at BIGINT NOT NULL,
  project_id TEXT,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  by_whom TEXT NOT NULL,
  prev TEXT NOT NULL,
  hash TEXT NOT NULL,
  PRIMARY KEY (company_id, n)
);
