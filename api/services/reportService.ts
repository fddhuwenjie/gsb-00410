import db from '../db/database.js'
import { v4 as uuidv4 } from 'uuid'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..', '..')

export function getReportData(ticketId: string) {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId) as Record<string, unknown> | undefined
  if (!ticket) throw new Error('工单不存在')

  const currentVersion = ticket.current_version as number

  const clauses = db.prepare(
    'SELECT * FROM clauses WHERE ticket_id = ? AND version = ? ORDER BY clause_index'
  ).all(ticketId, currentVersion)

  const riskSummary = {
    高: 0,
    中: 0,
    低: 0,
    无: 0,
    未审阅: 0,
  }
  for (const clause of clauses as Array<Record<string, unknown>>) {
    const level = clause.risk_level as string
    if (level in riskSummary) {
      riskSummary[level as keyof typeof riskSummary]++
    }
  }

  const returnRecords = db.prepare(
    'SELECT * FROM return_records WHERE ticket_id = ? ORDER BY returned_at DESC'
  ).all(ticketId)

  const versions = db.prepare(
    'SELECT id, version, submitted_at, submitted_by, change_summary FROM contract_versions WHERE ticket_id = ? ORDER BY version'
  ).all(ticketId)

  return {
    ticket,
    risk_summary: riskSummary,
    clauses,
    return_records: returnRecords,
    versions,
  }
}

export function exportReport(ticketId: string, format: string) {
  const reportData = getReportData(ticketId)

  const exportsDir = path.join(projectRoot, 'data', 'exports')
  if (!fs.existsSync(exportsDir)) {
    fs.mkdirSync(exportsDir, { recursive: true })
  }

  const now = new Date().toISOString().replace(/[:.]/g, '-')
  const contractName = (reportData.ticket as Record<string, unknown>).contract_name as string
  const safeName = contractName.replace(/[^a-zA-Z0-9\u4e00-\u9fff]/g, '_')

  let fileName: string
  let filePath: string

  if (format === 'pdf') {
    const pdfData = {
      title: `合同条款审阅报告 - ${contractName}`,
      generated_at: new Date().toISOString(),
      ...reportData,
    }
    fileName = `${safeName}_report_${now}.json`
    filePath = path.join(exportsDir, fileName)
    fs.writeFileSync(filePath, JSON.stringify(pdfData, null, 2), 'utf-8')
  } else {
    fileName = `${safeName}_report_${now}.json`
    filePath = path.join(exportsDir, fileName)
    fs.writeFileSync(filePath, JSON.stringify(reportData, null, 2), 'utf-8')
  }

  const currentVersion = (reportData.ticket as Record<string, unknown>).current_version as number
  const nowISO = new Date().toISOString()

  db.prepare(
    'INSERT INTO export_indices (id, ticket_id, version, format, file_name, file_path, exported_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(uuidv4(), ticketId, currentVersion, format, fileName, filePath, nowISO)

  return { file_name: fileName, file_path: filePath }
}
