/**
 * dsh-recall — 浏览器半边：「铭心」文字按钮（与「许愿」「成片」同款胶囊样式），在它们右边。
 * 平时就是两个字的「铭心」；点一下闪光 → 一档待写入（滑块脉冲闪烁），下一条你发送的那段话被记住。
 * 一档（蓝，可调整、可关闭）：点按钮打开面板，里面是两档滑块（一档｜二档）＋调整内容/关闭/锁定到二档。
 * 二档（琥珀，已锁定）：不可更改、不可关闭；每次思考/工具步骤前都强制回忆，且回忆内容只有你发来的那段话。
 */
window.__ModuleLoader__.load({
  id: 'dsh-recall',
  factory: (require) => {
    const react = require('react')
    const { useState, useEffect, useRef } = react
    const h = react.createElement
    const PORTS = Array.from({ length: 20 }, (_, i) => 8821 + i)

    const CSS = [
      '[data-rcl="wrap"]{position:relative;display:inline-flex;align-items:center;height:24px;vertical-align:middle}',
      '[data-rcl="btn"]{appearance:none;position:relative;z-index:1;height:24px;padding:0 11px;margin:0;box-sizing:border-box;',
      'border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.26));border-radius:var(--dsw-radius-lg,12px);',
      'background:var(--dsw-alias-button-ghost-active-fill,transparent);color:var(--dsw-alias-label-secondary,inherit);',
      'font:inherit;font-size:12px;line-height:22px;font-weight:500;cursor:pointer;white-space:nowrap;user-select:none;',
      'transition:background .18s ease,color .18s ease,box-shadow .25s ease,border-color .18s ease,transform .12s ease}',
      '[data-rcl="btn"]:hover{background:var(--dsw-alias-button-ghost-active-fill,rgba(128,128,128,.14));color:var(--dsw-alias-label-primary,inherit)}',
      '[data-rcl="btn"]:active{transform:scale(.96)}',
      '[data-rcl="btn"]:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}',
      '[data-rcl="btn"][data-gear="1"]{color:var(--dsw-alias-brand-primary,#4d6bfe);border-color:var(--dsw-alias-brand-primary,#4d6bfe);',
      'box-shadow:0 0 12px 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 40%,transparent)}',
      '[data-rcl="btn"][data-gear="1"][data-armed="true"]{background:var(--dsw-alias-brand-primary,#4d6bfe);color:var(--dsw-alias-label-primary-foreground,#fff);border-color:transparent;',
      'animation:rcl-pulse 1.15s ease-in-out infinite}',
      '[data-rcl="btn"][data-gear="2"]{background:#d97706;color:#fff;border-color:transparent;box-shadow:0 0 14px 2px rgba(217,119,6,.55)}',
      '@keyframes rcl-pulse{0%,100%{box-shadow:0 0 8px 2px color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 50%,transparent);filter:brightness(1)}50%{box-shadow:0 0 20px 6px color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 78%,transparent);filter:brightness(1.12)}}',
      '@media (prefers-reduced-motion:reduce){[data-rcl="btn"][data-gear="1"][data-armed="true"]{animation:none}}',
      '[data-rcl="hint"]{position:absolute;bottom:calc(100% + 8px);left:0;width:max-content;max-width:280px;white-space:normal;padding:7px 10px;border-radius:9px;',
      'background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#111);border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));',
      'box-shadow:0 10px 28px rgba(15,23,42,.2);font:inherit;font-weight:400;font-size:12px;line-height:1.5;z-index:2147483000;pointer-events:none;text-align:left}',
      '[data-rcl="panel"]{position:absolute;bottom:calc(100% + 8px);left:0;width:312px;max-width:calc(100vw - 24px);box-sizing:border-box;padding:12px 13px 11px;z-index:2147483001;',
      'background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#111);border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));',
      'border-radius:14px;box-shadow:0 16px 44px rgba(15,23,42,.24);font:inherit;font-weight:400;font-size:12px;line-height:1.55;text-align:left}',
      '[data-rcl="ptitle"]{font-weight:700;font-size:13px;margin:0 0 5px}',
      '[data-rcl="pnote"]{color:var(--dsw-alias-label-secondary,inherit);font-size:11px;line-height:1.55;margin:0 0 9px}',
      '[data-rcl="slider"]{position:relative;display:inline-flex;align-items:center;width:132px;height:28px;box-sizing:border-box;padding:2px;border-radius:14px;',
      'border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.07));user-select:none;margin:0 0 10px}',
      '[data-rcl="thumb"]{position:absolute;top:2px;left:2px;width:63px;height:22px;border-radius:11px;background:var(--dsw-alias-brand-primary,#4d6bfe);',
      'opacity:0;transform:translateX(0);transition:transform .18s cubic-bezier(.3,.7,.3,1),opacity .18s ease,background .18s ease;box-shadow:0 1px 4px rgba(15,23,42,.22);pointer-events:none}',
      '[data-rcl="slider"][data-gear="0"] [data-rcl="thumb"]{opacity:.3;background:var(--dsw-alias-label-tertiary,#94a3b8)}',
      '[data-rcl="slider"][data-gear="1"] [data-rcl="thumb"]{opacity:1;transform:translateX(0)}',
      '[data-rcl="slider"][data-gear="2"] [data-rcl="thumb"]{opacity:1;background:#d97706;transform:translateX(64px);box-shadow:0 0 10px 2px rgba(217,119,6,.5)}',
      '[data-rcl="stop"]{position:relative;z-index:1;flex:1 1 0;height:100%;margin:0;padding:0;border:0;background:transparent;font:inherit;font-size:12px;font-weight:500;',
      'color:var(--dsw-alias-label-secondary,inherit);cursor:pointer;opacity:.75;transition:color .15s ease,opacity .15s ease}',
      '[data-rcl="stop"]:hover{opacity:1}',
      '[data-rcl="stop"]:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:-2px;border-radius:10px}',
      '[data-rcl="slider"][data-gear="1"] [data-rcl="stop"][data-stop="1"],',
      '[data-rcl="slider"][data-gear="2"] [data-rcl="stop"][data-stop="2"]{color:#fff;opacity:1}',
      '[data-rcl="ptext"]{margin:0 0 9px;padding:8px 9px;max-height:120px;overflow:auto;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.09));white-space:pre-wrap;word-break:break-word;font-size:12px}',
      '[data-rcl="ptext"][data-empty="true"]{color:var(--dsw-alias-label-tertiary,rgba(128,128,128,.9));font-style:italic}',
      '[data-rcl="pbtns"]{display:flex;flex-wrap:wrap;gap:6px}',
      '[data-rcl="pbtn"]{appearance:none;height:26px;padding:0 10px;border-radius:var(--dsw-radius-md,8px);border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));background:transparent;color:var(--dsw-alias-label-secondary,inherit);font:inherit;font-size:12px;cursor:pointer}',
      '[data-rcl="pbtn"]:hover{background:var(--dsw-alias-button-ghost-active-fill,rgba(128,128,128,.14));color:var(--dsw-alias-label-primary,inherit)}',
      '[data-rcl="pbtn"][data-danger="true"]{border-color:#d97706;color:#b45309}',
      '[data-rcl="pbtn"][data-danger="true"]:hover{background:rgba(217,119,6,.12);color:#92400e}',
    ].join('')

    let cachedBase = null
    async function findServer() {
      if (cachedBase) return cachedBase
      const probes = await Promise.all(PORTS.map(async (port) => {
        try {
          const res = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(800) })
          if (!res.ok) return null
          const data = await res.json()
          return data && data.service === 'dsh-recall' ? `http://127.0.0.1:${port}` : null
        } catch { return null }
      }))
      cachedBase = probes.find(Boolean) || ''
      return cachedBase || null
    }
    async function callApi(sessionId, route, query = '') {
      const base = await findServer().catch(() => null)
      if (!base) return null
      try {
        const res = await fetch(`${base}${route}?session=${encodeURIComponent(sessionId)}${query}`, { signal: AbortSignal.timeout(1600) })
        return await res.json().catch(() => ({}))
      } catch { return null }
    }

    function RecallButton(props) {
      const { recall } = props
      const [state, setState] = useState(null)
      const [open, setOpen] = useState(false)
      const [hintMsg, setHintMsg] = useState('')
      const [busy, setBusy] = useState(false)
      const wrapRef = useRef(null)
      const busyRef = useRef(false)
      const hintTimer = useRef(null)

      useEffect(() => {
        let alive = true
        const tick = () => {
          if (!alive || !recall) return
          Promise.resolve(recall.state()).then((d) => {
            if (alive && d && d.ok && d.state) setState(d.state)
          }).catch(() => {})
        }
        tick()
        const timer = setInterval(tick, 800)
        return () => { alive = false; clearInterval(timer); if (hintTimer.current) clearTimeout(hintTimer.current) }
      }, [recall])

      useEffect(() => {
        if (!open || typeof document === 'undefined') return undefined
        const onDown = (e) => {
          if (wrapRef.current && e.target instanceof Node && !wrapRef.current.contains(e.target)) setOpen(false)
        }
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
        document.addEventListener('mousedown', onDown, true)
        document.addEventListener('keydown', onKey, true)
        return () => {
          document.removeEventListener('mousedown', onDown, true)
          document.removeEventListener('keydown', onKey, true)
        }
      }, [open])

      const gear = state?.gear ?? 0
      const armed = Boolean(state?.armed)
      const text = state?.text ?? ''

      const flash = (message) => {
        setHintMsg(message)
        if (typeof window !== 'undefined') {
          if (hintTimer.current) clearTimeout(hintTimer.current)
          hintTimer.current = setTimeout(() => setHintMsg(''), 2800)
        }
      }

      const run = async (fn) => {
        if (busyRef.current || !recall) return null
        busyRef.current = true
        setBusy(true)
        try {
          const res = await fn()
          if (res && res.state) setState(res.state)
          if (res && res.ok === false && res.error) flash(res.error)
          return res
        } catch { return null } finally {
          busyRef.current = false
          setBusy(false)
        }
      }

      // 顶部「铭心」按钮：熄灭→点一下开启一档待写入（闪光）；一档待写入→再点取消；一档/二档已写入→打开面板
      const onClick = async () => {
        if (!recall) return
        if (gear === 0) { setOpen(false); await run(() => recall.click()); return }
        if (gear === 1 && armed) { await run(() => recall.click()); return }
        if (gear === 1 || gear === 2) { setOpen((o) => !o); return }
      }

      const doAction = async (doName) => {
        const res = await run(() => recall.action(doName))
        if (res && res.ok) setOpen(false)
      }

      // 面板里的两档滑块
      const onStop1 = async () => {
        if (!recall) return
        if (gear === 2) { flash('二档已锁定：不可更改、不可关闭。'); return }
        if (gear === 1) { await doAction('arm'); return } // 一档：调整内容（下一条发送的新文字替换锚点）
      }
      const onStop2 = async () => {
        if (!recall) return
        if (gear === 2) return
        if (gear === 1 && text) { await doAction('lock'); return }
        flash('一档还没有写入内容，先点「一档」写入要记住的那段话')
      }

      const hintText = armed
        ? (text ? '一档 · 待调整：下一条发送的新文字会替换锚点；再点「铭心」取消' : '一档 · 待写入：现在发送要牢牢记住的那段话；再点「铭心」取消')
        : hintMsg

      let panel = null
      if (open && state) {
        const locked = gear === 2
        panel = h('div', { 'data-rcl': 'panel', role: 'dialog', 'aria-label': '铭心 · 主动回忆' },
          h('div', { 'data-rcl': 'ptitle' }, locked ? '铭心 · 二档 · 已锁定' : '铭心 · 一档 · 可调整'),
          h('div', { 'data-rcl': 'pnote' }, locked
            ? '已锁定：不可更改、不可关闭。每次思考、调用工具或输出前都会强制回忆；回忆内容只有你发来的那段话本身。'
            : '滑块分两档：一档（蓝）每条用户消息开始时回忆一次，可调整内容、可关闭；二档（琥珀）锁定后不可更改、不可关闭，每个思考/工具步骤前都强制回忆。回忆内容只有你发来的那段话本身。'),
          h('span', { 'data-rcl': 'slider', 'data-gear': String(gear), role: 'group', 'aria-label': '回忆档位' },
            h('span', { 'data-rcl': 'thumb', 'aria-hidden': 'true' }),
            h('button', { type: 'button', 'data-rcl': 'stop', 'data-stop': '1', title: locked ? '二档已锁定' : '一档：可调整、可关闭', onClick: onStop1 }, '一档'),
            h('button', { type: 'button', 'data-rcl': 'stop', 'data-stop': '2', title: '二档：锁定，不可更改、不可关闭，回忆频率更高', onClick: onStop2 }, '二档'),
          ),
          text
            ? h('div', { 'data-rcl': 'ptext' }, text)
            : h('div', { 'data-rcl': 'ptext', 'data-empty': 'true' }, '还没有写入内容。'),
          locked ? null : h('div', { 'data-rcl': 'pbtns' },
            h('button', { type: 'button', 'data-rcl': 'pbtn', onClick: () => doAction('arm') }, text ? '调整内容' : '写入内容'),
            h('button', { type: 'button', 'data-rcl': 'pbtn', onClick: () => doAction('close') }, '关闭'),
            h('button', { type: 'button', 'data-rcl': 'pbtn', 'data-danger': 'true', onClick: () => doAction('lock'), title: '锁定后不可更改、不可关闭' }, '锁定到二档'),
          ),
        )
      }

      const title = gear === 0
        ? '铭心：点一下开启一档，然后发送要我牢记的那段话'
        : gear === 1 && armed
          ? (text ? '铭心·一档待调整：发送新文字替换锚点；再点一次取消' : '铭心·一档待写入：现在发送要我牢记的那段话；再点一次取消')
          : gear === 1
            ? '铭心·一档（可调整、可关闭）：点击打开两档滑块面板'
            : '铭心·二档已锁定：不可更改、不可关闭，每次思考/工具步骤前强制回忆'

      return h(react.Fragment, null,
        h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
        h('span', { ref: wrapRef, 'data-rcl': 'wrap' },
          h('button', {
            'data-rcl': 'btn', type: 'button', 'data-gear': String(gear), 'data-armed': armed ? 'true' : 'false',
            title, 'aria-label': title, 'aria-expanded': open ? 'true' : 'false', 'aria-haspopup': 'dialog',
            disabled: busy ? true : undefined,
            onClick,
          }, '铭心'),
          hintText ? h('div', { 'data-rcl': 'hint' }, hintText) : null,
          panel,
        ),
      )
    }

    function apply(ctx) {
      ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
        name: 'conversation.input.left',
        id: 'recall',
        order: -50, // 在 dsh-wish-raw 的「许愿」「成片」（order -100）右边
        inject: (sessionId) => ({
          recall: {
            state: () => callApi(sessionId, '/state'),
            click: () => callApi(sessionId, '/click'),
            action: (doName) => callApi(sessionId, '/action', `&do=${encodeURIComponent(doName)}`),
          },
        }),
      }, RecallButton))
    }

    return { name: 'dsh-recall-client', inject: ['slots'], apply, RecallButton }
  },
})
