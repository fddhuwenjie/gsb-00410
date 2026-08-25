import db from '../db/database.js'

export function getDashboardStats() {
  const statusCounts = db.prepare(
    "SELECT status, COUNT(*) as count FROM tickets GROUP BY status"
  ).all() as Array<{ status: string; count: number }>

  const statusMap: Record<string, number> = {
    '新建': 0,
    '已分配': 0,
    '审阅中': 0,
    '待确认': 0,
    '已退回': 0,
    '已归档': 0,
  }
  for (const row of statusCounts) {
    statusMap[row.status] = row.count
  }

  const riskDistribution = db.prepare(`
    SELECT c.risk_level, COUNT(*) as count
    FROM clauses c
    INNER JOIN tickets t ON c.ticket_id = t.id AND c.version = t.current_version
    WHERE t.status NOT IN ('已归档')
    GROUP BY c.risk_level
  `).all() as Array<{ risk_level: string; count: number }>

  const riskMap: Record<string, number> = {
    '高': 0,
    '中': 0,
    '低': 0,
    '无': 0,
    '未审阅': 0,
  }
  for (const row of riskDistribution) {
    riskMap[row.risk_level] = row.count
  }

  const highRiskUnclosed = db.prepare(`
    SELECT COUNT(*) as cnt
    FROM clauses c
    INNER JOIN tickets t ON c.ticket_id = t.id AND c.version = t.current_version
    WHERE c.risk_level = '高' AND c.clause_status != '已关闭' AND t.status NOT IN ('已归档')
  `).get() as { cnt: number }

  const recentTickets = db.prepare(
    'SELECT id, contract_name, status, updated_at FROM tickets ORDER BY updated_at DESC LIMIT 5'
  ).all()

  const recentReturnRecords = db.prepare(`
    SELECT r.*, t.contract_name
    FROM return_records r
    INNER JOIN tickets t ON r.ticket_id = t.id
    ORDER BY r.returned_at DESC LIMIT 5
  `).all()

  return {
    status_counts: statusMap,
    risk_distribution: riskMap,
    high_risk_unclosed: highRiskUnclosed.cnt,
    recent_activity: {
      recent_tickets: recentTickets,
      recent_returns: recentReturnRecords,
    },
  }
}
