import * as ticketService from '../api/services/ticketService.js'
import * as clauseService from '../api/services/clauseService.js'
import * as eventService from '../api/services/eventService.js'
import db from '../api/db/database.js'
import app from '../api/app.js'
import Database from 'better-sqlite3'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Server } from 'node:http'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const dbPath = path.resolve(__dirname, '..', 'data', 'contract-review.db')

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

function getEvents(ticketId: string): AnyRecord[] {
  return eventService.getEventsByTicket(ticketId) as AnyRecord[]
}

function parseDetail(event: AnyRecord): AnyRecord {
  return JSON.parse(event.detail as string) as AnyRecord
}

function reviewClause(ticketId: string, clauseId: string, reviewer: string, overrides: AnyRecord = {}) {
  clauseService.updateClause(ticketId, clauseId, {
    risk_level: '低',
    review_opinion: '审阅意见',
    responsible_party: reviewer,
    clause_status: '已确认',
    reviewer,
    ...overrides,
  })
}

async function main() {
  console.log('\n========== 工单操作时间线 - 专项测试 ==========\n')

  // 清空所有表（ticket_events 需先于 tickets 删除，满足外键约束）
  db.exec(`
    DELETE FROM export_indices;
    DELETE FROM ticket_events;
    DELETE FROM return_records;
    DELETE FROM contract_versions;
    DELETE FROM clauses;
    DELETE FROM tickets;
  `)
  console.log('  已清空数据库\n')

  // ====== 场景1: 完整生命周期事件记录与时间顺序 ======
  console.log('\n[场景1] 完整生命周期事件记录与时间顺序')

  const ticketA = ticketService.createTicket({
    contract_name: '测试合同-时间线',
    contract_amount: 200000,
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
  const ticketAId = ticketA.id as string

  assert(getEvents(ticketAId).length === 0, '创建工单不记录事件', `expected 0 events, got ${getEvents(ticketAId).length}`)

  // 状态不允许的分配（新建工单B直接退回）应失败且无事件
  const ticketB = ticketService.createTicket({
    contract_name: '测试合同-状态不允许',
    contract_amount: 300000,
    party_a: '甲方公司',
    party_b: '乙方公司',
    contract_type: '其他',
    clauses: [{ clause_title: '第一条', clause_content: '内容', is_required: true }],
  }) as AnyRecord
  const ticketBId = ticketB.id as string
  assertThrows(
    () => ticketService.returnTicket(ticketBId, '测试退回', '王法务'),
    '新建状态退回应拒绝（状态不允许）',
    '状态不允许退回',
  )
  assert(getEvents(ticketBId).length === 0, '状态不允许的退回不记录事件', `expected 0 events, got ${getEvents(ticketBId).length}`)

  // 缺少操作人的操作应被拒绝，且不记录事件
  assertThrows(() => ticketService.assignTicket(ticketBId, '王法务', '  '), '缺少分配操作人应拒绝', '分配操作人')
  assert(getEvents(ticketBId).length === 0, '缺少分配操作人不记录事件', `expected 0 events, got ${getEvents(ticketBId).length}`)
  assertThrows(() => ticketService.submitTicket(ticketBId, ''), '缺少提交操作人应拒绝', '提交操作人')
  assert(getEvents(ticketBId).length === 0, '缺少提交操作人不记录事件', `expected 0 events, got ${getEvents(ticketBId).length}`)
  assertThrows(() => ticketService.returnTicket(ticketBId, '原因', ''), '缺少退回操作人应拒绝', '退回操作人')
  assert(getEvents(ticketBId).length === 0, '缺少退回操作人不记录事件', `expected 0 events, got ${getEvents(ticketBId).length}`)
  assertThrows(() => ticketService.archiveTicket(ticketBId, ''), '缺少归档操作人应拒绝', '归档操作人')
  assert(getEvents(ticketBId).length === 0, '缺少归档操作人不记录事件', `expected 0 events, got ${getEvents(ticketBId).length}`)

  // 分配（主管A 把工单分配给 王法务；操作人是主管A，不是被分配人王法务）
  ticketService.assignTicket(ticketAId, '王法务', '主管A')
  let events = getEvents(ticketAId)
  assert(events.length === 1, '分配成功记录1个事件', `expected 1, got ${events.length}`)
  const assignEvent = events[0]
  assert(assignEvent.event_type === '分配', '分配事件类型正确', `got ${assignEvent.event_type}`)
  assert(assignEvent.operator === '主管A', '分配事件操作者为执行分配的人（主管A），不是被分配人', `got ${assignEvent.operator}`)
  assert(parseDetail(assignEvent).assignee === '王法务', '分配事件说明中被分配人是王法务', `got ${parseDetail(assignEvent).assignee}`)
  assert(assignEvent.from_status === '新建' && assignEvent.to_status === '已分配', '分配事件记录操作前后状态', `got ${assignEvent.from_status} -> ${assignEvent.to_status}`)

  // 重复分配（状态不允许）失败，无新事件
  assertThrows(() => ticketService.assignTicket(ticketAId, '李法务', '主管A'), '已分配状态再次分配应拒绝', '只有新建状态')
  assert(getEvents(ticketAId).length === 1, '分配失败不记录事件', `expected 1, got ${getEvents(ticketAId).length}`)

  // 审阅第一条必审条款
  const clausesV1 = clauseService.getClauses(ticketAId, {}) as AnyRecord[]
  reviewClause(ticketAId, clausesV1[0].id as string, '王法务')
  events = getEvents(ticketAId)
  assert(events.length === 2, '条款审阅成功记录事件', `expected 2, got ${events.length}`)
  const reviewEvent = events[1]
  assert(reviewEvent.event_type === '条款审阅', '条款审阅事件类型正确', `got ${reviewEvent.event_type}`)
  assert(reviewEvent.operator === '王法务', '条款审阅事件操作者为审阅人', `got ${reviewEvent.operator}`)
  assert(reviewEvent.from_status === '已分配' && reviewEvent.to_status === '审阅中', '条款审阅事件记录状态变化', `got ${reviewEvent.from_status} -> ${reviewEvent.to_status}`)
  const reviewDetail = parseDetail(reviewEvent)
  assert(reviewDetail.clauseTitle === '第一条', '条款审阅事件说明包含条款标题', `got ${reviewDetail.clauseTitle}`)

  // 缺少审阅操作人时条款修改应被拒绝，无新事件
  assertThrows(
    () => clauseService.updateClause(ticketAId, clausesV1[1].id as string, {
      risk_level: '低',
      review_opinion: '尝试审阅',
      responsible_party: '王法务',
      clause_status: '已确认',
      reviewer: '   ',
    }),
    '缺少审阅操作人时修改条款应拒绝',
    '审阅操作人',
  )
  assert(getEvents(ticketAId).length === 2, '缺少审阅操作人的条款修改不记录事件', `expected 2, got ${getEvents(ticketAId).length}`)

  // 必审条款未完成时提交失败，无新事件
  assertThrows(() => ticketService.submitTicket(ticketAId, '赵业务'), '必审条款未完成提交应拒绝', '必审条款未审阅')
  assert(getEvents(ticketAId).length === 2, '必审条款未完成的提交失败不记录事件', `expected 2, got ${getEvents(ticketAId).length}`)

  // 审阅剩余必审条款
  reviewClause(ticketAId, clausesV1[1].id as string, '王法务')
  reviewClause(ticketAId, clausesV1[2].id as string, '王法务')

  // 第一次提交成功
  const submitted = ticketService.submitTicket(ticketAId, '赵业务') as AnyRecord
  assert(submitted.current_version === 2, '提交后版本号变为2', `got ${submitted.current_version}`)
  events = getEvents(ticketAId)
  const submitEventV2 = events[events.length - 1]
  assert(submitEventV2.event_type === '提交', '提交事件类型正确', `got ${submitEventV2.event_type}`)
  assert(submitEventV2.operator === '赵业务', '提交事件操作者为提交人', `got ${submitEventV2.operator}`)
  assert(submitEventV2.to_status === '待确认', '提交事件目标状态为待确认', `got ${submitEventV2.to_status}`)
  assert(parseDetail(submitEventV2).version === 2, '提交事件说明包含对应版本（第2版）', `got ${parseDetail(submitEventV2).version}`)

  // 重复提交失败，无新事件
  const countAfterFirstSubmit = events.length
  assertThrows(() => ticketService.submitTicket(ticketAId, '赵业务'), '重复提交应拒绝', '当前版本已提交')
  assert(getEvents(ticketAId).length === countAfterFirstSubmit, '重复提交失败不记录事件', `expected ${countAfterFirstSubmit}, got ${getEvents(ticketAId).length}`)

  // 退回
  const returnReason = '风险等级评定依据不足，请补充说明'
  ticketService.returnTicket(ticketAId, returnReason, '王法务')
  events = getEvents(ticketAId)
  const returnEvent = events[events.length - 1]
  assert(returnEvent.event_type === '退回', '退回事件类型正确', `got ${returnEvent.event_type}`)
  assert(returnEvent.from_status === '待确认' && returnEvent.to_status === '已退回', '退回事件记录状态变化', `got ${returnEvent.from_status} -> ${returnEvent.to_status}`)
  assert(parseDetail(returnEvent).reason === returnReason, '退回事件说明包含退回原因', `got ${parseDetail(returnEvent).reason}`)

  // 退回后未修改直接提交失败，无新事件
  const countAfterReturn = events.length
  assertThrows(() => ticketService.submitTicket(ticketAId, '赵业务'), '退回后未修改提交应拒绝', '退回后未做任何修改')
  assert(getEvents(ticketAId).length === countAfterReturn, '退回后未修改的提交失败不记录事件', `expected ${countAfterReturn}, got ${getEvents(ticketAId).length}`)

  // 修改条款（已退回状态下状态不变）后重新提交
  const clausesV2 = clauseService.getClauses(ticketAId, {}) as AnyRecord[]
  reviewClause(ticketAId, clausesV2[0].id as string, '王法务', { review_opinion: '补充风险评定依据' })
  events = getEvents(ticketAId)
  const reviewAfterReturn = events[events.length - 1]
  assert(reviewAfterReturn.from_status === '已退回' && reviewAfterReturn.to_status === '已退回', '已退回状态下审阅条款事件状态保持已退回', `got ${reviewAfterReturn.from_status} -> ${reviewAfterReturn.to_status}`)

  ticketService.submitTicket(ticketAId, '赵业务')
  events = getEvents(ticketAId)
  const submitEventV3 = events[events.length - 1]
  assert(parseDetail(submitEventV3).version === 3, '再次提交事件说明包含对应版本（第3版）', `got ${parseDetail(submitEventV3).version}`)

  // 缺少归档操作人时归档应被拒绝，无新事件
  const countBeforeArchive = getEvents(ticketAId).length
  assertThrows(() => ticketService.archiveTicket(ticketAId, ''), '缺少归档操作人归档应拒绝', '归档操作人')
  assert(getEvents(ticketAId).length === countBeforeArchive, '缺少归档操作人的归档失败不记录事件', `expected ${countBeforeArchive}, got ${getEvents(ticketAId).length}`)

  // 归档成功（操作人为主管A，不是固定的"系统"）
  const archived = ticketService.archiveTicket(ticketAId, '主管A') as AnyRecord
  assert(archived.status === '已归档', '归档成功', `got ${archived.status}`)
  events = getEvents(ticketAId)
  const archiveEvent = events[events.length - 1]
  assert(archiveEvent.event_type === '归档', '归档事件类型正确', `got ${archiveEvent.event_type}`)
  assert(archiveEvent.operator === '主管A', '归档事件操作者为实际操作人（主管A），不是固定的系统', `got ${archiveEvent.operator}`)
  assert(archiveEvent.operator !== '系统', '归档事件操作者不是"系统"', `got ${archiveEvent.operator}`)
  assert(archiveEvent.to_status === '已归档', '归档事件目标状态为已归档', `got ${archiveEvent.to_status}`)

  // 事件顺序校验
  const typeSequence = events.map((e) => e.event_type)
  const expectedSequence = ['分配', '条款审阅', '条款审阅', '条款审阅', '提交', '退回', '条款审阅', '提交', '归档']
  assert(JSON.stringify(typeSequence) === JSON.stringify(expectedSequence), '事件按操作先后顺序记录', `got ${JSON.stringify(typeSequence)}`)
  const timestamps = events.map((e) => new Date(e.created_at as string).getTime())
  const nonDecreasing = timestamps.every((t, i) => i === 0 || t >= timestamps[i - 1])
  assert(nonDecreasing, '事件时间戳按时间顺序非递减', 'timestamps out of order')
  const submitVersions = events.filter((e) => e.event_type === '提交').map((e) => parseDetail(e).version)
  assert(JSON.stringify(submitVersions) === JSON.stringify([2, 3]), '提交事件版本依次为2、3', `got ${JSON.stringify(submitVersions)}`)
  const eventCountA = events.length

  // ====== 场景2: 高风险条款未关闭归档失败无事件 ======
  console.log('\n[场景2] 高风险条款未关闭归档失败无事件')

  const ticketC = ticketService.createTicket({
    contract_name: '测试合同-高风险归档失败',
    contract_amount: 400000,
    party_a: '甲方公司',
    party_b: '乙方公司',
    contract_type: '采购合同',
    clauses: [
      { clause_title: '第一条', clause_content: '高风险条款', is_required: true },
      { clause_title: '第二条', clause_content: '普通条款', is_required: true },
      { clause_title: '第三条', clause_content: '普通条款2', is_required: true },
    ],
  }) as AnyRecord
  const ticketCId = ticketC.id as string
  ticketService.assignTicket(ticketCId, '张法务', '主管A')
  const clausesC = clauseService.getClauses(ticketCId, {}) as AnyRecord[]
  reviewClause(ticketCId, clausesC[0].id as string, '张法务', { risk_level: '高', clause_status: '已修改' })
  reviewClause(ticketCId, clausesC[1].id as string, '张法务')
  reviewClause(ticketCId, clausesC[2].id as string, '张法务')
  ticketService.submitTicket(ticketCId, '赵业务')

  const countBeforeArchiveAttempt = getEvents(ticketCId).length
  assertThrows(() => ticketService.archiveTicket(ticketCId, '主管A'), '高风险未关闭归档应拒绝', '高风险条款未关闭')
  const eventsCAfterFail = getEvents(ticketCId)
  assert(eventsCAfterFail.length === countBeforeArchiveAttempt, '高风险未关闭归档失败不记录事件', `expected ${countBeforeArchiveAttempt}, got ${eventsCAfterFail.length}`)
  assert(!eventsCAfterFail.some((e) => e.event_type === '归档'), '失败后不存在归档事件', 'found 归档 event')

  // ====== 场景3: 归档后禁止继续修改且无事件 ======
  console.log('\n[场景3] 归档后禁止继续修改且无事件')

  assertThrows(() => ticketService.assignTicket(ticketAId, '新法务', '主管A'), '归档后分配应拒绝', '已归档')
  assertThrows(() => ticketService.returnTicket(ticketAId, '原因', '测试'), '归档后退回应拒绝', '已归档')
  assertThrows(() => ticketService.submitTicket(ticketAId, '测试'), '归档后提交应拒绝', '已归档')
  assertThrows(() => ticketService.archiveTicket(ticketAId, '主管A'), '归档后重复归档应拒绝', '已归档')
  const archivedClause = (clauseService.getClauses(ticketAId, {}) as AnyRecord[])[0]
  assertThrows(
    () => reviewClause(ticketAId, archivedClause.id as string, '测试', { review_opinion: '尝试修改' }),
    '归档后修改条款应拒绝',
    '已归档',
  )
  assert(getEvents(ticketAId).length === eventCountA, '归档后的失败操作均不记录事件', `expected ${eventCountA}, got ${getEvents(ticketAId).length}`)

  // ====== 场景4: 服务重启后记录仍可查询 ======
  console.log('\n[场景4] 服务重启后记录仍可查询（独立数据库连接模拟）')

  const restartDb = new Database(dbPath, { readonly: true })
  const restartEvents = restartDb.prepare(
    'SELECT * FROM ticket_events WHERE ticket_id = ? ORDER BY created_at ASC, rowid ASC'
  ).all(ticketAId) as AnyRecord[]
  assert(restartEvents.length === eventCountA, '重启后事件数量一致', `expected ${eventCountA}, got ${restartEvents.length}`)
  assert(restartEvents[0].event_type === '分配', '重启后首个事件仍为分配', `got ${restartEvents[0].event_type}`)
  assert(restartEvents[restartEvents.length - 1].event_type === '归档', '重启后末个事件仍为归档', `got ${restartEvents[restartEvents.length - 1].event_type}`)
  const restartReturnEvent = restartEvents.find((e) => e.event_type === '退回')
  assert(!!restartReturnEvent && parseDetail(restartReturnEvent).reason === returnReason, '重启后退回原因仍可查询', 'return reason missing after restart')
  restartDb.close()

  // ====== 场景5: HTTP 接口按时间顺序返回事件 ======
  console.log('\n[场景5] HTTP 接口按时间顺序返回事件')

  await new Promise<void>((resolve) => {
    const server: Server = app.listen(0, async () => {
      try {
        const address = server.address()
        const port = typeof address === 'object' && address ? address.port : 0
        const res = await fetch(`http://127.0.0.1:${port}/api/tickets/${ticketAId}/events`)
        const body = (await res.json()) as AnyRecord
        assert(res.status === 200 && body.success === true, 'GET /api/tickets/:id/events 返回200成功', `status ${res.status}, success ${body.success}`)
        const data = body.data as AnyRecord[]
        assert(data.length === eventCountA, '接口返回事件数量正确', `expected ${eventCountA}, got ${data.length}`)
        const httpTimestamps = data.map((e) => new Date(e.created_at as string).getTime())
        const httpOrdered = httpTimestamps.every((t, i) => i === 0 || t >= httpTimestamps[i - 1])
        assert(httpOrdered, '接口返回事件按时间顺序排列', 'events not ordered')
        assert(data[0].event_type === '分配' && data[data.length - 1].event_type === '归档', '接口事件首尾类型正确', `got ${data[0].event_type} ... ${data[data.length - 1].event_type}`)
        assert((data[0].ticket_id as string) === ticketAId, '事件包含工单编号', `got ${data[0].ticket_id}`)

        const res404 = await fetch(`http://127.0.0.1:${port}/api/tickets/non-existent-id/events`)
        const body404 = (await res404.json()) as AnyRecord
        assert(res404.status === 404 && body404.success === false, '不存在的工单查询事件返回404', `status ${res404.status}`)
      } finally {
        server.close(() => resolve())
      }
    })
  })

  // ====== 汇总 ======
  const passed = results.filter((r) => r.passed).length
  const total = results.length
  const failed = total - passed

  console.log('\n============================================================')
  console.log(`时间线测试结果: ${passed}/${total} 通过`)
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
    console.log('所有时间线测试用例通过 ✓')
    console.log('============================================================\n')
    process.exit(0)
  }
}

main().catch((e) => {
  console.error('\n时间线测试执行失败:', e)
  process.exit(1)
})
