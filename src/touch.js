const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

export function bindTreeInput(canvas, { getTree, reduced, perform, onTap, onDragStart }) {
  const points = new Map()
  let pair, dragging, started, tap

  function reset() {
    if (dragging) getTree().rotate(0)
    points.clear()
    pair = null
    dragging = false
  }

  function down(id, x, y, time) {
    if (!getTree()) return
    if (!points.size) {
      started = time
      tap = true
    } else if (pair) {
      // A third finger, or replacing one finger midway, cancels the gesture.
      reset()
      return
    }
    points.set(id, { x, y, start: { x, y }, time })
    if (points.size !== 2) return
    if (dragging) getTree().rotate(0)
    dragging = false
    const [a, b] = points.values()
    pair = { a, b, span: distance(a, b), direction: 0 }
  }

  function move(id, x, y, time) {
    const p = points.get(id)
    if (!p) return
    const dx = x - p.x
    p.x = x
    p.y = y
    if (distance(p, p.start) > 12) tap = false
    if (pair) {
      // Stay in two-finger mode until both fingers lift to avoid a stray tap.
      if (points.size < 2) return
      const span = distance(pair.a, pair.b)
      const delta = span - pair.span
      if (Math.sign(delta) === pair.direction) {
        pair.span = span
      } else if (Math.abs(delta) >= 28) {
        tap = false
        pair.direction = Math.sign(delta)
        pair.span = span
        perform(delta > 0 ? 'scatter' : 'gather')
      }
      return
    }
    if (!dragging) {
      if (Math.abs(x - p.start.x) <= 7) return
      dragging = true
      tap = false
      onDragStart()
    }
    const angle = dx * 6 / Math.min(canvas.clientWidth, canvas.clientHeight)
    p.speed = angle / Math.max(12, time - p.time)
    p.time = time
    getTree().rotate(angle, true)
  }

  function up(id, x, y, time) {
    const p = points.get(id)
    if (!p) return
    points.delete(id)
    if (distance({ x, y }, p.start) > 12) tap = false
    if (points.size) return
    const tree = getTree()
    if (pair) {
      if (tap && time - started < 440) {
        perform('firework', (pair.a.x + pair.b.x) / 2, (pair.a.y + pair.b.y) / 2)
      }
    } else if (dragging) {
      const speed = time - p.time < 80 && !reduced.matches ? p.speed : 0
      tree.rotate(Math.max(-2, Math.min(2, speed * 112)))
    } else if (tap) onTap(x, y)
    dragging = false
    pair = null
  }

  window.addEventListener('blur', reset)
  window.addEventListener('pagehide', reset)
  document.addEventListener('visibilitychange', reset)
  if (window.PointerEvent) {
    // A tap is handled on pointerup. Suppress the emulated click that can
    // otherwise land on a newly revealed button under the same finger.
    canvas.addEventListener('touchend', e => {
      if (e.cancelable) e.preventDefault()
    }, { passive: false })
    canvas.addEventListener('pointerdown', e => {
      if (e.button || (!e.isPrimary && !points.size)) return
      canvas.setPointerCapture?.(e.pointerId)
      down(e.pointerId, e.clientX, e.clientY, e.timeStamp)
    })
    window.addEventListener('pointermove', e => move(e.pointerId, e.clientX, e.clientY, e.timeStamp))
    window.addEventListener('pointerup', e => up(e.pointerId, e.clientX, e.clientY, e.timeStamp))
    const cancel = e => { if (points.has(e.pointerId)) reset() }
    canvas.addEventListener('lostpointercapture', cancel)
    window.addEventListener('pointercancel', cancel)
  } else {
    // Older embedded browsers expose Touch Events without Pointer Events.
    for (const [type, handler] of [['touchstart', down], ['touchmove', move], ['touchend', up]]) {
      canvas.addEventListener(type, e => {
        if (e.cancelable) e.preventDefault()
        for (const t of e.changedTouches) handler(t.identifier, t.clientX, t.clientY, e.timeStamp)
      }, { passive: false })
    }
    canvas.addEventListener('touchcancel', reset)
    canvas.addEventListener('mousedown', e => { if (!e.button) down(0, e.clientX, e.clientY, e.timeStamp) })
    window.addEventListener('mousemove', e => move(0, e.clientX, e.clientY, e.timeStamp))
    window.addEventListener('mouseup', e => up(0, e.clientX, e.clientY, e.timeStamp))
  }
}
