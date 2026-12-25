/**
 * dsh-recall — 「铭心」主动回忆插件（独立插件，与许愿池无关）。
 *
 * 会话级回忆锚点（存在 ~/.dsh/recall/<sessionHash>.json，可用 RECALL_HOME 覆盖）：
 *   gear 0  关闭：不注入。
 *   gear 1  一档：可调整、可关闭；每条用户消息开始时要求模型主动回忆一次。
 *   gear 2  二档：锁定——不可更改、不可关闭；每次思考/工具步骤前都强制主动回忆（频率更高）。
 *
 * 交互：右上角图标行最左侧的圆形「铭」按钮（conversation.session.header.utilities order -20）。
 *   - 熄灭时点一下 → 一档待写入（armed）：下一条你发送的文字 = 要模型牢记的锚点。
 *   - 一档已有内容：点圆形按钮打开小面板，可「调整内容 / 关闭 / 锁定到二档」。
 *   - 二档锁定：面板只读，任何关闭/修改请求都会被拒绝。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import { createHash, randomUUID } from 'node:crypto'

// Cordis 插件声明：name 与 inject 缺一不可；ctx.commands 只有在 inject 声明后才能访问。
export const name = 'dsh-recall'
export const inject = ['commands']

const PLUGIN_NAME = 'dsh-recall'
const PORTS = Array.from({ length: 20 }, (_, i) => 8821 + i)
const DEBUG_LOG = path.join(os.tmpdir(), 'dsh-recall-debug.log')
function dbg(message) {
  try { fs.appendFileSync(DEBUG_LOG, `[${new Date().toISOString()}] ${message}\n`, 'utf8') } catch { /* ignore */ }
}
dbg('module evaluated')

export function recallHome(env = process.env) {
  const custom = env.RECALL_HOME
  if (typeof custom === 'string' && custom.trim()) return path.resolve(custom)
  const dshHome = env.DSH_HOME && env.DSH_HOME.trim() ? env.DSH_HOME : path.join(os.homedir(), '.dsh')
  return path.join(dshHome, 'recall')
}

export function stateFile(sessionId, env = process.env) {
  const key = createHash('sha256').update(String(sessionId ?? '')).digest('hex').slice(0, 24)
  return path.join(recallHome(env), `${key}.json`)
}

function blank() {
  return { gear: 0, armed: false, text: '', updatedAt: new Date().toISOString(), lockedAt: null }
}

export function readState(sessionId, env = process.env) {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(sessionId, env), 'utf8'))
    const gear = [0, 1, 2].includes(raw?.gear) ? raw.gear : 0
    return {
      gear,
      armed: gear === 1 && raw?.armed === true,
      text: typeof raw?.text === 'string' ? raw.text : '',
      updatedAt: raw?.updatedAt ?? null,
      lockedAt: raw?.lockedAt ?? null,
    }
  } catch {
    return blank()
  }
}

function saveState(sessionId, state, env = process.env) {
  const dir = recallHome(env)
  fs.mkdirSync(dir, { recursive: true })
  state.updatedAt = new Date().toISOString()
  fs.writeFileSync(stateFile(sessionId, env), JSON.stringify(state, null, 2), 'utf8')
  return state
}

function publicState(st) {
  return {
    gear: st.gear,
    armed: st.armed,
    text: st.text,
    hasText: Boolean(st.text),
    locked: st.gear === 2,
    canClose: st.gear !== 2,
    canEdit: st.gear !== 2,
    frequency: st.gear === 2 ? 'every-step' : (st.gear === 1 ? 'each-user-turn' : 'off'),
    updatedAt: st.updatedAt,
    lockedAt: st.lockedAt,
  }
}

const LOCKED_ERR = '二档已锁定：不可更改、不可关闭。'

/** 点圆形按钮：off → 一档待写入；一档待写入 → 取消（或仅退出调整）；其他状态由客户端弹面板/只读。 */
export function clickAction(sessionId, env = process.env) {
  if (!sessionId) return { ok: false, error: '无法确定当前会话' }
  const st = readState(sessionId, env)
  if (st.gear === 2) return { ok: true, state: publicState(st), locked: true }
  if (st.gear === 0) return armFocus(sessionId, env)
  if (st.armed) return cancelArm(sessionId, env)
  return { ok: true, state: publicState(st) }
}

/** 进入一档待写入 / 调整：下一条用户消息成为（或替换）锚点。 */
export function armFocus(sessionId, env = process.env) {
  if (!sessionId) return { ok: false, error: '无法确定当前会话' }
  let st = readState(sessionId, env)
  if (st.gear === 2) return { ok: false, error: LOCKED_ERR, state: publicState(st) }
  st = { ...st, gear: 1, armed: true }
  saveState(sessionId, st, env)
  return { ok: true, state: publicState(st) }
}

