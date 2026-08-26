import * as ticketService from '../api/services/ticketService.js'
import * as clauseService from '../api/services/clauseService.js'
import * as reportService from '../api/services/reportService.js'
import * as dashboardService from '../api/services/dashboardService.js'
import * as eventService from '../api/services/eventService.js'
import '../api/db/schema.js'
import db from '../api/db/database.js'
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
  ticketService.assignTicket(validTicketId, '王法务', '主管A')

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
  ticketService.assignTicket(returnTicketId, '李法务', '主管A')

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
  ticketService.assignTicket(highRiskTicketId, '张法务', '主管B')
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
    () => ticketService.archiveTicket(highRiskTicketId, '主管B'),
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
  const archived = ticketService.archiveTicket(highRiskTicketId, '主管B') as AnyRecord
  assert(archived.status === '已归档', '高风险条款关闭后可以归档', `expected 已归档, got ${archived.status}`)

  // ====== 场景6: 归档后禁止修改 ======
  console.log('\n[场景6] 归档后禁止修改')

  assertThrows(
    () => ticketService.assignTicket(highRiskTicketId, '新法务', '主管B'),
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

  // ====== 场景9: 工单操作时间线事件顺序与内容 ======
  console.log('\n[场景9] 工单操作时间线事件顺序与内容')

  const timelineTicket = ticketService.createTicket({
    contract_name: '测试合同-时间线',
    contract_amount: 880000,
    party_a: '甲方公司',
    party_b: '乙方公司',
    contract_type: '服务合同',
    clauses: [
      { clause_title: '第一条', clause_content: '必审条款1', is_required: true },
      { clause_title: '第二条', clause_content: '必审条款2', is_required: true },
      { clause_title: '第三条', clause_content: '必审条款3', is_required: true },
    ],
  }) as AnyRecord
  const timelineTicketId = timelineTicket.id as string

  // 分配（操作者是分配人"钱经理"，而非被分配的审阅人"赵法务"）
  ticketService.assignTicket(timelineTicketId, '赵法务', '钱经理')

  // 审阅修改所有必审条款
  const timelineClauses = clauseService.getClauses(timelineTicketId, {}) as AnyRecord[]
  timelineClauses.forEach((c) => {
    clauseService.updateClause(timelineTicketId, c.id as string, {
      risk_level: '低',
      review_opinion: '首次审阅意见',
      responsible_party: '赵法务',
      clause_status: '已确认',
      reviewer: '赵法务',
    })
  })

  // 提交（版本变为2）
  ticketService.submitTicket(timelineTicketId, '赵法务')

  // 退回
  ticketService.returnTicket(timelineTicketId, '需补充违约责任条款', '钱经理')

  const eventsAfterReturn = eventService.getTicketEvents(timelineTicketId) as AnyRecord[]

  // 事件顺序：分配 -> 条款审阅修改 x3 -> 提交 -> 退回
  const eventTypes = eventsAfterReturn.map((e) => e.event_type as string)
  const expectedOrder = ['分配', '条款审阅修改', '条款审阅修改', '条款审阅修改', '提交', '退回']
  assert(
    JSON.stringify(eventTypes) === JSON.stringify(expectedOrder),
    '事件按时间顺序记录（分配→修改→提交→退回）',
    `expected ${JSON.stringify(expectedOrder)}, got ${JSON.stringify(eventTypes)}`,
  )

  // 发生时间单调不减
  let isMonotonic = true
  for (let i = 1; i < eventsAfterReturn.length; i++) {
    if ((eventsAfterReturn[i].occurred_at as string) < (eventsAfterReturn[i - 1].occurred_at as string)) {
      isMonotonic = false
      break
    }
  }
  assert(isMonotonic, '事件发生时间单调不减', 'events are not ordered by occurred_at')

  // 退回事件携带原因
  const returnEvent = eventsAfterReturn.find((e) => e.event_type === '退回')!
  assert(
    typeof returnEvent.detail === 'string' && (returnEvent.detail as string).includes('需补充违约责任条款'),
    '退回事件记录退回原因',
    `return event detail missing reason: ${returnEvent?.detail}`,
  )

  // 提交事件携带版本号
  const submitEvent = eventsAfterReturn.find((e) => e.event_type === '提交')!
  assert(submitEvent.version === 2, '提交事件记录对应版本(v2)', `expected version 2, got ${submitEvent?.version}`)

  // 分配事件记录状态变化
  const assignEvent = eventsAfterReturn.find((e) => e.event_type === '分配')!
  assert(
    assignEvent.from_status === '新建' && assignEvent.to_status === '已分配',
    '分配事件记录状态变化(新建→已分配)',
    `expected 新建→已分配, got ${assignEvent?.from_status}→${assignEvent?.to_status}`,
  )

  // 分配事件的操作者是实际执行人(钱经理)，而非被分配的审阅人(赵法务)
  assert(
    assignEvent.operator === '钱经理',
    '分配事件的操作者是实际执行人而非被分配人',
    `expected 钱经理, got ${assignEvent?.operator}`,
  )
  assert(
    assignEvent.operator !== '赵法务',
    '分配事件的操作者不等于被分配的审阅人',
    `operator should not be the assignee, got ${assignEvent?.operator}`,
  )
  assert(
    typeof assignEvent.detail === 'string' &&
      (assignEvent.detail as string).includes('钱经理') &&
      (assignEvent.detail as string).includes('赵法务'),
    '分配事件说明同时包含操作者与被分配人',
    `assign detail incomplete: ${assignEvent?.detail}`,
  )

  // 提交事件的操作者正确
  assert(submitEvent.operator === '赵法务', '提交事件记录实际提交人', `expected 赵法务, got ${submitEvent?.operator}`)

  // 退回事件的操作者正确
  assert(returnEvent.operator === '钱经理', '退回事件记录实际退回人', `expected 钱经理, got ${returnEvent?.operator}`)

  // ====== 场景10: 失败操作不留下事件 ======
  console.log('\n[场景10] 失败操作不留下事件')

  const failTicket = ticketService.createTicket({
    contract_name: '测试合同-失败无事件',
    contract_amount: 500000,
    party_a: '甲方公司',
    party_b: '乙方公司',
    contract_type: '采购合同',
    clauses: [
      { clause_title: '第一条', clause_content: '必审条款1', is_required: true },
      { clause_title: '第二条', clause_content: '必审条款2', is_required: true },
    ],
  }) as AnyRecord
  const failTicketId = failTicket.id as string
  ticketService.assignTicket(failTicketId, '孙法务', '主管C')

  const eventsBeforeFail = (eventService.getTicketEvents(failTicketId) as AnyRecord[]).length

  // 必审条款未完成时提交，应失败且不产生事件
  assertThrows(
    () => ticketService.submitTicket(failTicketId, '孙法务'),
    '必审条款未完成提交应失败',
    '必审条款未审阅',
  )
  const eventsAfterFailedSubmit = (eventService.getTicketEvents(failTicketId) as AnyRecord[]).length
  assert(eventsAfterFailedSubmit === eventsBeforeFail, '失败的提交操作不产生事件', `expected ${eventsBeforeFail}, got ${eventsAfterFailedSubmit}`)

  // 状态不允许的退回（新建工单直接退回）
  const failTicket2 = ticketService.createTicket({
    contract_name: '测试合同-状态不允许',
    contract_amount: 300000,
    party_a: '甲方公司',
    party_b: '乙方公司',
    contract_type: '其他',
    clauses: [{ clause_title: '第一条', clause_content: '条款', is_required: true }],
  }) as AnyRecord
  const failTicket2Id = failTicket2.id as string
  assertThrows(
    () => ticketService.returnTicket(failTicket2Id, '随便退回', '测试'),
    '新建状态退回应失败',
    '不允许退回',
  )
  const failTicket2Events = (eventService.getTicketEvents(failTicket2Id) as AnyRecord[]).length
  assert(failTicket2Events === 0, '状态不允许的退回操作不产生事件', `expected 0, got ${failTicket2Events}`)

  // ====== 场景11: 归档成功记录事件且归档后禁止继续修改 ======
  console.log('\n[场景11] 归档成功记录事件且归档后禁止继续修改')

  // 复用场景5已归档的工单
  const archivedEvents = eventService.getTicketEvents(highRiskTicketId) as AnyRecord[]
  const archiveEvent = archivedEvents.find((e) => e.event_type === '归档' && e.to_status === '已归档')
  assert(!!archiveEvent, '归档成功记录归档事件', 'archive event not found')

  // 归档事件的操作者是实际执行人(主管B)，而非固定的"系统"
  assert(archiveEvent!.operator === '主管B', '归档事件的操作者是实际执行人而非"系统"', `expected 主管B, got ${archiveEvent?.operator}`)
  assert(archiveEvent!.operator !== '系统', '归档事件的操作者不是硬编码的"系统"', `operator should not be 系统, got ${archiveEvent?.operator}`)
  assert(
    archiveEvent!.from_status === '待确认' && archiveEvent!.to_status === '已归档',
    '归档事件记录状态变化(待确认→已归档)',
    `expected 待确认→已归档, got ${archiveEvent?.from_status}→${archiveEvent?.to_status}`,
  )
  assert(
    typeof archiveEvent!.detail === 'string' && (archiveEvent!.detail as string).includes('主管B'),
    '归档事件说明包含操作者',
    `archive detail missing operator: ${archiveEvent?.detail}`,
  )

  const archivedEventCountBefore = archivedEvents.length
  // 归档后尝试修改条款应失败，且不产生新事件
  const archivedClause = clauseService.getClauses(highRiskTicketId, {})[0] as AnyRecord
  assertThrows(
    () =>
      clauseService.updateClause(highRiskTicketId, archivedClause.id as string, {
        review_opinion: '归档后尝试修改',
        reviewer: '测试',
      }),
    '归档后修改条款应失败',
    '已归档',
  )
  const archivedEventCountAfter = (eventService.getTicketEvents(highRiskTicketId) as AnyRecord[]).length
  assert(archivedEventCountAfter === archivedEventCountBefore, '归档后失败的修改不产生事件', `expected ${archivedEventCountBefore}, got ${archivedEventCountAfter}`)

  // ====== 场景12: 服务重启后事件记录仍可查询 ======
  console.log('\n[场景12] 服务重启后事件记录仍可查询')

  // 使用全新只读连接模拟服务重启后重新读取数据库
  const { default: Database } = await import('better-sqlite3')
  const dbFilePath = path.resolve(__dirname, '..', 'data', 'contract-review.db')
  const freshDb = new Database(dbFilePath, { readonly: true })
  const persistedEvents = freshDb
    .prepare('SELECT * FROM ticket_events WHERE ticket_id = ? ORDER BY occurred_at ASC, rowid ASC')
    .all(timelineTicketId) as AnyRecord[]
  freshDb.close()

  assert(persistedEvents.length === eventsAfterReturn.length, '重启后事件数量一致', `expected ${eventsAfterReturn.length}, got ${persistedEvents.length}`)
  const persistedTypes = persistedEvents.map((e) => e.event_type as string)
  assert(
    JSON.stringify(persistedTypes) === JSON.stringify(expectedOrder),
    '重启后事件顺序与内容保持一致',
    `expected ${JSON.stringify(expectedOrder)}, got ${JSON.stringify(persistedTypes)}`,
  )

  // ====== 场景13: 缺少操作人时分配/归档被拒绝且不留事件 ======
  console.log('\n[场景13] 缺少操作人时分配/归档被拒绝且不留事件')

  const opTicket = ticketService.createTicket({
    contract_name: '测试合同-操作人校验',
    contract_amount: 260000,
    party_a: '甲方公司',
    party_b: '乙方公司',
    contract_type: '采购合同',
    clauses: [
      { clause_title: '第一条', clause_content: '必审条款1', is_required: true },
      { clause_title: '第二条', clause_content: '必审条款2', is_required: true },
    ],
  }) as AnyRecord
  const opTicketId = opTicket.id as string

  // 分配时缺少操作人应被拒绝
  assertThrows(
    () => ticketService.assignTicket(opTicketId, '周法务', ''),
    '分配缺少操作人应拒绝',
    '缺少操作人',
  )
  assertThrows(
    () => ticketService.assignTicket(opTicketId, '周法务', '   '),
    '分配操作人为空白应拒绝',
    '缺少操作人',
  )
  assert(
    (eventService.getTicketEvents(opTicketId) as AnyRecord[]).length === 0,
    '缺少操作人的分配不产生事件',
    'unexpected events after rejected assign',
  )

  // 正常分配（带操作人）后推进到待确认，再验证归档的操作人校验
  ticketService.assignTicket(opTicketId, '周法务', '主管D')
  const opClauses = clauseService.getClauses(opTicketId, {}) as AnyRecord[]
  opClauses.forEach((c) => {
    clauseService.updateClause(opTicketId, c.id as string, {
      risk_level: '低',
      review_opinion: '审阅意见',
      responsible_party: '周法务',
      clause_status: '已确认',
      reviewer: '周法务',
    })
  })
  ticketService.submitTicket(opTicketId, '周法务')

  const opEventsBeforeArchive = (eventService.getTicketEvents(opTicketId) as AnyRecord[]).length
  // 归档时缺少操作人应被拒绝
  assertThrows(
    () => ticketService.archiveTicket(opTicketId, ''),
    '归档缺少操作人应拒绝',
    '缺少操作人',
  )
  const opEventsAfterFailedArchive = (eventService.getTicketEvents(opTicketId) as AnyRecord[]).length
  assert(
    opEventsAfterFailedArchive === opEventsBeforeArchive,
    '缺少操作人的归档不产生事件',
    `expected ${opEventsBeforeArchive}, got ${opEventsAfterFailedArchive}`,
  )

  // ====== 场景14: 从前端风格 HTTP 调用到事件落库并重启后可查询 ======
  console.log('\n[场景14] 前端 HTTP 调用 → 事件落库 → 重启后查询')

  const { default: app } = await import('../api/app.js')
  const http = await import('node:http')
  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  const base = `http://127.0.0.1:${port}/api`

  // 前端风格：创建工单
  const createResp = await fetch(`${base}/tickets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contract_name: '测试合同-HTTP端到端',
      contract_amount: 990000,
      party_a: '甲方公司',
      party_b: '乙方公司',
      contract_type: '服务合同',
      clauses: [{ clause_title: '第一条', clause_content: '内容', is_required: true }],
    }),
  })
  const createdBody = (await createResp.json()) as { data: AnyRecord }
  const httpTicketId = createdBody.data.id as string

  // 前端风格：缺少操作人分配应被后端拒绝(400)
  const missingOpResp = await fetch(`${base}/tickets/${httpTicketId}/assign`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ assignee: '吴法务' }),
  })
  assert(missingOpResp.status === 400, '缺少操作人的分配请求返回400', `expected 400, got ${missingOpResp.status}`)

  // 前端风格：带操作人分配成功
  const assignResp = await fetch(`${base}/tickets/${httpTicketId}/assign`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ assignee: '吴法务', operator: '郑主管' }),
  })
  assert(assignResp.status === 200, '带操作人的分配请求成功', `expected 200, got ${assignResp.status}`)

  // 前端风格：通过事件接口查询
  const eventsResp = await fetch(`${base}/tickets/${httpTicketId}/events`)
  const eventsBody = (await eventsResp.json()) as { data: AnyRecord[] }
  const httpAssignEvent = eventsBody.data.find((e) => e.event_type === '分配')!
  assert(!!httpAssignEvent, 'HTTP 调用后事件已落库', 'assign event not persisted via HTTP')
  assert(httpAssignEvent.operator === '郑主管', 'HTTP 事件操作者为实际操作人', `expected 郑主管, got ${httpAssignEvent?.operator}`)
  assert(httpAssignEvent.operator !== '吴法务', 'HTTP 事件操作者不是被分配人', `operator should not be assignee, got ${httpAssignEvent?.operator}`)

  // 真正停止服务
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))

  // 重新启动服务
  const server2 = http.createServer(app)
  await new Promise<void>((resolve) => server2.listen(0, resolve))
  const addr2 = server2.address()
  const port2 = typeof addr2 === 'object' && addr2 ? addr2.port : 0
  const base2 = `http://127.0.0.1:${port2}/api`

  // 重启后通过事件接口查询同一条记录
  const eventsResp2 = await fetch(`${base2}/tickets/${httpTicketId}/events`)
  const eventsBody2 = (await eventsResp2.json()) as { data: AnyRecord[] }
  const httpAssignEvent2 = eventsBody2.data.find((e) => e.event_type === '分配')!
  assert(!!httpAssignEvent2, '重启后仍可通过事件接口查询到该记录', 'assign event missing after restart')
  assert(
    httpAssignEvent2.operator === '郑主管',
    '重启后事件操作者保持一致',
    `expected 郑主管, got ${httpAssignEvent2?.operator}`,
  )
  await new Promise<void>((resolve, reject) => server2.close((err) => (err ? reject(err) : resolve())))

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
