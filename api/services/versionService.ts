import db from '../db/database.js'
import { v4 as uuidv4 } from 'uuid'

export function getVersions(ticketId: string) {
  const ticket = db.prepare('SELECT id FROM tickets WHERE id = ?').get(ticketId)
  if (!ticket) throw new Error('工单不存在')

  return db.prepare(
    'SELECT id, ticket_id, version, submitted_at, submitted_by, change_summary FROM contract_versions WHERE ticket_id = ? ORDER BY version'
  ).all(ticketId)
}

export function getVersionDetail(ticketId: string, versionId: string) {
  const version = db.prepare(
    'SELECT * FROM contract_versions WHERE id = ? AND ticket_id = ?'
  ).get(versionId, ticketId) as Record<string, unknown> | undefined

  if (!version) throw new Error('版本不存在')

  const clausesSnapshot = JSON.parse(version.clauses_snapshot as string)

  return {
    ...version,
    clauses: clausesSnapshot,
  }
}

interface ClauseDiff {
  clause_index: number
  clause_title: string
  change_type: 'added' | 'removed' | 'modified' | 'unchanged'
  v1_data?: Record<string, unknown>
  v2_data?: Record<string, unknown>
}

export function compareVersions(ticketId: string, v1: number, v2: number) {
  const ticket = db.prepare('SELECT id FROM tickets WHERE id = ?').get(ticketId)
  if (!ticket) throw new Error('工单不存在')

  const version1 = db.prepare(
    'SELECT * FROM contract_versions WHERE ticket_id = ? AND version = ?'
  ).get(ticketId, v1) as { clauses_snapshot: string } | undefined

  const version2 = db.prepare(
    'SELECT * FROM contract_versions WHERE ticket_id = ? AND version = ?'
  ).get(ticketId, v2) as { clauses_snapshot: string } | undefined

  if (!version1) throw new Error(`版本${v1}不存在`)
  if (!version2) throw new Error(`版本${v2}不存在`)

  const v1Clauses = JSON.parse(version1.clauses_snapshot) as Array<Record<string, unknown>>
  const v2Clauses = JSON.parse(version2.clauses_snapshot) as Array<Record<string, unknown>>

  const v1Map = new Map<number, Record<string, unknown>>()
  const v2Map = new Map<number, Record<string, unknown>>()

  for (const clause of v1Clauses) {
    v1Map.set(clause.clause_index as number, clause)
  }
  for (const clause of v2Clauses) {
    v2Map.set(clause.clause_index as number, clause)
  }

  const allIndices = new Set([...v1Map.keys(), ...v2Map.keys()])
  const diff: ClauseDiff[] = []

  for (const index of Array.from(allIndices).sort((a, b) => a - b)) {
    const inV1 = v1Map.has(index)
    const inV2 = v2Map.has(index)

    if (inV1 && !inV2) {
      diff.push({
        clause_index: index,
        clause_title: (v1Map.get(index)!.clause_title as string),
        change_type: 'removed',
        v1_data: v1Map.get(index),
      })
    } else if (!inV1 && inV2) {
      diff.push({
        clause_index: index,
        clause_title: (v2Map.get(index)!.clause_title as string),
        change_type: 'added',
        v2_data: v2Map.get(index),
      })
    } else {
      const c1 = v1Map.get(index)!
      const c2 = v2Map.get(index)!
      const isModified = JSON.stringify(c1) !== JSON.stringify(c2)
      diff.push({
        clause_index: index,
        clause_title: (c2.clause_title as string),
        change_type: isModified ? 'modified' : 'unchanged',
        v1_data: c1,
        v2_data: c2,
      })
    }
  }

  return {
    v1,
    v2,
    diff,
    summary: {
      added: diff.filter(d => d.change_type === 'added').length,
      removed: diff.filter(d => d.change_type === 'removed').length,
      modified: diff.filter(d => d.change_type === 'modified').length,
      unchanged: diff.filter(d => d.change_type === 'unchanged').length,
    },
  }
}

export function createVersionSnapshot(ticketId: string, version: number, submittedBy: string, changeSummary: string) {
  const ticket = db.prepare('SELECT id FROM tickets WHERE id = ?').get(ticketId)
  if (!ticket) throw new Error('工单不存在')

  const clauses = db.prepare(
    'SELECT clause_index, clause_title, clause_content, is_required, risk_level, review_opinion, responsible_party, clause_status FROM clauses WHERE ticket_id = ? AND version = ? ORDER BY clause_index'
  ).all(ticketId, version)

  const snapshot = JSON.stringify(clauses)
  const now = new Date().toISOString()

  db.prepare(
    'INSERT INTO contract_versions (id, ticket_id, version, clauses_snapshot, submitted_at, submitted_by, change_summary) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(uuidv4(), ticketId, version, snapshot, now, submittedBy, changeSummary)

  return db.prepare('SELECT * FROM contract_versions WHERE ticket_id = ? ORDER BY version DESC LIMIT 1').get(ticketId)
}