/** 取消待写入/调整；一档还没有文字时退回关闭，有文字时保留旧锚点。 */
export function cancelArm(sessionId, env = process.env) {
  if (!sessionId) return { ok: false, error: '无法确定当前会话' }
  let st = readState(sessionId, env)
  if (st.gear === 2) return { ok: false, error: LOCKED_ERR, state: publicState(st) }
  if (st.gear !== 1) return { ok: true, state: publicState(st) }
  st.armed = false
  if (!st.text) { st.gear = 0 }
  saveState(sessionId, st, env)
  return { ok: true, state: publicState(st) }
}

/** 一档关闭（清空锚点）。二档拒绝。 */
export function closeFocus(sessionId, env = process.env) {
  if (!sessionId) return { ok: false, error: '无法确定当前会话' }
  const st = readState(sessionId, env)
  if (st.gear === 2) return { ok: false, error: LOCKED_ERR, state: publicState(st) }
  const next = { ...blank(), text: '' }
  saveState(sessionId, next, env)
  return { ok: true, state: publicState(next) }
}

/** 一档 → 二档锁定（必须有文字）。锁定后不可修改/关闭。 */
export function lockFocus(sessionId, env = process.env) {
  if (!sessionId) return { ok: false, error: '无法确定当前会话' }
  const st = readState(sessionId, env)
  if (st.gear === 2) return { ok: true, state: publicState(st), locked: true }
  if (st.gear !== 1 || !st.text.trim()) return { ok: false, error: '一档还没有要记住的文字，不能锁定到二档。', state: publicState(st) }
  const next = { ...st, gear: 2, armed: false, lockedAt: new Date().toISOString() }
  saveState(sessionId, next, env)
  return { ok: true, state: publicState(next), locked: true }
}

/** 本轮最后一条用户亲手发的文字（跳过插件注入的上下文消息）。 */
export function extractUserText(messages) {
  if (!Array.isArray(messages)) return ''
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]
    if (!message || message.role !== 'user' || message.source?.kind !== 'user') continue
    const text = (Array.isArray(message.content) ? message.content : [])
      .filter(block => block && block.type === 'text' && typeof block.text === 'string')
      .map(block => block.text)
      .join('\n').trim()
    if (text) return text
  }
  return ''
}

function lastUserKey(messages) {
  if (!Array.isArray(messages)) return ''
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i]
    if (!m || m.role !== 'user' || m.source?.kind !== 'user') continue
    return `${m.id ?? i}`
  }
  return ''
}

/** 收到锚点的那一轮：只让模型确认已记住，不执行其他任务。 */
export function buildCaptureInstruction() {
  return '【主动回忆】上面这段话已存入本会话的回忆锚点。只需回复「已记住」，不要执行其他任务，也不要补充、改写或复述其他内容。'
}

/** 之后的每一轮/每一步：强制回忆的内容就只有用户发来的那段话本身，不添加任何别的文字。 */
export function buildRecallReminder(text) {
  return String(text ?? '').trim()
}

export function describeState(st) {
  if (st.gear === 0) return '铭心：关闭（未启用主动回忆）。'
  const head = st.gear === 2 ? '铭心：二档 · 已锁定（不可更改、不可关闭；每次思考/工具步骤前强制主动回忆）' : '铭心：一档（可调整、可关闭；每条用户消息开始时主动回忆一次）'
  return `${head}\n${st.armed ? (st.text ? '状态：待写入——发送新文字将替换现有锚点；再点一次按钮取消调整。' : '状态：待写入——请发送要模型牢记的文字；再点一次按钮取消。') : st.text ? `锚点：${st.text}` : '状态：尚未写入锚点。'}`
}

export function handleRecall(invocation, env = process.env) {
  const sessionId = invocation.agent?.session?.id
  if (!sessionId) return { kind: 'error', text: '铭心：无法确定当前会话' }
  const arg = String(invocation.rawInput ?? '').trim().toLowerCase()
  let result
  if (arg === '' || arg === 'status' || arg === '状态') {
    return { kind: 'success', text: describeState(readState(sessionId, env)) }
  }
  if (arg === 'arm' || arg === 'adjust' || arg === '调整') result = armFocus(sessionId, env)
  else if (arg === 'cancel' || arg === '取消') result = cancelArm(sessionId, env)
  else if (arg === 'close' || arg === 'off' || arg === '关闭') result = closeFocus(sessionId, env)
  else if (arg === 'lock' || arg === '锁定') result = lockFocus(sessionId, env)
  else return { kind: 'error', text: '用法：/recall [status|arm|adjust|cancel|close|lock]' }
  if (!result.ok) return { kind: 'error', text: `铭心：${result.error}` }
  return { kind: 'success', text: describeState({ gear: result.state.gear, armed: result.state.armed, text: result.state.text, lockedAt: result.state.lockedAt }) }
}

