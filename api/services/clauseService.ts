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
  if (!data.reviewer || !data.reviewer.trim()) throw new Error('请指定操作人')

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

  const now = new Date().toISOString()
  const fields: string[] = []
  const params: unknown[] = []

  const changedFields: string[] = []
  if (data.risk_level !== undefined) {
    fields.push('risk_level = ?')
    params.push(data.risk_level)
    changedFields.push('风险等级')
  }
  if (data.review_opinion !== undefined) {
    fields.push('review_opinion = ?')
    params.push(data.review_opinion)
    changedFields.push('审阅意见')
  }
  if (data.responsible_party !== undefined) {
    fields.push('responsible_party = ?')
    params.push(data.responsible_party)
    changedFields.push('负责方')
  }
  if (data.clause_status !== undefined) {
    fields.push('clause_status = ?')
    params.push(data.clause_status)
    changedFields.push('条款状态')
  }

  fields.push('reviewed_at = ?')
  params.push(now)
  fields.push('reviewer = ?')
  params.push(data.reviewer)

  params.push(clauseId)

  const beforeStatus = ticket.status as string
  const needStatusChange = beforeStatus === '已分配' || beforeStatus === '待确认'
  const afterStatus = needStatusChange ? '审阅中' : beforeStatus

  const transaction = db.transaction(() => {
    db.prepare(`UPDATE clauses SET ${fields.join(', ')} WHERE id = ?`).run(...params)

    if (needStatusChange) {
      db.prepare('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?')
        .run('审阅中', now, ticketId)
    } else {
      db.prepare('UPDATE tickets SET updated_at = ? WHERE id = ?')
        .run(now, ticketId)
    }

    insertEvent({
      ticketId,
      eventType: '条款审阅修改',
      operator: data.reviewer,
      beforeStatus,
      afterStatus,
      detail: `第${clause.clause_index}条 ${clause.clause_title}：${changedFields.join('、') || '审阅'}已更新`,
      metadata: {
        clauseId,
        clauseIndex: clause.clause_index,
        clauseTitle: clause.clause_title,
        changedFields,
      },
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
