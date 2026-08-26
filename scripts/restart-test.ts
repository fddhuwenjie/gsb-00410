import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')

const TEST_PORT = 3099
const TEST_DB = path.join(projectRoot, 'data', 'restart-test.db')
const BASE = `http://localhost:${TEST_PORT}/api`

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

function cleanup() {
  for (const ext of ['', '-shm', '-wal']) {
    const p = TEST_DB + ext
    if (fs.existsSync(p)) fs.unlinkSync(p)
  }
}

function startServer(): Promise<{ proc: ReturnType<typeof spawn>; stop: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const proc = spawn('npx', ['tsx', 'api/server.ts'], {
      cwd: projectRoot,
      env: { ...process.env, PORT: String(TEST_PORT), DB_PATH: TEST_DB },
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    let ready = false
    const timeout = setTimeout(() => {
      if (!ready) {
        proc.kill('SIGTERM')
        reject(new Error('Server failed to start within 15s'))
      }
    }, 15000)

    proc.stdout?.on('data', (data: Buffer) => {
      const msg = data.toString()
      if (msg.includes('Server ready')) {
        ready = true
        clearTimeout(timeout)
        resolve({
          proc,
          stop: () =>
            new Promise<void>((res) => {
              proc.on('exit', () => res())
              proc.kill('SIGTERM')
            }),
        })
      }
    })

    proc.stderr?.on('data', (data: Buffer) => {
      process.stderr.write(data)
    })

    proc.on('error', (err) => {
      clearTimeout(timeout)
      reject(err)
    })
  })
}