// 本进程记住每个会话上一轮已注入一档提醒的用户消息 key，保证一档 = 每条用户消息只提醒一次。
const lastGear1Turn = new Map()

export async function onPreStep(payload, next, env = process.env) {
  const decision = await next()
  if (!decision || decision.kind !== 'enter') return decision
  const sessionId = payload?.agent?.session?.id
  if (!sessionId) return decision
  const st = readState(sessionId, env)

  // 待写入（调整）状态：拦截下一条用户亲手发的文字，存为（或替换）锚点，并让模型当场主动回忆。
  if (st.gear === 1 && st.armed) {
    const text = extractUserText(payload.messages)
    if (!text) return decision
    const key = lastUserKey(payload.messages)
    st.text = text
    st.armed = false
    saveState(sessionId, st, env)
    lastGear1Turn.set(sessionId, key)
    const instruction = buildCaptureInstruction()
    const message = {
      id: randomUUID(), role: 'user', content: [{ type: 'text', text: instruction }],
      source: { kind: 'recall', form: 'snapshot', sections: [{ name: 'dsh-recall-capture', text: instruction }] },
    }
    return { ...decision, messages: [...decision.messages, message] }
  }

  if (st.gear === 0 || !st.text.trim()) return decision

  if (st.gear === 1) {
    const key = lastUserKey(payload.messages)
    if (!key || lastGear1Turn.get(sessionId) === key) return decision
    lastGear1Turn.set(sessionId, key)
  }
  // 一档：每条新用户消息一次；二档：每次 pre-step（每个思考/工具步骤）都注入。
  const instruction = buildRecallReminder(st.text)
  const message = {
    id: randomUUID(), role: 'user', content: [{ type: 'text', text: instruction }],
    source: { kind: 'recall', form: 'snapshot', sections: [{ name: st.gear === 2 ? 'dsh-recall-locked' : 'dsh-recall-gear1', text: instruction }] },
  }
  return { ...decision, messages: [...decision.messages, message] }
}

function startServer(ctx) {
  const server = http.createServer((req, res) => {
    const headers = { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const sessionId = url.searchParams.get('session') ?? ''
    const reply = (result, status = 200) => { res.writeHead(status, headers); res.end(JSON.stringify(result)) }
    if (url.pathname === '/healthz') return reply({ service: PLUGIN_NAME, name: '主动回忆', features: ['recall'], version: '0.2.0' })
    if (url.pathname === '/state') {
      if (!sessionId) return reply({ ok: false, error: 'missing session' }, 400)
      return reply({ ok: true, state: publicState(readState(sessionId)) })
    }
    if (url.pathname === '/click') {
      const r = clickAction(sessionId)
      return reply(r, r.ok ? 200 : 400)
    }
    if (url.pathname === '/action') {
      const action = String(url.searchParams.get('do') ?? '').toLowerCase()
      let r
      if (action === 'arm') r = armFocus(sessionId)
      else if (action === 'cancel') r = cancelArm(sessionId)
      else if (action === 'close') r = closeFocus(sessionId)
      else if (action === 'lock') r = lockFocus(sessionId)
      else r = { ok: false, error: 'unknown action' }
      return reply(r, r.ok ? 200 : 400)
    }
    return reply({}, 404)
  })
  let attempt = 0
  const listen = () => {
    if (attempt >= PORTS.length) { dbg('no free loopback port'); return }
    const port = PORTS[attempt]; attempt += 1
    const onError = (error) => { dbg('listen error on ' + port + ': ' + (error && error.message)); listen() }
    server.once('error', onError)
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', onError)
      dbg('sidecar listening on ' + port)
    })
  }
  listen()
  ctx.effect(() => () => { try { server.close() } catch { /* ignore */ } }, 'dsh-recall: sidecar')
}

export function apply(ctx) {
  try {
    dbg('apply start; keys=' + Object.keys(ctx || {}).join(','))
    ctx.commands.register({
      name: 'recall',
      description: '铭心（主动回忆）：查看/调整会话回忆锚点（一档可关可调，二档锁定）',
      input: { hint: '[status|arm|adjust|cancel|close|lock]' },
      handler: (invocation) => handleRecall(invocation),
    })
    dbg('command registered')
    if (typeof ctx.on === 'function') ctx.on('agent/pre-step', (payload, next) => onPreStep(payload, next))
    dbg('hook registered')
    if (typeof ctx.effect === 'function') startServer(ctx)
    dbg('apply done')
  } catch (error) {
    dbg('APPLY ERROR: ' + (error && error.stack ? error.stack : String(error)))
    throw error
  }
}
