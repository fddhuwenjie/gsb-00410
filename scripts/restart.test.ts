import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')
const PORT = 3210
const BASE = `http://127.0.0.1:${PORT}`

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

function startServer(label: string): Promise<ChildProcessWithoutNullStreams> {
  return new Promise((resolve, reject) => {
    const tsxBin = path.join(projectRoot, 'node_modules', '.bin', 'tsx')
    const child = spawn(tsxBin, ['api/server.ts'], {
      cwd: projectRoot,
      env: { ...process.env, PORT: String(PORT) },
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`${label} 启动超时`))
    }, 30000)

    child.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString()
      if (text.includes('Server ready')) {
        clearTimeout(timer)
        console.log(`  [${label}] 服务已启动 (pid=${child.pid})`)
        resolve(child)
      }
    })
    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString()
      if (!text.includes('injected env')) {
        console.log(`  [${label} stderr] ${text.trim()}`)
      }
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
  })
}

function stopServer(label: string, child: ChildProcessWithoutNullStreams): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`${label} 停止超时`))
    }, 15000)

    child.on('exit', (code) => {
      clearTimeout(timer)
      console.log(`  [${label}] 服务已完全退出 (exit code=${code})`)
      resolve(code)
    })

    child.kill('SIGTERM')
  })
}

async function apiFetch<T>(method: string, urlPath: string, body?: unknown): Promise<{ status: number; json: T }> {
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = (await res.json()) as T
  return { status: res.status, json }
}

function parseDetail(event: AnyRecord): AnyRecord {
  return JSON.parse(event.detail as string) as AnyRecord
}

