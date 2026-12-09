export const SCHEMA_STATEMENTS = [
	`CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  admin_token TEXT NOT NULL UNIQUE,
  invite_token TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT '$',
  min_price REAL,
  max_price REAL,
  deadline TEXT,
  invite_message TEXT,
  created_at TEXT NOT NULL
)`,
	`CREATE TABLE IF NOT EXISTS participants (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  name TEXT NOT NULL,
  assigned_to_id TEXT,
  email TEXT,
  wishlist TEXT,
  claim_token TEXT UNIQUE,
  claimed_at TEXT,
  updated_at TEXT,
  email_status TEXT NOT NULL DEFAULT 'none',
  email_error TEXT,
  email_sent_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(event_id, name)
)`,
	`CREATE TABLE IF NOT EXISTS exclusions (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  a_participant_id TEXT NOT NULL,
  b_participant_id TEXT NOT NULL,
  UNIQUE(event_id, a_participant_id, b_participant_id)
)`,
	"CREATE INDEX IF NOT EXISTS idx_participants_event ON participants(event_id)",
	"CREATE INDEX IF NOT EXISTS idx_participants_claim ON participants(claim_token)",
	"CREATE INDEX IF NOT EXISTS idx_exclusions_event ON exclusions(event_id)",
];
