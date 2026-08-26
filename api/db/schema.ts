import db from './database.js'

function columnExists(tableName: string, columnName: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>
  return rows.some(r => r.name === columnName)
}

function tableExists(tableName: string): boolean {
  const row = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(tableName)
  return !!row
}

// 迁移：旧版 ticket_events 表（occurred_at/version 列、纯文本 detail）重建为新结构并保留历史数据
function migrateTicketEvents(): void {
  if (!tableExists('ticket_events') || columnExists('ticket_events', 'created_at')) {
    return
  }

  const oldRows = db.prepare('SELECT * FROM ticket_events').all() as Array<Record<string, unknown>>
  const eventTypeMap: Record<string, string> = {
    '条款审阅修改': '条款审阅',
  }

  const migration = db.transaction(() => {
    db.exec('DROP TABLE ticket_events')
    db.exec(`
      CREATE TABLE ticket_events (
        id TEXT PRIMARY KEY,
        ticket_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        operator TEXT NOT NULL,
        from_status TEXT,
        to_status TEXT,
        detail TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        FOREIGN KEY (ticket_id) REFERENCES tickets(id)
      )
    `)

    const insertEvent = db.prepare(`
      INSERT INTO ticket_events (id, ticket_id, event_type, operator, from_status, to_status, detail, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const row of oldRows) {
      const rawDetail = row.detail == null ? '' : String(row.detail)
      const newDetail: Record<string, unknown> = {}
      try {
        const parsed = JSON.parse(rawDetail)
        if (parsed && typeof parsed === 'object') {
          Object.assign(newDetail, parsed)
        } else {
          newDetail.note = rawDetail
        }
      } catch {
        newDetail.note = rawDetail
      }
      if (row.version != null && newDetail.version === undefined) {
        newDetail.version = row.version
      }

      const oldEventType = row.event_type as string
      insertEvent.run(
        row.id,
        row.ticket_id,
        eventTypeMap[oldEventType] ?? oldEventType,
        row.operator,
        row.from_status ?? null,
        row.to_status ?? null,
        JSON.stringify(newDetail),
        row.occurred_at
      )
    }
  })

  migration()
}

export function initSchema(): void {
  migrateTicketEvents()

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
      from_status TEXT,
      to_status TEXT,
      detail TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      FOREIGN KEY (ticket_id) REFERENCES tickets(id)
    );

    CREATE INDEX IF NOT EXISTS idx_clauses_ticket_version ON clauses(ticket_id, version);
    CREATE INDEX IF NOT EXISTS idx_contract_versions_ticket ON contract_versions(ticket_id);
    CREATE INDEX IF NOT EXISTS idx_return_records_ticket ON return_records(ticket_id);
    CREATE INDEX IF NOT EXISTS idx_export_indices_ticket ON export_indices(ticket_id);
    CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
    CREATE INDEX IF NOT EXISTS idx_ticket_events_ticket ON ticket_events(ticket_id, created_at);
  `)

  // 迁移：为旧库补齐 return_records.clauses_snapshot 列
  if (!columnExists('return_records', 'clauses_snapshot')) {
    db.exec('ALTER TABLE return_records ADD COLUMN clauses_snapshot TEXT')
  }
}

initSchema()
