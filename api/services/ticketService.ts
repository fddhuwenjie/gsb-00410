import db from '../db/database.js'
import { v4 as uuidv4 } from 'uuid'
import { insertEvent } from './eventService.js'

interface TicketFilters {
  status?: string
  contractType?: string
  search?: string
}

interface CreateTicketData {
  contract_name: string
  contract_amount: number
  party_a: string
  party_b: string
  contract_type: string
  clauses: Array<{
    clause_title: string
    clause_content: string
    is_required: boolean
  }>
}

export function getTickets(filters: TicketFilters = {}) {
  let sql = 'SELECT * FROM tickets WHERE 1=1'
  const params: unknown[] = []

  if (filters.status) {
    sql += ' AND status = ?'
    params.push(filters.status)
  }
  if (filters.contractType) {
    sql += ' AND contract_type = ?'
    params.push(filters.contractType)
  }
  if (filters.search) {
    sql += ' AND (contract_name LIKE ? OR party_a LIKE ? OR party_b LIKE ?)'
    params.push(`%${filters.search}%`, `%${filters.search}%`, `%${filters.search}%`)
  }

  sql += ' ORDER BY created_at DESC'

  return db.prepare(sql).all(...params)
}

export function getTicketById(id: string) {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!ticket) return null

  const currentVersion = ticket.current_version as number
  const clauses = db.prepare('SELECT * FROM clauses WHERE ticket_id = ? AND version = ? ORDER BY clause_index')
    .all(id, currentVersion)

  return { ...ticket, clauses }
}

export function createTicket(data: CreateTicketData) {
  if (!data.contract_amount || data.contract_amount <= 0) {
    throw new Error('合同金额必须大于0')
  }

  const now = new Date().toISOString()
  const ticketId = uuidv4()

  const insertTicket = db.prepare(`
    INSERT INTO tickets (id, contract_name, contract_amount, party_a, party_b, contract_type, status, assignee, current_version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, '新建', NULL, 1, ?, ?)
  `)

  const insertClause = db.prepare(`
    INSERT INTO clauses (id, ticket_id, version, clause_index, clause_title, clause_content, is_required, risk_level, review_opinion, responsible_party, clause_status, reviewed_at, reviewer)
    VALUES (?, ?, 1, ?, ?, ?, ?, '未审阅', '', '', '未审阅', NULL, NULL)
  `)

  const insertVersion = db.prepare(`
    INSERT INTO contract_versions (id, ticket_id, version, clauses_snapshot, submitted_at, submitted_by, change_summary)
    VALUES (?, ?, 1, ?, ?, ?, '初始提交')
  `)

  const transaction = db.transaction(() => {
    insertTicket.run(
      ticketId,
      data.contract_name,
      data.contract_amount,
      data.party_a,
      data.party_b,
      data.contract_type,
      now,
      now
    )

    const clausesSnapshot: Array<Record<string, unknown>> = []
    for (let i = 0; i < data.clauses.length; i++) {
      const clause = data.clauses[i]
      const clauseId = uuidv4()
      insertClause.run(
        clauseId,
        ticketId,
        i + 1,
        clause.clause_title,
        clause.clause_content,
        clause.is_required ? 1 : 0
      )
      clausesSnapshot.push({
        clause_index: i + 1,
        clause_title: clause.clause_title,
        clause_content: clause.clause_content,
        is_required: clause.is_required ? 1 : 0,
        risk_level: '未审阅',
        review_opinion: '',
        responsible_party: '',
        clause_status: '未审阅',
      })
    }

    insertVersion.run(
      uuidv4(),
      ticketId,
      JSON.stringify(clausesSnapshot),
      now,
      '系统'
    )
  })

  transaction()
  return getTicketById(ticketId)
}

