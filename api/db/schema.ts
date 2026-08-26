import db from './database.js'

function columnExists(tableName: string, columnName: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>
  return rows.some(r => r.name === columnName)
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY,
      contract_name TEXT NOT NULL,
      contract_amount REAL NOT NULL,
      party_a TEXT NOT NULL,
      party_b TEXT NOT NULL,
      contract_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT '新建',
      assignee TEXT,
      current_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      returned_at TEXT,
      return_reason TEXT,
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS clauses (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      clause_index INTEGER NOT NULL,
      clause_title TEXT NOT NULL,
      clause_content TEXT NOT NULL,
      is_required INTEGER NOT NULL DEFAULT 0,
      risk_level TEXT NOT NULL DEFAULT '未审阅',
      review_opinion TEXT DEFAULT '',
      responsible_party TEXT DEFAULT '',
      clause_status TEXT NOT NULL DEFAULT '未审阅',
      reviewed_at TEXT,
      reviewer TEXT,
      FOREIGN KEY (ticket_id) REFERENCES tickets(id)
    );

    CREATE TABLE IF NOT EXISTS contract_versions (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      clauses_snapshot TEXT NOT NULL,
      submitted_at TEXT NOT NULL,
      submitted_by TEXT NOT NULL,
      change_summary TEXT DEFAULT '',
      FOREIGN KEY (ticket_id) REFERENCES tickets(id)
    );

    CREATE TABLE IF NOT EXISTS return_records (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      from_version INTEGER NOT NULL,
      reason TEXT NOT NULL,
      returned_at TEXT NOT NULL,
      returned_by TEXT NOT NULL,
      clauses_snapshot TEXT,
      FOREIGN KEY (ticket_id) REFERENCES tickets(id)
    );

    CREATE TABLE IF NOT EXISTS export_indices (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      format TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      exported_at TEXT NOT NULL,
      FOREIGN KEY (ticket_id) REFERENCES tickets(id)
    );

    CREATE TABLE IF NOT EXISTS ticket_events (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      operator TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT,
      version INTEGER,
      detail TEXT DEFAULT '',
      FOREIGN KEY (ticket_id) REFERENCES tickets(id)
    );

    CREATE INDEX IF NOT EXISTS idx_clauses_ticket_version ON clauses(ticket_id, version);
    CREATE INDEX IF NOT EXISTS idx_contract_versions_ticket ON contract_versions(ticket_id);
    CREATE INDEX IF NOT EXISTS idx_return_records_ticket ON return_records(ticket_id);
    CREATE INDEX IF NOT EXISTS idx_export_indices_ticket ON export_indices(ticket_id);
    CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
    CREATE INDEX IF NOT EXISTS idx_ticket_events_ticket_time ON ticket_events(ticket_id, occurred_at);
  `)

  // 迁移：为旧库补齐 return_records.clauses_snapshot 列
  if (!columnExists('return_records', 'clauses_snapshot')) {
    db.exec('ALTER TABLE return_records ADD COLUMN clauses_snapshot TEXT')
  }
}

initSchema()
