import db from '../db/database.js'
import { v4 as uuidv4 } from 'uuid'

export interface TicketEventInput {
  ticketId: string
  eventType: '分配' | '条款审阅' | '提交' | '退回' | '归档'
  operator: string
  occurredAt: string
  fromStatus: string | null
  toStatus: string | null
  detail?: string
}

// 必须在调用方的事务内使用，保证状态变更与事件写入同生共死
export function insertEvent(input: TicketEventInput): void {
  db.prepare(
    `INSERT INTO ticket_events (id, ticket_id, event_type, operator, occurred_at, from_status, to_status, detail)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    uuidv4(),
    input.ticketId,
    input.eventType,
    input.operator,
    input.occurredAt,
    input.fromStatus,
    input.toStatus,
    input.detail ?? ''
  )
}

export function getTicketEvents(ticketId: string) {
  const ticket = db.prepare('SELECT id FROM tickets WHERE id = ?').get(ticketId)
  if (!ticket) throw new Error('工单不存在')

  return db.prepare(
    'SELECT * FROM ticket_events WHERE ticket_id = ? ORDER BY occurred_at ASC, rowid ASC'
  ).all(ticketId)
}