export function assignTicket(id: string, assignee: string, operator: string) {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!ticket) throw new Error('工单不存在')
  if (!operator || !operator.trim()) throw new Error('请指定分配操作人')
  if (ticket.status === '已归档') throw new Error('已归档的合同不能分配')
  if (ticket.status !== '新建') throw new Error('只有新建状态的工单才能分配')

  const now = new Date().toISOString()
  const fromStatus = ticket.status as string
  const operatorName = operator.trim()

  const transaction = db.transaction(() => {
    db.prepare('UPDATE tickets SET assignee = ?, status = ?, updated_at = ? WHERE id = ?')
      .run(assignee, '已分配', now, id)

    insertEvent({
      ticketId: id,
      eventType: '分配',
      operator: operatorName,
      fromStatus,
      toStatus: '已分配',
      detail: { note: `${operatorName} 将工单分配给 ${assignee}`, assignee },
      createdAt: now,
    })
  })

  transaction()
  return getTicketById(id)
}

export function submitTicket(id: string, submittedBy: string) {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!ticket) throw new Error('工单不存在')
  if (!submittedBy || !submittedBy.trim()) throw new Error('请指定提交操作人')

  if (ticket.status === '已归档') {
    throw new Error('已归档的合同不能继续修改和提交')
  }

  const allowedStatuses = ['已分配', '审阅中', '已退回', '待确认']
  if (!allowedStatuses.includes(ticket.status as string)) {
    throw new Error('当前工单状态不允许提交')
  }

  const currentVersion = ticket.current_version as number

  const requiredClauses = db.prepare(
    'SELECT * FROM clauses WHERE ticket_id = ? AND version = ? AND is_required = 1'
  ).all(id, currentVersion) as Array<Record<string, unknown>>

  const unreviewedRequired = requiredClauses.filter(c => c.clause_status === '未审阅')
  if (unreviewedRequired.length > 0) {
    throw new Error(`还有${unreviewedRequired.length}个必审条款未审阅`)
  }

  const currentClauses = db.prepare(
    'SELECT clause_index, clause_title, clause_content, risk_level, review_opinion, responsible_party, clause_status FROM clauses WHERE ticket_id = ? AND version = ? ORDER BY clause_index'
  ).all(id, currentVersion)

  let baselineSnapshot: string | null = null
  if (ticket.status === '已退回') {
    const lastReturn = db.prepare(
      'SELECT clauses_snapshot FROM return_records WHERE ticket_id = ? ORDER BY returned_at DESC LIMIT 1'
    ).get(id) as { clauses_snapshot: string } | undefined
    baselineSnapshot = lastReturn?.clauses_snapshot ?? null
  } else {
    const lastVersionRecord = db.prepare(
      'SELECT clauses_snapshot FROM contract_versions WHERE ticket_id = ? ORDER BY version DESC LIMIT 1'
    ).get(id) as { clauses_snapshot: string } | undefined
    baselineSnapshot = lastVersionRecord?.clauses_snapshot ?? null
  }

  if (baselineSnapshot) {
    const baselineClauses = JSON.parse(baselineSnapshot)
    const hasChanges = JSON.stringify(baselineClauses) !== JSON.stringify(currentClauses)
    if (!hasChanges) {
      if (ticket.status === '已退回') {
        throw new Error('退回后未做任何修改，请修改后再提交')
      } else {
        throw new Error('当前版本已提交，请修改后再提交')
      }
    }
  }

  const now = new Date().toISOString()
  const newVersion = currentVersion + 1

  const allCurrentClauses = db.prepare(
    'SELECT * FROM clauses WHERE ticket_id = ? AND version = ?'
  ).all(id, currentVersion) as Array<Record<string, unknown>>

  const insertClauseCopy = db.prepare(`
    INSERT INTO clauses (id, ticket_id, version, clause_index, clause_title, clause_content, is_required, risk_level, review_opinion, responsible_party, clause_status, reviewed_at, reviewer)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  const transaction = db.transaction(() => {
    const snapshot = JSON.stringify(currentClauses)

    db.prepare(
      'INSERT INTO contract_versions (id, ticket_id, version, clauses_snapshot, submitted_at, submitted_by, change_summary) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(uuidv4(), id, newVersion, snapshot, now, submittedBy, `提交第${newVersion}版`)

    for (const c of allCurrentClauses) {
      insertClauseCopy.run(
        uuidv4(),
        id,
        newVersion,
        c.clause_index,
        c.clause_title,
        c.clause_content,
        c.is_required,
        c.risk_level,
        c.review_opinion,
        c.responsible_party,
        c.clause_status,
        c.reviewed_at,
        c.reviewer
      )
    }

    db.prepare(
      'UPDATE tickets SET status = ?, current_version = ?, updated_at = ?, returned_at = NULL, return_reason = NULL WHERE id = ?'
    ).run('待确认', newVersion, now, id)

    insertEvent({
      ticketId: id,
      eventType: '提交',
      operator: submittedBy,
      fromStatus: ticket.status as string,
      toStatus: '待确认',
      detail: { note: `提交第${newVersion}版`, version: newVersion },
      createdAt: now,
    })
  })

  transaction()
  return getTicketById(id)
}

export function returnTicket(id: string, reason: string, returnedBy: string) {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!ticket) throw new Error('工单不存在')
  if (!returnedBy || !returnedBy.trim()) throw new Error('请指定退回操作人')

  if (ticket.status === '已归档') {
    throw new Error('已归档的合同不能退回')
  }

  const allowedStatuses = ['已分配', '审阅中', '待确认']
  if (!allowedStatuses.includes(ticket.status as string)) {
    throw new Error('当前工单状态不允许退回')
  }

  const currentVersion = ticket.current_version as number
  const currentClauses = db.prepare(
    'SELECT clause_index, clause_title, clause_content, risk_level, review_opinion, responsible_party, clause_status FROM clauses WHERE ticket_id = ? AND version = ? ORDER BY clause_index'
  ).all(id, currentVersion)

  const now = new Date().toISOString()

  const fromStatus = ticket.status as string

  const transaction = db.transaction(() => {
    db.prepare(
      'UPDATE tickets SET status = ?, returned_at = ?, return_reason = ?, updated_at = ? WHERE id = ?'
    ).run('已退回', now, reason, now, id)

    db.prepare(
      'INSERT INTO return_records (id, ticket_id, from_version, reason, returned_at, returned_by, clauses_snapshot) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(uuidv4(), id, ticket.current_version, reason, now, returnedBy, JSON.stringify(currentClauses))

    insertEvent({
      ticketId: id,
      eventType: '退回',
      operator: returnedBy,
      fromStatus,
      toStatus: '已退回',
      detail: { note: `退回修改：${reason}`, reason, fromVersion: currentVersion },
      createdAt: now,
    })
  })

  transaction()
  return getTicketById(id)
}

export function archiveTicket(id: string, operator: string) {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!ticket) throw new Error('工单不存在')
  if (!operator || !operator.trim()) throw new Error('请指定归档操作人')
  if (ticket.status === '已归档') throw new Error('合同已归档，无需重复操作')
  if (ticket.status !== '待确认') throw new Error('只有待确认状态的工单才能归档')

  const currentVersion = ticket.current_version as number
  const highRiskUnclosed = db.prepare(
    "SELECT COUNT(*) as cnt FROM clauses WHERE ticket_id = ? AND version = ? AND risk_level = '高' AND clause_status != '已关闭'"
  ).get(id, currentVersion) as { cnt: number }

  if (highRiskUnclosed.cnt > 0) {
    throw new Error(`还有${highRiskUnclosed.cnt}个高风险条款未关闭，无法归档`)
  }

  const now = new Date().toISOString()
  const fromStatus = ticket.status as string
  const operatorName = operator.trim()

  const transaction = db.transaction(() => {
    db.prepare('UPDATE tickets SET status = ?, archived_at = ?, updated_at = ? WHERE id = ?')
      .run('已归档', now, now, id)

    insertEvent({
      ticketId: id,
      eventType: '归档',
      operator: operatorName,
      fromStatus,
      toStatus: '已归档',
      detail: { note: `${operatorName} 归档合同（第${currentVersion}版）`, version: currentVersion },
      createdAt: now,
    })
  })

  transaction()
  return getTicketById(id)
}
