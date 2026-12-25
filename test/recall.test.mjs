import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  readState, stateFile, armFocus, cancelArm, clickAction, closeFocus, lockFocus, onPreStep, handleRecall,
  extractUserText, recallHome,
} from '../index.js'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const userMsg = (text, id = 'm1') => ({ id, role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
const enter = async (decision) => decision
const step = (id, messages) => onPreStep({ agent: { session: { id } }, messages }, () => enter({ kind: 'enter', messages }))
const env = process.env

function withHome(fn) {
  return async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-recall-'))
    const old = env.RECALL_HOME
    env.RECALL_HOME = dir
    try { await fn(dir) } finally {
      if (old === undefined) delete env.RECALL_HOME
      else env.RECALL_HOME = old
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
}

test('recall: click cycles off → gear1 armed → off; gear state persists per session file', withHome(async (dir) => {
  assert.equal(readState('s1').gear, 0)
  let r = clickAction('s1')
  assert.equal(r.state.gear, 1)
  assert.equal(r.state.armed, true)
  assert.equal(r.state.canClose, true)
  assert.equal(r.state.canEdit, true)
  assert.ok(fs.existsSync(stateFile('s1')))
  r = clickAction('s1') // 一档还没有文字，再点一次取消 → off
  assert.equal(r.state.gear, 0)
  assert.equal(readState('s2').gear, 0, 'other sessions are isolated')
  assert.ok(recallHome().startsWith(dir))
}))

test('recall gear1: armed message is stored as anchor, model must actively recall immediately, then once per new user turn', withHome(async () => {
  armFocus('s1')
  const first = userMsg('根本目的：内容不能变少，只去重；形式服务于模型理解。', 'm1')
  const res = await step('s1', [first])
  assert.equal(res.messages.length, 2)
  const text1 = res.messages[1].content[0].text
  assert.match(text1, /【主动回忆】/)
  assert.match(text1, /已记住/)
  assert.ok(!text1.includes('内容不能变少'), 'capture turn only asks for a minimal acknowledgement')
  const st = readState('s1')
  assert.equal(st.gear, 1)
  assert.equal(st.armed, false)
  assert.ok(st.text.includes('内容不能变少'))

  // same user turn next model step: gear1 does not repeat
  const same = await step('s1', [first])
  assert.equal(same.messages.length, 1)

  // next user message (new id) → active recall reminder
  const next = userMsg('继续做下一批提示词', 'm2')
  const res2 = await step('s1', [first, next])
  assert.equal(res2.messages.length, 3) // two user messages in history + one recalled copy
  const text2 = res2.messages[2].content[0].text
  assert.equal(text2, st.text, 'recall content is EXACTLY the passage the user sent — no added words')
  assert.ok(!text2.includes('主动回忆'))
  // same turn again: no repeat (payload history unchanged, nothing appended)
  assert.equal((await step('s1', [first, next])).messages.length, 2)
}))

test('recall gear1: adjustable (replace text) and closable', withHome(async () => {
  armFocus('s1')
  await step('s1', [userMsg('旧锚点：不要压缩。', 'a1')])
  const adj = armFocus('s1')
  assert.equal(adj.ok, true)
  assert.equal(adj.state.armed, true)
  assert.equal(adj.state.canonical, undefined)
  // still has old text while armed; sending new message replaces it
  const res = await step('s1', [userMsg('新锚点：保留全部独有细节。', 'a2')])
  assert.equal(res.messages.length, 2)
  assert.match(res.messages[1].content[0].text, /已记住/)
  assert.equal(readState('s1').text, '新锚点：保留全部独有细节。')
  // cancel arm keeps old anchor
  armFocus('s1')
  cancelArm('s1')
  assert.equal(readState('s1').text, '新锚点：保留全部独有细节。')
  // close clears
  const closed = closeFocus('s1')
  assert.equal(closed.ok, true)
  assert.equal(closed.state.gear, 0)
  assert.equal(readState('s1').gear, 0)
  // off state injects nothing
  const quiet = await step('s1', [userMsg('普通聊天', 'a3')])
  assert.equal(quiet.messages.length, 1)
}))

test('recall gear2: locked — cannot change or close, and recalls on every step (same turn repeats)', withHome(async () => {
  armFocus('s1')
  const msg = userMsg('锁定锚点：永远先回到根本目的，再谈形式。', 'm1')
  await step('s1', [msg])
  const locked = lockFocus('s1')
  assert.equal(locked.ok, true)
  assert.equal(locked.state.gear, 2)
  assert.equal(locked.state.locked, true)
  assert.equal(locked.state.canClose, false)
  assert.equal(locked.state.canEdit, false)
  assert.equal(locked.state.frequency, 'every-step')

  // all mutation attempts are rejected/ignored
  assert.equal(closeFocus('s1').ok, false)
  assert.equal(armFocus('s1').ok, false)
  assert.equal(clickAction('s1').state.gear, 2)
  assert.equal(handleRecall({ agent: { session: { id: 's1' } }, rawInput: ' close' }).kind, 'error')
  assert.equal(handleRecall({ agent: { session: { id: 's1' } }, rawInput: ' arm' }).kind, 'error')
  assert.equal(readState('s1').text, '锁定锚点：永远先回到根本目的，再谈形式。')

  // every pre-step injects, even for the same user turn
  const anchor = '锁定锚点：永远先回到根本目的，再谈形式。'
  const r1 = await step('s1', [msg])
  assert.equal(r1.messages.length, 2)
  assert.equal(r1.messages[1].content[0].text, anchor, 'gear2 recall content is only the stored passage')
  const r2 = await step('s1', [msg])
  assert.equal(r2.messages.length, 2, 'gear2 repeats on the same step / same user turn')
  assert.equal(r2.messages[1].content[0].text, anchor)
  const r3 = await step('s1', [msg, userMsg('下一个任务', 'm2')])
  assert.equal(r3.messages.length, 3) // history of 2 + recalled copy
  assert.equal(r3.messages[2].content[0].text, anchor)
}))

test('recall: commands /recall arm/cancel/close/lock/status & lock requires text', withHome(async () => {
  const inv = (rawInput) => ({ agent: { session: { id: 'cmd' } }, rawInput })
  assert.match(handleRecall(inv('status')).text, /关闭/)
  assert.equal(handleRecall(inv('lock')).kind, 'error')
  assert.equal(handleRecall(inv('arm')).kind, 'success')
  assert.match(handleRecall(inv('status')).text, /待写入/)
  assert.equal(handleRecall(inv('cancel')).kind, 'success')
  assert.equal(readState('cmd').gear, 0)
  armFocus('cmd')
  await step('cmd', [userMsg('命令锚点', 'c1')])
  assert.equal(handleRecall(inv('lock')).kind, 'success')
  assert.equal(readState('cmd').gear, 2)
  assert.equal(handleRecall(inv('close')).kind, 'error')
  assert.match(handleRecall(inv('status')).text, /二档 · 已锁定/)
  assert.equal(readState('cmd').text, '命令锚点')
}))

test('recall client: a two-stop slider in the composer toolbar (right of 许愿/成片), no 铭 glyph', () => {
  const src = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
  assert.ok(src.includes("conversation.input.left"))
  assert.ok(src.includes("id: 'recall'"))
  assert.ok(src.includes('order: -50')) // right of wish-raw order -100
  assert.ok(src.includes("'data-rcl': 'slider'"))
  assert.ok(src.includes("'data-rcl': 'stop', 'data-stop': '1'"))
  assert.ok(src.includes("'data-rcl': 'stop', 'data-stop': '2'"))
  assert.ok(src.includes("'data-rcl': 'thumb'"))
  assert.ok(src.includes("'1'") && src.includes("'2'"))
  assert.ok(!src.includes("'data-rcl': 'glyph'"))
  assert.ok(!src.includes("h('span', { 'data-rcl': 'glyph' }, '铭')"))
  assert.ok(!src.includes('border-radius:50%'))
  assert.ok(src.includes('锁定到二档'))
  assert.ok(src.includes('调整内容'))
})
