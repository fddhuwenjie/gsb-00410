import db from '../db/database.js'
import { v4 as uuidv4 } from 'uuid'

export type TicketEventType = '分配' | '条款审阅修改' | '提交' | '退回' | '归档'

export interface TicketEventInput {
  ticketId: string
  eventType: TicketEventType
  operator: string
  occurredAt: string
  fromStatus?: string | null
  toStatus?: string | null
  version?: number | null
  detail?: string
}

const insertSql = `
  INSERT INTO ticket_events (id, ticket_id, event_type, operator, occurred_at, from_status, to_status, version, detail)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`

/**
 * 写入一条工单事件。必须在状态变更所在的事务内调用，
 * 以保证状态变更与事件写入的原子性；操作失败（在事务外抛错）时不会留下事件。
 */
export function insertEvent(input: TicketEventInput): void {
  db.prepare(insertSql).run(
    uuidv4(),
    input.ticketId,
    input.eventType,
    input.operator,
    input.occurredAt,
    input.fromStatus ?? null,
    input.toStatus ?? null,
    input.version ?? null,
    input.detail ?? ''
  )
}

/**
 * 按时间顺序（发生时间升序，同一时间按插入顺序）查询单个工单的所有事件。
 */
export function getTicketEvents(ticketId: string) {
  const ticket = db.prepare('SELECT id FROM tickets WHERE id = ?').get(ticketId)
  if (!ticket) throw new Error('工单不存在')

  return db.prepare(
    'SELECT * FROM ticket_events WHERE ticket_id = ? ORDER BY occurred_at ASC, rowid ASC'
  ).all(ticketId)
}
