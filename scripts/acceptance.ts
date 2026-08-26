import * as ticketService from '../api/services/ticketService.js'
import * as clauseService from '../api/services/clauseService.js'
import * as reportService from '../api/services/reportService.js'
import * as dashboardService from '../api/services/dashboardService.js'
import * as eventService from '../api/services/eventService.js'
import db from '../api/db/database.js'
import '../api/db/schema.js'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const exportsDir = path.resolve(__dirname, '..', 'data', 'exports')

type AnyRecord = Record<string, unknown>
const results: Array<{ name: string; passed: boolean; error?: string }> = []

function assert(condition: boolean, name: string, errorMsg: string) {
  if (condition) {
    results.push({ name, passed: true })
    console.log(`  ✓ ${name}`)
  } else {
    results.push({ name, passed: false, error: errorMsg })
    console.log(`  ✗ ${name}\n    Error: ${errorMsg}`)
  }
}

function assertThrows(fn: () => unknown, name: string, expectedMsg?: string) {
  try {
    fn()
    results.push({ name, passed: false, error: 'Expected an error but none was thrown' })
    console.log(`  ✗ ${name}\n    Error: Expected an error but none was thrown`)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const matches = !expectedMsg || msg.includes(expectedMsg)
    if (matches) {
      results.push({ name, passed: true })
      console.log(`  ✓ ${name}`)
    } else {
      results.push({ name, passed: false, error: `Expected error containing "${expectedMsg}", got "${msg}"` })
      console.log(`  ✗ ${name}\n    Error: Expected error containing "${expectedMsg}", got "${msg}"`)
    }
  }
}

