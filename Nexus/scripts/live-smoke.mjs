import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { runProcess } from '@orca/process-host'

const cli = resolve(import.meta.dirname, '../out/cli.mjs')
const sessionId = randomUUID()
let cursor = Number.MAX_SAFE_INTEGER
let interrupted = false
class SmokeFailure extends Error {}

async function local(...args) {
  try {
    const { code, stdout } = await runProcess({
      program: process.execPath,
      args: [cli, ...args],
      timeoutMs: 15000
    })
    if (code === 0) {
      return JSON.parse(stdout)
    }
  } catch {
    // Account responses, CLI errors and unrelated history must stay out of logs.
  }
  throw new SmokeFailure('无法完成本机请求，请确认已构建 Nexus 并启动本机执行主机。')
}

async function inspect(runId) {
  let reply = ''
  const deadline = Date.now() + (runId ? 90_000 : 30_000)
  while (!interrupted && Date.now() < deadline) {
    const page = await local('snapshot', String(cursor))
    const session = page.sessions.find((s) => s.id === sessionId)
    const chat = page.workspaces.find((w) => w.id === sessionId)
    if (chat?.kind !== 'chat' || session?.workspaceId !== sessionId || session.runId !== runId) {
      throw new SmokeFailure('独立 Chat 已变化，已中止验证。')
    }
    if (runId === null) {
      if (!Number.isSafeInteger(page.eventCursor) || page.eventCursor < 0) {
        throw new SmokeFailure('主机缺少事件游标，请先更新并重新启动本机执行主机。')
      }
      cursor = page.eventCursor
    }
    for (const event of page.events) {
      cursor = event.sequence
      if (event.sessionId === sessionId && event.runId === runId && event.type === 'delta') {
        reply += event.text
      }
    }
    if (!page.hasMore && session.status === 'idle' && session.hasThread === !!runId) {
      return reply.trim()
    }
    if (session.status !== 'idle' && (!runId || session.status !== 'running')) {
      throw new SmokeFailure('验证未完成，请在工作台查看测试 Chat 的状态。')
    }
    if (!page.hasMore) {
      await wait(500)
    }
  }
  throw new SmokeFailure('验证超时或已取消。')
}

async function verify() {
  if (process.env.NEXUS_PEER) {
    throw new SmokeFailure('验证仅限本机，请先清除 NEXUS_PEER。')
  }
  if (process.argv.length !== 3 || process.argv[2] !== '--confirm-usage') {
    throw new SmokeFailure(
      '将新建并保留一个 Chat，发送两条消息并消耗额度。确认后加 --confirm-usage。'
    )
  }
  process.on('SIGINT', () => {
    interrupted = true
  })
  if ((await local('account')).status !== 'signedIn') {
    throw new SmokeFailure('请先在本机 Nexus 工作台登录 ChatGPT，确认已连接后再试。')
  }
  if (interrupted || (await local('chat', sessionId)) !== sessionId) {
    throw new SmokeFailure('未能创建独立 Chat。')
  }
  await inspect(null)
  const marker = `NEXUS-${randomUUID().slice(0, 8).toUpperCase()}`
  for (const [index, prompt] of [
    `仅原样回复这段文本，不调用任何工具。${marker}`,
    '仅原样重复你上一条回复的文本，不调用任何工具。'
  ].entries()) {
    if (interrupted) {
      throw new SmokeFailure('已取消验证。')
    }
    const runId = randomUUID()
    try {
      await local('send', sessionId, prompt, runId)
      const reply = await inspect(runId)
      if (reply !== marker) {
        throw new SmokeFailure('回复与预期不符，请在工作台检查测试 Chat。')
      }
      console.log(index === 0 ? 'PASS 首轮回复' : 'PASS 恢复原线程并复述上轮内容')
    } catch (error) {
      await local('stop', runId).catch(() => {})
      throw error
    }
  }
}

try {
  await verify()
} catch (error) {
  console.error(error instanceof SmokeFailure ? error.message : '验证失败。')
  process.exitCode = 1
}
