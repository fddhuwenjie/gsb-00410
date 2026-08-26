import db from '../db/database.js'
import { v4 as uuidv4 } from 'uuid'

export type TicketEventType = '分配' | '条款审阅' | '提交' | '退回' | '归档'

export interface TicketEventDetail {
  note: string
  assignee?: string
  clauseIndex?: number
  clauseTitle?: string
  changes?: string[]
  version?: number
  fromVersion?: number
  reason?: string
}

export interface RecordEventInput {
  ticketId: string
  eventType: TicketEventType
  operator: string
  fromStatus: string | null
  toStatus: string | null
  detail?: TicketEventDetail
  createdAt?: string
}

export function insertEvent(input: RecordEventInput): void {
  const now = input.createdAt ?? new Date().toISOString()
  db.prepare(`
    INSERT INTO ticket_events (id, ticket_id, event_type, operator, from_status, to_status, detail, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    uuidv4(),
    input.ticketId,
    input.eventType,
    input.operator,
    input.fromStatus,
    input.toStatus,
    JSON.stringify(input.detail ?? { note: '' }),
    now
  )
}

export function getEventsByTicket(ticketId: string) {
  const ticket = db.prepare('SELECT id FROM tickets WHERE id = ?').get(ticketId)
  if (!ticket) throw new Error('工单不存在')

  return db.prepare(
    'SELECT * FROM ticket_events WHERE ticket_id = ? ORDER BY created_at ASC, rowid ASC'
  ).all(ticketId)
}