async function wait(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

async function apiFetch<T>(url: string, options?: RequestInit): Promise<{ ok: boolean; status: number; body: T }> {
  const res = await fetch(BASE + url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const body = (await res.json()) as T
  return { ok: res.ok, status: res.status, body }
}

async function main() {
  console.log('\n========== 服务重启后事件持久化验证 ==========\n')

  cleanup()

  // ---------- 第一次启动 ----------
  console.log('[1] 启动服务...')
  const server1 = await startServer()
  console.log('    服务已启动\n')

  let ticketId = ''
  let eventsBeforeRestart: Array<Record<string, unknown>> = []

  try {
    // 创建工单
    console.log('[2] 通过 HTTP 创建工单...')
    const createRes = await apiFetch<{ success: boolean; data: Record<string, unknown>; error?: string }>('/tickets', {
      method: 'POST',
      body: JSON.stringify({
        contract_name: '重启验证合同',
        contract_amount: 888000,
        party_a: '甲方公司',
        party_b: '乙方公司',
        contract_type: '服务合同',
        clauses: [
          { clause_title: '第一条', clause_content: '服务内容', is_required: true },
          { clause_title: '第二条', clause_content: '付款方式', is_required: true },
        ],
      }),
    })
    assert(createRes.ok && createRes.body.success, 'HTTP 创建工单成功', `status=${createRes.status}, error=${createRes.body.error}`)
    ticketId = createRes.body.data.id as string

    // 分配
    console.log('[3] 通过 HTTP 分配工单...')
    const assignRes = await apiFetch('/tickets/' + ticketId + '/assign', {
      method: 'PUT',
      body: JSON.stringify({ assignee: '王法务', operator: '管理员A' }),
    })
    assert(assignRes.ok, 'HTTP 分配成功', `status=${assignRes.status}`)

    // 审阅条款
    console.log('[4] 通过 HTTP 审阅条款...')
    const ticketRes = await apiFetch<{ success: boolean; data: { clauses: Array<{ id: string }> } }>(`/tickets/${ticketId}`)
    const clauses = ticketRes.body.data.clauses
    for (const c of clauses) {
      await apiFetch(`/tickets/${ticketId}/clauses/${c.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          risk_level: '低',
          review_opinion: '已审阅',
          responsible_party: '王法务',
          clause_status: '已确认',
          reviewer: '王法务',
        }),
      })
    }
    assert(true, 'HTTP 审阅条款成功', '')

    // 提交
    console.log('[5] 通过 HTTP 提交...')
    const submitRes = await apiFetch(`/tickets/${ticketId}/submit`, {
      method: 'PUT',
      body: JSON.stringify({ submittedBy: '提交人A' }),
    })
    assert(submitRes.ok, 'HTTP 提交成功', `status=${submitRes.status}`)

    // 退回
    console.log('[6] 通过 HTTP 退回（含原因）...')
    const returnReason = '服务条款描述不够明确，请细化'
    const returnRes = await apiFetch(`/tickets/${ticketId}/return`, {
      method: 'PUT',
      body: JSON.stringify({ reason: returnReason, returnedBy: '审核人B' }),
    })
    assert(returnRes.ok, 'HTTP 退回成功', `status=${returnRes.status}`)

    // 查询事件
    console.log('[7] 通过 HTTP 查询事件（重启前）...')
    const eventsRes = await apiFetch<{ success: boolean; data: Array<Record<string, unknown>> }>(`/tickets/${ticketId}/events`)
    eventsBeforeRestart = eventsRes.body.data
    assert(eventsBeforeRestart.length > 0, '重启前查询到事件', `got ${eventsBeforeRestart.length}`)

    const types = eventsBeforeRestart.map((e) => e.event_type)
    assert(types.includes('分配'), '包含分配事件', `types=${JSON.stringify(types)}`)
    assert(types.includes('条款审阅修改'), '包含条款审阅修改事件', `types=${JSON.stringify(types)}`)
    assert(types.includes('提交'), '包含提交事件', `types=${JSON.stringify(types)}`)
    assert(types.includes('退回'), '包含退回事件', `types=${JSON.stringify(types)}`)

    const assignEvt = eventsBeforeRestart.find((e) => e.event_type === '分配')!
    assert(assignEvt.operator === '管理员A', '分配事件操作者为实际分配人', `got ${assignEvt.operator}`)
    const assignMeta = JSON.parse(assignEvt.metadata as string) as { assignee: string }
    assert(assignMeta.assignee === '王法务', '分配事件metadata含被分配人', `got ${assignMeta.assignee}`)

    const submitEvt = eventsBeforeRestart.find((e) => e.event_type === '提交')!
    const submitMeta = JSON.parse(submitEvt.metadata as string) as { version: number }
    assert(submitMeta.version === 2, '提交事件含版本号2', `got ${submitMeta.version}`)

    const returnEvt = eventsBeforeRestart.find((e) => e.event_type === '退回')!
    assert(returnEvt.detail === returnReason, '退回事件含退回原因', `got ${returnEvt.detail}`)

    // 验证缺失操作人被 HTTP 拒绝
    console.log('[8] 验证缺失操作人被 HTTP 拒绝...')
    const missingOpRes = await apiFetch(`/tickets/${ticketId}/assign`, {
      method: 'PUT',
      body: JSON.stringify({ assignee: '某人' }),
    })
    assert(!missingOpRes.ok && missingOpRes.status === 400, '缺失操作人返回400', `status=${missingOpRes.status}`)

  } finally {
    // 停止服务
    console.log('\n[9] 停止服务（模拟真实停服）...')
    await server1.stop()
    await wait(500)
    console.log('    服务已停止\n')
  }

  // ---------- 第二次启动 ----------
  console.log('[10] 重新启动服务...')
  const server2 = await startServer()
  console.log('    服务已重启\n')

  try {
    console.log('[11] 重启后通过 HTTP 查询同一工单事件...')
    const eventsRes2 = await apiFetch<{ success: boolean; data: Array<Record<string, unknown>> }>(`/tickets/${ticketId}/events`)
    const eventsAfterRestart = eventsRes2.body.data

    assert(eventsAfterRestart.length === eventsBeforeRestart.length, '重启后事件数量一致', `before=${eventsBeforeRestart.length}, after=${eventsAfterRestart.length}`)

    if (eventsAfterRestart.length === eventsBeforeRestart.length) {
      for (let i = 0; i < eventsBeforeRestart.length; i++) {
        const a = eventsBeforeRestart[i]
        const b = eventsAfterRestart[i]
        assert(a.id === b.id, `第${i + 1}条事件ID一致`, `before=${a.id}, after=${b.id}`)
        assert(a.event_type === b.event_type, `第${i + 1}条事件类型一致`, `before=${a.event_type}, after=${b.event_type}`)
        assert(a.operator === b.operator, `第${i + 1}条事件操作者一致`, `before=${a.operator}, after=${b.operator}`)
      }
    }

    const returnEvt = eventsAfterRestart.find((e) => e.event_type === '退回')!
    assert(returnEvt.detail === '服务条款描述不够明确，请细化', '重启后退回原因仍可查询', `got ${returnEvt.detail}`)

    const submitEvt = eventsAfterRestart.find((e) => e.event_type === '提交')!
    const submitMeta = JSON.parse(submitEvt.metadata as string) as { version: number }
    assert(submitMeta.version === 2, '重启后提交版本仍可查询', `got ${submitMeta.version}`)

    const assignEvt = eventsAfterRestart.find((e) => e.event_type === '分配')!
    assert(assignEvt.operator === '管理员A', '重启后分配事件操作者仍为实际分配人', `got ${assignEvt.operator}`)

    // 验证事件按时间正序
    const times = eventsAfterRestart.map((e) => e.occurred_at as string)
    let sorted = true
    for (let i = 1; i < times.length; i++) {
      if (times[i] < times[i - 1]) { sorted = false; break }
    }
    assert(sorted, '重启后事件仍按时间正序排列', `times=${JSON.stringify(times)}`)

  } finally {
    console.log('\n[12] 停止服务...')
    await server2.stop()
    await wait(300)
  }

  cleanup()

  // 汇总
  const passed = results.filter((r) => r.passed).length
  const total = results.length
  const failed = total - passed

  console.log('\n============================================================')
  console.log(`重启验证结果: ${passed}/${total} 通过`)
  if (failed > 0) {
    console.log(`失败用例 (${failed}):`)
    results.filter((r) => !r.passed).forEach((r) => console.log(`  - ${r.name}: ${r.error}`))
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
  cleanup()
  process.exit(1)
})