async function main() {
  console.log('\n========== 工单操作时间线 - 服务重启持久化验证 ==========\n')

  // ---------- 第一次启动服务，产生事件 ----------
  console.log('[步骤1] 启动服务实例 #1 并通过 HTTP 产生操作事件')
  const server1 = await startServer('服务#1')
  let ticketId = ''
  let eventsBeforeStop: AnyRecord[] = []

  try {
    const created = await apiFetch<{ success: boolean; data: AnyRecord }>('POST', '/api/tickets', {
      contract_name: '测试合同-重启验证',
      contract_amount: 500000,
      party_a: '甲方公司',
      party_b: '乙方公司',
      contract_type: '服务合同',
      clauses: [
        { clause_title: '第一条', clause_content: '必审条款1', is_required: true },
        { clause_title: '第二条', clause_content: '普通条款', is_required: false },
      ],
    })
    ticketId = created.json.data.id as string
    assert(!!ticketId, '创建工单成功', 'no ticket id')

    // 分配：操作人是主管A，被分配人是王法务
    const assignRes = await apiFetch<{ success: boolean; error?: string }>('PUT', `/api/tickets/${ticketId}/assign`, {
      assignee: '王法务',
      operator: '主管A',
    })
    assert(assignRes.status === 200 && assignRes.json.success, '分配成功（HTTP 200）', `status=${assignRes.status}`)

    // 缺少操作人的分配应被拒绝
    const assignNoOp = await apiFetch<{ success: boolean; error?: string }>('PUT', `/api/tickets/${ticketId}/assign`, {
      assignee: '王法务',
    })
    assert(assignNoOp.status === 400 && assignNoOp.json.success === false, '缺少分配操作人返回400', `status=${assignNoOp.status}, error=${assignNoOp.json.error}`)

    // 审阅条款（操作人王法务）
    const clausesRes = await apiFetch<{ success: boolean; data: AnyRecord[] }>('GET', `/api/tickets/${ticketId}/clauses`)
    const requiredClause = clausesRes.json.data.find((c) => c.is_required === 1)!
    const reviewRes = await apiFetch<{ success: boolean; error?: string }>('PUT', `/api/tickets/${ticketId}/clauses/${requiredClause.id}`, {
      risk_level: '低',
      review_opinion: '无风险',
      responsible_party: '王法务',
      clause_status: '已确认',
      reviewer: '王法务',
    })
    assert(reviewRes.status === 200, '条款审阅成功（HTTP 200）', `status=${reviewRes.status}, error=${reviewRes.json.error}`)

    // 缺少审阅人的条款修改应被拒绝
    const reviewNoReviewer = await apiFetch<{ success: boolean; error?: string }>('PUT', `/api/tickets/${ticketId}/clauses/${requiredClause.id}`, {
      clause_status: '已确认',
    })
    assert(reviewNoReviewer.status === 400, '缺少审阅操作人返回400', `status=${reviewNoReviewer.status}`)

    // 提交（操作人赵业务）
    const submitRes = await apiFetch<{ success: boolean; data: AnyRecord }>('PUT', `/api/tickets/${ticketId}/submit`, {
      submittedBy: '赵业务',
    })
    assert(submitRes.status === 200 && submitRes.json.data.current_version === 2, '提交成功并生成第2版', `status=${submitRes.status}`)

    // 归档缺少操作人 -> 400，事件不增加
    const eventsBeforeFail = await apiFetch<{ success: boolean; data: AnyRecord[] }>('GET', `/api/tickets/${ticketId}/events`)
    const archiveNoOp = await apiFetch<{ success: boolean; error?: string }>('PUT', `/api/tickets/${ticketId}/archive`, {})
    assert(archiveNoOp.status === 400 && archiveNoOp.json.success === false, '缺少归档操作人返回400', `status=${archiveNoOp.status}, error=${archiveNoOp.json.error}`)
    const eventsAfterFail = await apiFetch<{ success: boolean; data: AnyRecord[] }>('GET', `/api/tickets/${ticketId}/events`)
    assert(eventsAfterFail.json.data.length === eventsBeforeFail.json.data.length, '归档缺操作人失败后事件数不变', `${eventsBeforeFail.json.data.length} -> ${eventsAfterFail.json.data.length}`)

    // 归档成功（操作人主管A）
    const archiveRes = await apiFetch<{ success: boolean; error?: string }>('PUT', `/api/tickets/${ticketId}/archive`, {
      operator: '主管A',
    })
    assert(archiveRes.status === 200 && archiveRes.json.success, '归档成功（HTTP 200）', `status=${archiveRes.status}, error=${archiveRes.json.error}`)

    const eventsRes = await apiFetch<{ success: boolean; data: AnyRecord[] }>('GET', `/api/tickets/${ticketId}/events`)
    eventsBeforeStop = eventsRes.json.data
    assert(eventsBeforeStop.length === 4, '停止前共4个事件（分配/条款审阅/提交/归档）', `got ${eventsBeforeStop.length}`)

    const byType = (t: string) => eventsBeforeStop.find((e) => e.event_type === t)!
    assert(byType('分配').operator === '主管A', '分配事件操作者是主管A（不是被分配人王法务）', `got ${byType('分配').operator}`)
    assert(parseDetail(byType('分配')).assignee === '王法务', '分配事件说明中被分配人是王法务', `got ${parseDetail(byType('分配')).assignee}`)
    assert(byType('条款审阅').operator === '王法务', '条款审阅事件操作者是王法务', `got ${byType('条款审阅').operator}`)
    assert(byType('提交').operator === '赵业务' && parseDetail(byType('提交')).version === 2, '提交事件操作者是赵业务且版本为2', `got ${byType('提交').operator}, v${parseDetail(byType('提交')).version}`)
    assert(byType('归档').operator === '主管A', '归档事件操作者是主管A（不是固定的系统）', `got ${byType('归档').operator}`)
    assert(byType('归档').operator !== '系统', '归档事件操作者不是"系统"', `got ${byType('归档').operator}`)
  } finally {
    // ---------- 真正停止旧服务 ----------
    console.log('\n[步骤2] 停止服务实例 #1（SIGTERM，等待进程完全退出）')
    const exitCode = await stopServer('服务#1', server1)
    assert(exitCode === 0, '旧服务进程已正常退出', `exit code=${exitCode}`)
  }

  // ---------- 第二次启动全新服务进程，查询同一记录 ----------
  console.log('\n[步骤3] 启动全新服务实例 #2，通过事件接口查询同一工单')
  const server2 = await startServer('服务#2')
  try {
    const eventsRes2 = await apiFetch<{ success: boolean; data: AnyRecord[] }>('GET', `/api/tickets/${ticketId}/events`)
    assert(eventsRes2.status === 200 && eventsRes2.json.success, '重启后事件接口返回200', `status=${eventsRes2.status}`)
    const eventsAfterRestart = eventsRes2.json.data

    assert(eventsAfterRestart.length === eventsBeforeStop.length, '重启后事件数量一致', `before=${eventsBeforeStop.length}, after=${eventsAfterRestart.length}`)
    assert(
      JSON.stringify(eventsAfterRestart) === JSON.stringify(eventsBeforeStop),
      '重启后事件内容与停止前完全一致（操作者/状态/版本/时间/说明）',
      'events mismatch after restart',
    )
    const byType2 = (t: string) => eventsAfterRestart.find((e) => e.event_type === t)!
    assert(byType2('分配').operator === '主管A', '重启后分配事件操作者仍为主管A', `got ${byType2('分配').operator}`)
    assert(byType2('归档').operator === '主管A', '重启后归档事件操作者仍为主管A', `got ${byType2('归档').operator}`)

    // 重启后的失败操作同样不得写入事件
    const countBefore = eventsAfterRestart.length
    const archiveAgain = await apiFetch<{ success: boolean; error?: string }>('PUT', `/api/tickets/${ticketId}/archive`, { operator: '主管A' })
    assert(archiveAgain.status === 400, '重启后对已归档工单再次归档返回400', `status=${archiveAgain.status}`)
    const eventsAfterReFail = await apiFetch<{ success: boolean; data: AnyRecord[] }>('GET', `/api/tickets/${ticketId}/events`)
    assert(eventsAfterReFail.json.data.length === countBefore, '重启后失败操作不写入事件', `before=${countBefore}, after=${eventsAfterReFail.json.data.length}`)

    // 可重复验证：再次重启（第三次）仍然一致
    console.log('\n[步骤4] 停止服务实例 #2 并启动服务实例 #3，重复验证可复现')
  } finally {
    await stopServer('服务#2', server2)
  }

  const server3 = await startServer('服务#3')
  try {
    const eventsRes3 = await apiFetch<{ success: boolean; data: AnyRecord[] }>('GET', `/api/tickets/${ticketId}/events`)
    assert(
      JSON.stringify(eventsRes3.json.data) === JSON.stringify(eventsBeforeStop),
      '第三次启动后事件记录仍然完全一致（验证可重复）',
      'events mismatch on third start',
    )
  } finally {
    await stopServer('服务#3', server3)
  }

  // ---------- 汇总 ----------
  const passed = results.filter((r) => r.passed).length
  const total = results.length
  const failed = total - passed

  console.log('\n============================================================')
  console.log(`重启验证结果: ${passed}/${total} 通过`)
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
    console.log('所有重启验证用例通过 ✓')
    console.log('============================================================\n')
    process.exit(0)
  }
}

main().catch((e) => {
  console.error('\n重启验证执行失败:', e)
  process.exit(1)
})
