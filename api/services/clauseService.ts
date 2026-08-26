import db from '../db/database.js'
import { insertEvent } from './eventService.js'

interface ClauseFilters {
  riskLevel?: string
  clauseStatus?: string
  responsibleParty?: string
}

interface UpdateClauseData {
  risk_level?: string
  review_opinion?: string
  responsible_party?: string
  clause_status?: string
  reviewer: string
}

export function getClauses(ticketId: string, filters: ClauseFilters = {}) {
  const ticket = db.prepare('SELECT current_version FROM tickets WHERE id = ?').get(ticketId) as { current_version: number } | undefined
  if (!ticket) throw new Error('工单不存在')

  let sql = 'SELECT * FROM clauses WHERE ticket_id = ? AND version = ?'
  const params: unknown[] = [ticketId, ticket.current_version]

  if (filters.riskLevel) {
    sql += ' AND risk_level = ?'
    params.push(filters.riskLevel)
  }
  if (filters.clauseStatus) {
    sql += ' AND clause_status = ?'
    params.push(filters.clauseStatus)
  }
  if (filters.responsibleParty) {
    sql += ' AND responsible_party = ?'
    params.push(filters.responsibleParty)
  }

  sql += ' ORDER BY clause_index'

  return db.prepare(sql).all(...params)
}

export function updateClause(ticketId: string, clauseId: string, data: UpdateClauseData) {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId) as Record<string, unknown> | undefined
  if (!ticket) throw new Error('工单不存在')

  if (ticket.status === '已归档') {
    throw new Error('已归档的合同不能修改条款')
  }

  const allowedStatuses = ['已分配', '审阅中', '已退回', '待确认']
  if (!allowedStatuses.includes(ticket.status as string)) {
    throw new Error('工单不在审阅状态，无法修改条款')
  }

  const clause = db.prepare('SELECT * FROM clauses WHERE id = ? AND ticket_id = ? AND version = ?')
    .get(clauseId, ticketId, ticket.current_version) as Record<string, unknown> | undefined
  if (!clause) throw new Error('条款不存在')
  if (!data.reviewer || !String(data.reviewer).trim()) throw new Error('请指定审阅操作人')

  const now = new Date().toISOString()
  const fields: string[] = []
  const params: unknown[] = []
  const changeLabels: string[] = []

  if (data.risk_level !== undefined) {
    fields.push('risk_level = ?')
    params.push(data.risk_level)
    changeLabels.push(`风险等级→${data.risk_level}`)
  }
  if (data.review_opinion !== undefined) {
    fields.push('review_opinion = ?')
    params.push(data.review_opinion)
    changeLabels.push('审阅意见')
  }
  if (data.responsible_party !== undefined) {
    fields.push('responsible_party = ?')
    params.push(data.responsible_party)
    changeLabels.push('负责方')
  }
  if (data.clause_status !== undefined) {
    fields.push('clause_status = ?')
    params.push(data.clause_status)
    changeLabels.push(`条款状态→${data.clause_status}`)
  }

  fields.push('reviewed_at = ?')
  params.push(now)
  fields.push('reviewer = ?')
  params.push(data.reviewer)

  params.push(clauseId)

  const fromStatus = ticket.status as string
  let toStatus = fromStatus

  const transaction = db.transaction(() => {
    db.prepare(`UPDATE clauses SET ${fields.join(', ')} WHERE id = ?`).run(...params)

    if (fromStatus === '已分配' || fromStatus === '待确认') {
      toStatus = '审阅中'
      db.prepare('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?')
        .run('审阅中', now, ticketId)
    } else {
      db.prepare('UPDATE tickets SET updated_at = ? WHERE id = ?')
        .run(now, ticketId)
    }

    insertEvent({
      ticketId,
      eventType: '条款审阅',
      operator: String(data.reviewer).trim(),
      fromStatus,
      toStatus,
      detail: {
        note: `审阅第${clause.clause_index}条「${clause.clause_title}」${changeLabels.length > 0 ? `（${changeLabels.join('，')}）` : ''}`,
        clauseIndex: clause.clause_index as number,
        clauseTitle: clause.clause_title as string,
        changes: changeLabels,
      },
      createdAt: now,
    })
  })

  transaction()

  return db.prepare('SELECT * FROM clauses WHERE id = ?').get(clauseId)
}

export function getRequiredClausesCoverage(ticketId: string) {
  const ticket = db.prepare('SELECT current_version FROM tickets WHERE id = ?').get(ticketId) as { current_version: number } | undefined
  if (!ticket) throw new Error('工单不存在')

  const total = db.prepare(
    'SELECT COUNT(*) as cnt FROM clauses WHERE ticket_id = ? AND version = ? AND is_required = 1'
  ).get(ticketId, ticket.current_version) as { cnt: number }

  const reviewed = db.prepare(
    "SELECT COUNT(*) as cnt FROM clauses WHERE ticket_id = ? AND version = ? AND is_required = 1 AND clause_status != '未审阅'"
  ).get(ticketId, ticket.current_version) as { cnt: number }

  return {
    total: total.cnt,
    reviewed: reviewed.cnt,
    unreviewed: total.cnt - reviewed.cnt,
    coverage: total.cnt > 0 ? Math.round((reviewed.cnt / total.cnt) * 100) : 100,
  }
}
