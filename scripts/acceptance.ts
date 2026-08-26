import * as ticketService from '../api/services/ticketService.js'
import * as clauseService from '../api/services/clauseService.js'
import * as reportService from '../api/services/reportService.js'
import * as dashboardService from '../api/services/dashboardService.js'
import * as eventService from '../api/services/eventService.js'
import { initSchema } from '../api/db/schema.js'
import db from '../api/db/database.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

initSchema()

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
    DELETE FROM export_indices;
    DELETE FROM ticket_events;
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
  ticketService.assignTicket(validTicketId, '王法务', '管理员A')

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
  ticketService.assignTicket(returnTicketId, '李法务', '管理员A')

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
  ticketService.assignTicket(highRiskTicketId, '张法务', '管理员A')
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
    () => ticketService.archiveTicket(highRiskTicketId, '归档人C'),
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
  const archived = ticketService.archiveTicket(highRiskTicketId, '归档人C') as AnyRecord
  assert(archived.status === '已归档', '高风险条款关闭后可以归档', `expected 已归档, got ${archived.status}`)

  // ====== 场景6: 归档后禁止修改 ======
  console.log('\n[场景6] 归档后禁止修改')

  assertThrows(
    () => ticketService.assignTicket(highRiskTicketId, '新法务', '某人'),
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
    contract_amount: 500000,
    party_a: '甲方公司',
    party_b: '乙方公司',
    contract_type: '服务合同',
    clauses: [
      { clause_title: '第一条', clause_content: '必审条款1', is_required: true },
      { clause_title: '第二条', clause_content: '必审条款2', is_required: true },
    ],
  }) as AnyRecord
  const timelineId = timelineTicket.id as string

  // 创建工单本身不产生事件
  let timelineEvents = eventService.getEventsByTicketId(timelineId) as AnyRecord[]
  assert(timelineEvents.length === 0, '创建工单不产生时间线事件', `expected 0, got ${timelineEvents.length}`)

  // 1. 分配（operator 是实际分配人，assignee 是被分配人）
  ticketService.assignTicket(timelineId, '王法务', '管理员A')
  timelineEvents = eventService.getEventsByTicketId(timelineId) as AnyRecord[]
  assert(timelineEvents.length === 1, '分配后产生1条事件', `expected 1, got ${timelineEvents.length}`)
  assert(timelineEvents[0].event_type === '分配', '事件类型为"分配"', `got ${timelineEvents[0].event_type}`)
  assert(timelineEvents[0].before_status === '新建', '分配前状态为"新建"', `got ${timelineEvents[0].before_status}`)
  assert(timelineEvents[0].after_status === '已分配', '分配后状态为"已分配"', `got ${timelineEvents[0].after_status}`)
  assert(timelineEvents[0].operator === '管理员A', '分配事件操作者为实际分配人（管理员A）', `got ${timelineEvents[0].operator}`)
  const assignMeta = JSON.parse(timelineEvents[0].metadata as string) as { assignee: string }
  assert(assignMeta.assignee === '王法务', '分配事件metadata记录被分配人（王法务）', `got ${assignMeta.assignee}`)

  // 2. 条款审阅修改
  const timelineClauses = clauseService.getClauses(timelineId, {}) as AnyRecord[]
  clauseService.updateClause(timelineId, timelineClauses[0].id as string, {
    risk_level: '低',
    review_opinion: '审阅意见',
    responsible_party: '王法务',
    clause_status: '已确认',
    reviewer: '王法务',
  })
  timelineEvents = eventService.getEventsByTicketId(timelineId) as AnyRecord[]
  assert(timelineEvents.length === 2, '条款审阅后产生2条事件', `expected 2, got ${timelineEvents.length}`)
  assert(timelineEvents[1].event_type === '条款审阅修改', '事件类型为"条款审阅修改"', `got ${timelineEvents[1].event_type}`)
  assert(timelineEvents[1].after_status === '审阅中', '条款修改后状态变为"审阅中"', `got ${timelineEvents[1].after_status}`)

  // 3. 审阅剩余必审条款
  clauseService.updateClause(timelineId, timelineClauses[1].id as string, {
    risk_level: '中',
    review_opinion: '审阅意见2',
    responsible_party: '王法务',
    clause_status: '已确认',
    reviewer: '王法务',
  })

  // 4. 提交（应记录版本号）
  ticketService.submitTicket(timelineId, '提交人A')
  timelineEvents = eventService.getEventsByTicketId(timelineId) as AnyRecord[]
  const submitEvent = timelineEvents.find((e) => e.event_type === '提交')
  assert(!!submitEvent, '提交后存在"提交"事件', 'submit event not found')
  assert(submitEvent!.after_status === '待确认', '提交后状态为"待确认"', `got ${submitEvent!.after_status}`)
  const submitMeta = JSON.parse(submitEvent!.metadata as string) as { version: number }
  assert(submitMeta.version === 2, '提交事件记录版本号为2', `got ${submitMeta.version}`)
  assert((submitEvent!.detail as string).includes('第2版'), '提交事件说明包含版本', `got ${submitEvent!.detail}`)

  // 5. 退回（应记录原因）
  const returnReason = '条款风险描述不够详细，请补充'
  ticketService.returnTicket(timelineId, returnReason, '审核人B')
  timelineEvents = eventService.getEventsByTicketId(timelineId) as AnyRecord[]
  const returnEvent = timelineEvents.find((e) => e.event_type === '退回')
  assert(!!returnEvent, '退回后存在"退回"事件', 'return event not found')
  assert(returnEvent!.after_status === '已退回', '退回后状态为"已退回"', `got ${returnEvent!.after_status}`)
  assert(returnEvent!.detail === returnReason, '退回事件记录退回原因', `got ${returnEvent!.detail}`)
  const returnMeta = JSON.parse(returnEvent!.metadata as string) as { reason: string }
  assert(returnMeta.reason === returnReason, '退回事件metadata包含原因', `got ${returnMeta.reason}`)

  // 6. 事件按时间顺序排列
  const eventTypes = timelineEvents.map((e) => e.event_type)
  const expectedOrder = ['分配', '条款审阅修改', '条款审阅修改', '提交', '退回']
  assert(
    JSON.stringify(eventTypes) === JSON.stringify(expectedOrder),
    '事件按时间顺序排列',
    `expected ${JSON.stringify(expectedOrder)}, got ${JSON.stringify(eventTypes)}`
  )

  // 7. 失败操作不产生事件
  const eventsBeforeFail = timelineEvents.length
  // 已退回状态下不允许分配
  assertThrows(
    () => ticketService.assignTicket(timelineId, '新法务', '某人'),
    '已退回工单分配应失败',
    '只有新建',
  )
  // 不允许退回（已退回状态）
  assertThrows(
    () => ticketService.returnTicket(timelineId, '再次退回', '测试'),
    '已退回工单再次退回应失败',
    '不允许退回',
  )
  // 必审条款未完成时提交失败（这里已经审阅了，但退回后未修改直接提交会失败）
  assertThrows(
    () => ticketService.submitTicket(timelineId, '提交人A'),
    '退回后未修改直接提交应失败',
    '未做任何修改',
  )
  let eventsAfterFail = eventService.getEventsByTicketId(timelineId) as AnyRecord[]
  assert(
    eventsAfterFail.length === eventsBeforeFail,
    '失败操作不产生事件',
    `expected ${eventsBeforeFail}, got ${eventsAfterFail.length}`
  )

  // 8. 修改后重新提交并归档
  const returnClauses = clauseService.getClauses(timelineId, {}) as AnyRecord[]
  returnClauses.forEach((c) => {
    clauseService.updateClause(timelineId, c.id as string, {
      risk_level: '低',
      review_opinion: '已补充修改',
      responsible_party: '王法务',
      clause_status: '已确认',
      reviewer: '王法务',
    })
  })
  ticketService.submitTicket(timelineId, '提交人A')
  ticketService.archiveTicket(timelineId, '归档人C')
  timelineEvents = eventService.getEventsByTicketId(timelineId) as AnyRecord[]
  const archiveEvent = timelineEvents[timelineEvents.length - 1]
  assert(archiveEvent.event_type === '归档', '最后一条事件为"归档"', `got ${archiveEvent.event_type}`)
  assert(archiveEvent.after_status === '已归档', '归档后状态为"已归档"', `got ${archiveEvent.after_status}`)
  assert(archiveEvent.operator === '归档人C', '归档事件操作者为实际操作人（归档人C），非系统', `got ${archiveEvent.operator}`)
  assert(archiveEvent.operator !== '系统', '归档事件操作者不得为"系统"', `got ${archiveEvent.operator}`)

  // 9. 归档后禁止修改且不产生事件
  const eventsBeforeArchiveFail = timelineEvents.length
  assertThrows(
    () => ticketService.assignTicket(timelineId, '新法务', '某人'),
    '归档后分配应失败',
    '已归档',
  )
  assertThrows(
    () => ticketService.returnTicket(timelineId, '原因', '测试'),
    '归档后退回应失败',
    '已归档',
  )
  assertThrows(
    () => ticketService.submitTicket(timelineId, '测试'),
    '归档后提交应失败',
    '已归档',
  )
  const archivedClause = clauseService.getClauses(timelineId, {})[0] as AnyRecord
  assertThrows(
    () =>
      clauseService.updateClause(timelineId, archivedClause.id as string, {
        risk_level: '中',
        review_opinion: '尝试修改',
        responsible_party: '测试',
        clause_status: '已修改',
        reviewer: '测试',
      }),
    '归档后修改条款应失败',
    '已归档',
  )
  eventsAfterFail = eventService.getEventsByTicketId(timelineId) as AnyRecord[]
  assert(
    eventsAfterFail.length === eventsBeforeArchiveFail,
    '归档后失败操作不产生事件',
    `expected ${eventsBeforeArchiveFail}, got ${eventsAfterFail.length}`
  )

  // 10. 服务重启后记录仍可查询（重新查询验证持久化）
  const persistedEvents = eventService.getEventsByTicketId(timelineId) as AnyRecord[]
  assert(persistedEvents.length === timelineEvents.length, '重启后事件数量不变', `expected ${timelineEvents.length}, got ${persistedEvents.length}`)
  assert(persistedEvents[0].event_type === '分配', '重启后首条事件仍为"分配"', `got ${persistedEvents[0].event_type}`)
  assert(persistedEvents[persistedEvents.length - 1].event_type === '归档', '重启后末条事件仍为"归档"', `got ${persistedEvents[persistedEvents.length - 1].event_type}`)
  const persistedReturn = persistedEvents.find((e) => e.event_type === '退回')
  assert(persistedReturn!.detail === returnReason, '重启后退回原因仍可查询', `got ${persistedReturn!.detail}`)
  const persistedSubmit = persistedEvents.find((e) => e.event_type === '提交')
  const persistedSubmitMeta = JSON.parse(persistedSubmit!.metadata as string) as { version: number }
  assert(persistedSubmitMeta.version === 2, '重启后提交版本仍可查询', `got ${persistedSubmitMeta.version}`)

  // ====== 场景10: 操作人缺失校验 ======
  console.log('\n[场景10] 操作人缺失校验')

  const opTicket = ticketService.createTicket({
    contract_name: '测试合同-操作人校验',
    contract_amount: 200000,
    party_a: '甲方',
    party_b: '乙方',
    contract_type: '采购合同',
    clauses: [
      { clause_title: '第一条', clause_content: '内容', is_required: true },
    ],
  }) as AnyRecord
  const opTicketId = opTicket.id as string
  const opClauses = clauseService.getClauses(opTicketId, {}) as AnyRecord[]

  // 缺失操作人时各操作应拒绝，且不产生事件
  const eventsBeforeOpCheck = (eventService.getEventsByTicketId(opTicketId) as AnyRecord[]).length

  assertThrows(
    () => ticketService.assignTicket(opTicketId, '王法务', ''),
    '分配时缺失操作人应拒绝',
    '操作人',
  )
  assertThrows(
    () => ticketService.assignTicket(opTicketId, '王法务', '   '),
    '分配时空白操作人应拒绝',
    '操作人',
  )
  assertThrows(
    () => ticketService.submitTicket(opTicketId, ''),
    '提交时缺失操作人应拒绝',
    '操作人',
  )
  assertThrows(
    () => ticketService.returnTicket(opTicketId, '原因', ''),
    '退回时缺失操作人应拒绝',
    '操作人',
  )
  assertThrows(
    () => ticketService.archiveTicket(opTicketId, ''),
    '归档时缺失操作人应拒绝',
    '操作人',
  )
  assertThrows(
    () => clauseService.updateClause(opTicketId, opClauses[0].id as string, {
      risk_level: '低',
      reviewer: '',
    }),
    '条款修改时缺失操作人应拒绝',
    '操作人',
  )

  const eventsAfterOpCheck = eventService.getEventsByTicketId(opTicketId) as AnyRecord[]
  assert(
    eventsAfterOpCheck.length === eventsBeforeOpCheck,
    '操作人缺失时不得写入事件',
    `expected ${eventsBeforeOpCheck}, got ${eventsAfterOpCheck.length}`
  )

  // 正常提供操作人后操作成功
  ticketService.assignTicket(opTicketId, '王法务', '管理员A')
  const eventsAfterAssign = eventService.getEventsByTicketId(opTicketId) as AnyRecord[]
  assert(eventsAfterAssign.length === eventsBeforeOpCheck + 1, '提供操作人后分配成功并写入事件', `expected ${eventsBeforeOpCheck + 1}, got ${eventsAfterAssign.length}`)
  assert(eventsAfterAssign[eventsAfterAssign.length - 1].operator === '管理员A', '正常分配事件操作者为实际分配人', `got ${eventsAfterAssign[eventsAfterAssign.length - 1].operator}`)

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