async function main() {
  console.log('\n========== 法务合同条款审阅工单系统 - 验收测试 ==========\n')

  // 清空所有表，确保每次验收测试干净
  db.exec(`
    DELETE FROM ticket_events;
    DELETE FROM export_indices;
    DELETE FROM return_records;
    DELETE FROM contract_versions;
    DELETE FROM clauses;
    DELETE FROM tickets;
  `)
  console.log('  已清空数据库\n')

  // 清空 exports 目录
  if (fs.existsSync(exportsDir)) {
    const files = fs.readdirSync(exportsDir)
    for (const f of files) {
      if (f.startsWith('contract_report_') || f.startsWith('export_index_')) {
        fs.unlinkSync(path.join(exportsDir, f))
      }
    }
  }

  // ====== 场景1: 合同金额缺失校验 ======
  console.log('\n[场景1] 合同金额缺失校验')
  assertThrows(
    () =>
      ticketService.createTicket({
        contract_name: '测试合同-金额缺失',
        party_a: '甲方公司',
        party_b: '乙方公司',
        contract_type: '采购合同',
        clauses: [{ clause_title: '第一条', clause_content: '测试内容', is_required: true }],
      } as AnyRecord),
    '缺失金额时创建工单应拒绝',
    '必须',
  )

  assertThrows(
    () =>
      ticketService.createTicket({
        contract_name: '测试合同-金额为0',
        contract_amount: 0,
        party_a: '甲方公司',
        party_b: '乙方公司',
        contract_type: '采购合同',
        clauses: [{ clause_title: '第一条', clause_content: '测试内容', is_required: true }],
      }),
    '金额为0时创建工单应拒绝',
    '必须',
  )

  assertThrows(
    () =>
      ticketService.createTicket({
        contract_name: '测试合同-金额为负',
        contract_amount: -100,
        party_a: '甲方公司',
        party_b: '乙方公司',
        contract_type: '采购合同',
        clauses: [{ clause_title: '第一条', clause_content: '测试内容', is_required: true }],
      }),
    '金额为负时创建工单应拒绝',
    '必须',
  )

  const validTicket = ticketService.createTicket({
    contract_name: '测试合同-正常金额',
    contract_amount: 100000,
    party_a: '甲方公司',
    party_b: '乙方公司',
    contract_type: '采购合同',
    clauses: [
      { clause_title: '第一条', clause_content: '必审条款1', is_required: true },
      { clause_title: '第二条', clause_content: '必审条款2', is_required: true },
      { clause_title: '第三条', clause_content: '必审条款3', is_required: true },
      { clause_title: '第四条', clause_content: '可选条款', is_required: false },
    ],
  }) as AnyRecord
  assert(validTicket.contract_amount === 100000, '正常金额时工单创建成功', `expected 100000, got ${validTicket.contract_amount}`)

  const validTicketId = validTicket.id as string

  // ====== 场景2: 必审条款未覆盖校验 ======
  console.log('\n[场景2] 必审条款未覆盖校验')
  ticketService.assignTicket(validTicketId, '王法务')

  // 修改第一个必审条款
  const clauses = clauseService.getClauses(validTicketId, {}) as AnyRecord[]
  const firstRequiredClause = clauses.find((c) => c.is_required === 1)!
  clauseService.updateClause(validTicketId, firstRequiredClause.id as string, {
    risk_level: '低',
    review_opinion: '已审阅',
    responsible_party: '王法务',
    clause_status: '已确认',
    reviewer: '王法务',
  })

  // 还有2个必审条款未审阅，提交应被拒绝
  assertThrows(
    () => ticketService.submitTicket(validTicketId, '测试人员'),
    '必审条款未全部审阅时提交应拒绝',
    '必审条款未审阅',
  )

  // 审阅剩余的必审条款
  const remainingRequired = clauses.filter((c) => c.is_required === 1 && c.id !== firstRequiredClause.id)
  remainingRequired.forEach((c) => {
    clauseService.updateClause(validTicketId, c.id as string, {
      risk_level: '低',
      review_opinion: '已审阅',
      responsible_party: '王法务',
      clause_status: '已确认',
      reviewer: '王法务',
    })
  })

  // ====== 场景3: 同一版本重复提交校验 ======
  console.log('\n[场景3] 同一版本重复提交校验')

  // 第一次提交应该成功，创建版本2
  const afterFirstSubmit = ticketService.submitTicket(validTicketId, '测试人员') as AnyRecord
  assert(afterFirstSubmit.current_version === 2, '第一次提交后版本号变为2', `expected 2, got ${afterFirstSubmit.current_version}`)

  // 立即再次提交（未做任何修改），应该拒绝为重复提交
  assertThrows(
    () => ticketService.submitTicket(validTicketId, '测试人员'),
    '重复提交同一版本应拒绝',
    '当前版本已提交',
  )

  // ====== 场景4: 退回后未修改直接提交校验 ======
  console.log('\n[场景4] 退回后未修改直接提交校验')

  const ticketSimpleReturn = ticketService.createTicket({
    contract_name: '测试合同-简单退回',
    contract_amount: 600000,
    party_a: '甲方公司',
    party_b: '乙方公司',
    contract_type: '其他',
    clauses: [
      { clause_title: '第一条', clause_content: '必审条款1', is_required: true },
      { clause_title: '第二条', clause_content: '必审条款2', is_required: true },
      { clause_title: '第三条', clause_content: '必审条款3', is_required: true },
    ],
  }) as AnyRecord
  const returnTicketId = ticketSimpleReturn.id as string
  ticketService.assignTicket(returnTicketId, '李法务')

  // 先审阅所有条款（修改内容，确保与初始版本有差异）
  const simpleReturnClausesInit = clauseService.getClauses(returnTicketId, {}) as AnyRecord[]
  simpleReturnClausesInit.forEach((c) => {
    clauseService.updateClause(returnTicketId, c.id as string, {
      risk_level: '低',
      review_opinion: '初次审阅意见',
      responsible_party: '李法务',
      clause_status: '已确认',
      reviewer: '李法务',
    })
  })

  // 在审阅中状态下退回
  const returned = ticketService.returnTicket(returnTicketId, '需要补充条款内容', '王法务') as AnyRecord
  assert(returned.status === '已退回', '退回后状态变为"已退回"', `expected 已退回, got ${returned.status}`)
  assert(!!returned.return_reason, '退回原因已记录', 'return_reason is empty')

  // 现在在已退回状态下，不做任何修改直接提交，应该被拒绝
  assertThrows(
    () => ticketService.submitTicket(returnTicketId, '测试人员'),
    '退回后未修改直接提交应拒绝',
    '退回后未做任何修改',
  )

  // 修改条款后再提交，应该成功
  const simpleReturnClauses = clauseService.getClauses(returnTicketId, {}) as AnyRecord[]
  simpleReturnClauses.forEach((c) => {
    clauseService.updateClause(returnTicketId, c.id as string, {
      risk_level: '低',
      review_opinion: '修改后重新审阅意见',
      responsible_party: '李法务',
      clause_status: '已确认',
      reviewer: '李法务',
    })
  })
  const afterFixedSubmit = ticketService.submitTicket(returnTicketId, '测试人员') as AnyRecord
  assert(afterFixedSubmit.current_version === 2, '修改后提交成功，版本号变为2', `expected 2, got ${afterFixedSubmit.current_version}`)

  // ====== 场景5: 高风险条款未关闭禁止归档 ======
  console.log('\n[场景5] 高风险条款未关闭禁止归档')

  const ticketHighRisk = ticketService.createTicket({
    contract_name: '测试合同-高风险未关闭',
    contract_amount: 700000,
    party_a: '甲方公司',
    party_b: '乙方公司',
    contract_type: '采购合同',
    clauses: [
      { clause_title: '第一条', clause_content: '高风险条款', is_required: true },
      { clause_title: '第二条', clause_content: '普通条款', is_required: true },
      { clause_title: '第三条', clause_content: '普通条款2', is_required: true },
    ],
  }) as AnyRecord
  const highRiskTicketId = ticketHighRisk.id as string
  ticketService.assignTicket(highRiskTicketId, '张法务')
  const highRiskClauses = clauseService.getClauses(highRiskTicketId, {}) as AnyRecord[]

  // 将第一条设为高风险，但状态不是"已关闭"
  clauseService.updateClause(highRiskTicketId, highRiskClauses[0].id as string, {
    risk_level: '高',
    review_opinion: '存在重大风险，需要修改',
    responsible_party: '张法务',
    clause_status: '已修改',
    reviewer: '张法务',
  })
  clauseService.updateClause(highRiskTicketId, highRiskClauses[1].id as string, {
    risk_level: '低',
    review_opinion: '无问题',
    responsible_party: '张法务',
    clause_status: '已确认',
    reviewer: '张法务',
  })
  clauseService.updateClause(highRiskTicketId, highRiskClauses[2].id as string, {
    risk_level: '低',
    review_opinion: '无问题',
    responsible_party: '张法务',
    clause_status: '已确认',
    reviewer: '张法务',
  })

  // 提交到待确认状态
  ticketService.submitTicket(highRiskTicketId, '测试人员')

  // 尝试归档，应该被拒绝（有高风险条款状态是"已修改"而非"已关闭"）
  assertThrows(
    () => ticketService.archiveTicket(highRiskTicketId),
    '高风险条款未关闭时归档应拒绝',
    '高风险条款未关闭',
  )

  // 将高风险条款关闭（注意：提交后版本升级，条款id会变，需要重新获取）
  const highRiskClausesV2 = clauseService.getClauses(highRiskTicketId, {}) as AnyRecord[]
  clauseService.updateClause(highRiskTicketId, highRiskClausesV2[0].id as string, {
    risk_level: '高',
    review_opinion: '已与对方协商修改完毕',
    responsible_party: '张法务',
    clause_status: '已关闭',
    reviewer: '张法务',
  })

  // 更新条款后状态会变成"审阅中"，需要重新提交
  ticketService.submitTicket(highRiskTicketId, '测试人员')
  const archived = ticketService.archiveTicket(highRiskTicketId) as AnyRecord
  assert(archived.status === '已归档', '高风险条款关闭后可以归档', `expected 已归档, got ${archived.status}`)

  // ====== 场景6: 归档后禁止修改 ======
  console.log('\n[场景6] 归档后禁止修改')

  assertThrows(
    () => ticketService.assignTicket(highRiskTicketId, '新法务'),
    '已归档合同分配法务应拒绝',
    '已归档',
  )

  assertThrows(
    () => ticketService.returnTicket(highRiskTicketId, '测试原因', '测试'),
    '已归档合同退回应拒绝',
    '已归档',
  )

  assertThrows(
    () => ticketService.submitTicket(highRiskTicketId, '测试'),
    '已归档合同提交应拒绝',
    '已归档',
  )

  const archivedFirstClause = clauseService.getClauses(highRiskTicketId, {})[0] as AnyRecord
  assertThrows(
    () =>
      clauseService.updateClause(highRiskTicketId, archivedFirstClause.id as string, {
        risk_level: '中',
        review_opinion: '尝试修改',
        responsible_party: '测试',
        clause_status: '已修改',
        reviewer: '测试',
      }),
    '已归档合同修改条款应拒绝',
    '已归档',
  )

  // ====== 场景7: 导出报告与详情一致 ======
  console.log('\n[场景7] 导出报告与详情一致')

  const reportData = reportService.getReportData(highRiskTicketId) as AnyRecord
  const exportResult = reportService.exportReport(highRiskTicketId, 'json') as AnyRecord

  // 检查文件是否存在
  const filePath = exportResult.file_path as string
  assert(fs.existsSync(filePath), '导出文件已创建', `File not found: ${filePath}`)

  // 读取文件并对比
  const fileContent = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as AnyRecord
  const reportTicket = reportData.ticket as AnyRecord
  assert(fileContent.ticket.id === reportTicket.id, '报告中合同ID与详情一致', `expected ${reportTicket.id}, got ${fileContent.ticket.id}`)
  assert(fileContent.ticket.contract_name === reportTicket.contract_name, '报告中合同名称与详情一致', 'contract_name mismatch')
  assert((fileContent.clauses as unknown[]).length === (reportData.clauses as unknown[]).length, '报告中条款数量与详情一致', 'clauses length mismatch')
  assert(
    JSON.stringify(fileContent.risk_summary) === JSON.stringify(reportData.risk_summary),
    '报告中风险摘要与详情一致',
    'risk_summary mismatch',
  )

  // ====== 场景8: 重启后导出索引复查 ======
  console.log('\n[场景8] 重启后导出索引复查')

  // 检查导出文件在磁盘上存在
  const exportFilesBefore = fs.readdirSync(exportsDir).filter((f) => f.endsWith('.json'))
  assert(exportFilesBefore.length > 0, '导出目录存在导出文件', `No export files found in ${exportsDir}`)

  // 导出索引记录在数据库中 - 查询dashboard统计
  const stats = dashboardService.getDashboardStats() as AnyRecord
  assert(typeof (stats.high_risk_unclosed as number) === 'number', '数据库查询正常（高风险未关闭字段存在）', 'high_risk_unclosed is not a number')

  // 再次读取同一份报告，验证数据一致性（模拟重启后查询）
  const reportDataAfter = reportService.getReportData(highRiskTicketId) as AnyRecord
  const clausesAfter = clauseService.getClauses(highRiskTicketId, {}) as AnyRecord[]
  assert((reportDataAfter.ticket as AnyRecord).status === '已归档', '重启后合同状态保持已归档', `expected 已归档, got ${(reportDataAfter.ticket as AnyRecord).status}`)
  assert(clausesAfter.length === (reportDataAfter.clauses as unknown[]).length, '重启后条款数量与报告一致', 'clauses length mismatch')

  // 导出文件在磁盘上仍然存在
  const exportFilesAfter = fs.readdirSync(exportsDir).filter((f) => f.endsWith('.json'))
  assert(exportFilesAfter.length >= exportFilesBefore.length, '重启后导出文件仍在磁盘上', 'Export files missing after re-query')

  // ====== 场景9: 工单操作时间线 ======
  console.log('\n[场景9] 工单操作时间线')

  const timelineTicket = ticketService.createTicket({
    contract_name: '测试合同-时间线',
    contract_amount: 300000,
    party_a: '甲方公司',
    party_b: '乙方公司',
    contract_type: '服务合同',
    clauses: [{ clause_title: '第一条', clause_content: '必审条款', is_required: true }],
  }) as AnyRecord
  const timelineTicketId = timelineTicket.id as string

  // 分配 -> 记录"分配"事件
  ticketService.assignTicket(timelineTicketId, '赵法务')

  // 必审条款未审阅，提交失败 -> 不得留下事件
  assertThrows(() => ticketService.submitTicket(timelineTicketId, '测试人员'), '时间线：必审未完成提交失败', '必审条款未审阅')
  let events = eventService.getTicketEvents(timelineTicketId) as AnyRecord[]
  assert(events.length === 1 && events[0].event_type === '分配', '时间线：失败的提交不留下事件', `expected 1 event, got ${events.length}`)

  // 条款审阅修改（高风险未关闭状态）-> 记录"条款审阅"事件
  const timelineClause = (clauseService.getClauses(timelineTicketId, {}) as AnyRecord[])[0]
  clauseService.updateClause(timelineTicketId, timelineClause.id as string, {
    risk_level: '高',
    review_opinion: '存在风险',
    responsible_party: '赵法务',
    clause_status: '已确认',
    reviewer: '赵法务',
  })

  // 提交成功 -> 记录"提交"事件，含版本
  ticketService.submitTicket(timelineTicketId, '测试人员')

  // 高风险未关闭，归档失败 -> 不得留下事件
  assertThrows(() => ticketService.archiveTicket(timelineTicketId), '时间线：高风险未关闭归档失败', '高风险条款未关闭')
  events = eventService.getTicketEvents(timelineTicketId) as AnyRecord[]
  assert(events.length === 3, '时间线：失败的归档不留下事件', `expected 3 events, got ${events.length}`)

  // 退回 -> 记录"退回"事件，含原因
  ticketService.returnTicket(timelineTicketId, '风险条款需补充说明', '王法务')

  // 退回后未修改直接提交失败 -> 不得留下事件
  assertThrows(() => ticketService.submitTicket(timelineTicketId, '测试人员'), '时间线：退回后未修改提交失败', '退回后未做任何修改')
  events = eventService.getTicketEvents(timelineTicketId) as AnyRecord[]
  assert(events.length === 4, '时间线：退回后未修改提交失败不留下事件', `expected 4 events, got ${events.length}`)

  // 修改条款（关闭高风险）-> 提交 -> 归档
  const timelineClauseV2 = (clauseService.getClauses(timelineTicketId, {}) as AnyRecord[])[0]
  clauseService.updateClause(timelineTicketId, timelineClauseV2.id as string, {
    risk_level: '高',
    review_opinion: '已协商解决',
    responsible_party: '赵法务',
    clause_status: '已关闭',
    reviewer: '赵法务',
  })
  ticketService.submitTicket(timelineTicketId, '测试人员')
  ticketService.archiveTicket(timelineTicketId)

  // 归档后禁止继续修改 -> 不得留下事件
  assertThrows(() => ticketService.assignTicket(timelineTicketId, '新法务'), '时间线：归档后分配失败', '已归档')
  assertThrows(() => ticketService.returnTicket(timelineTicketId, '原因', '测试'), '时间线：归档后退回失败', '已归档')
  assertThrows(() => ticketService.submitTicket(timelineTicketId, '测试'), '时间线：归档后提交失败', '已归档')
  const archivedClause = (clauseService.getClauses(timelineTicketId, {}) as AnyRecord[])[0]
  assertThrows(
    () =>
      clauseService.updateClause(timelineTicketId, archivedClause.id as string, {
        risk_level: '低',
        review_opinion: '尝试修改',
        responsible_party: '测试',
        clause_status: '已修改',
        reviewer: '测试',
      }),
    '时间线：归档后修改条款失败',
    '已归档',
  )

  events = eventService.getTicketEvents(timelineTicketId) as AnyRecord[]
  const eventTypes = events.map((e) => e.event_type)
  const expectedTypes = ['分配', '条款审阅', '提交', '退回', '条款审阅', '提交', '归档']
  assert(
    JSON.stringify(eventTypes) === JSON.stringify(expectedTypes),
    '时间线：事件按时间顺序完整记录',
    `expected ${JSON.stringify(expectedTypes)}, got ${JSON.stringify(eventTypes)}`,
  )

  const occurredAts = events.map((e) => e.occurred_at as string)
  const isTimeOrdered = occurredAts.every((t, i) => i === 0 || occurredAts[i - 1] <= t)
  assert(isTimeOrdered, '时间线：发生时间单调递增', `occurred_at not ordered: ${occurredAts.join(',')}`)

  const firstSubmit = events.find((e) => e.event_type === '提交')!
  assert(firstSubmit.detail === '提交第2版', '时间线：提交事件包含对应版本', `expected 提交第2版, got ${firstSubmit.detail}`)
  const returnEvent = events.find((e) => e.event_type === '退回')!
  assert(returnEvent.detail === '风险条款需补充说明', '时间线：退回事件包含原因', `expected 风险条款需补充说明, got ${returnEvent.detail}`)
  assert(
    events.every((e) => e.ticket_id === timelineTicketId && e.operator && e.occurred_at && e.from_status && e.to_status),
    '时间线：事件包含工单编号/操作者/时间/前后状态',
    'event fields incomplete',
  )

  // 模拟服务重启：用全新连接读取同一数据库文件
  const dbFilePath = path.resolve(__dirname, '..', 'data', 'contract-review.db')
  const reopenedDb = new Database(dbFilePath, { readonly: true })
  const eventsAfterRestart = reopenedDb
    .prepare('SELECT * FROM ticket_events WHERE ticket_id = ? ORDER BY occurred_at ASC, rowid ASC')
    .all(timelineTicketId) as AnyRecord[]
  reopenedDb.close()
  assert(
    eventsAfterRestart.length === events.length && eventsAfterRestart[3].detail === '风险条款需补充说明',
    '时间线：服务重启后事件记录仍可查询',
    `expected ${events.length} events after restart, got ${eventsAfterRestart.length}`,
  )

  // ====== 汇总 ======
  const passed = results.filter((r) => r.passed).length
  const total = results.length
  const failed = total - passed

  console.log('\n============================================================')
  console.log(`验收结果: ${passed}/${total} 通过`)
  if (failed > 0) {
    console.log(`失败用例 (${failed}):`)
    results
      .filter((r) => !r.passed)
      .forEach((r) => {
        console.log(`  - ${r.name}: ${r.error}`)
      })
    console.log('============================================================\n')
    process.exit(1)
  } else {
    console.log('所有验收用例通过 ✓')
    console.log('============================================================\n')
    process.exit(0)
  }
}

main().catch((e) => {
  console.error('\n验收测试执行失败:', e)
  process.exit(1)
})
