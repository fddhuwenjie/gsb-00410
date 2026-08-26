import db from '../db/database.js'
import { v4 as uuidv4 } from 'uuid'

export type TicketEventType = '分配' | '条款审阅修改' | '提交' | '退回' | '归档'

export interface TicketEvent {
  id: string
  ticket_id: string
  event_type: TicketEventType
  operator: string
  occurred_at: string
  before_status: string | null
  after_status: string | null
  detail: string
  metadata: string
}

export interface InsertEventData {
  ticketId: string
  eventType: TicketEventType
  operator: string
  beforeStatus?: string | null
  afterStatus?: string | null
  detail?: string
  metadata?: Record<string, unknown>
}

export function insertEvent(data: InsertEventData): void {
  const now = new Date().toISOString()
  db.prepare(`
    INSERT INTO ticket_events (id, ticket_id, event_type, operator, occurred_at, before_status, after_status, detail, metadata)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    uuidv4(),
    data.ticketId,
    data.eventType,
    data.operator,
    now,
    data.beforeStatus ?? null,
    data.afterStatus ?? null,
    data.detail ?? '',
    JSON.stringify(data.metadata ?? {})
  )
}

export function getEventsByTicketId(ticketId: string): TicketEvent[] {
  const ticket = db.prepare('SELECT id FROM tickets WHERE id = ?').get(ticketId)
  if (!ticket) throw new Error('工单不存在')

  return db.prepare(
    'SELECT * FROM ticket_events WHERE ticket_id = ? ORDER BY occurred_at ASC, rowid ASC'
  ).all(ticketId) as TicketEvent[]
}
