import { drawServiceIconCanvas, serviceMonogram } from './icons.js'
import { linkHighlighted } from './flow-style.js'
import { CITY_REFRESH_MS, layoutCity, roofHeight, stableHash } from './city-layout.js'
import { cityScene } from './city-scene.js'

export { CITY_REFRESH_MS, DISK_RADIUS, buildingAppearance, buildStreetPath, layoutCity, riverCenterX, riverEastX, riverWestX } from './city-layout.js'

const START = -0.51
const TAU = Math.PI * 2
const clamp = (n, min, max) => Math.max(min, Math.min(n, max))
const contains = (rect, x, y) => Math.abs(rect.x - x) <= rect.w / 2 && Math.abs(rect.y - y) <= rect.h / 2
const overlaps = (a, b, pad) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + pad && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + pad

export function placeCityLabels(items, width, height, previous = new Map()) {
  const placed = []
  for (const item of items) {
    const { id, anchor, w, h } = item
    const old = previous.get(id)
    const candidates = [[0, -h], [-w * 0.5, -h], [w * 0.5, -h], [-w * 0.65, 0], [w * 0.65, 0]]
    if (old && Math.abs(old[1]) <= h * 2 + 4) candidates.unshift(old)
    let label
    for (let row = 0; !label && row <= Math.ceil(height / (h + 4)); row++) {
      const offsets = row ? [0, -0.8, 0.8, -1.6, 1.6].flatMap(dx =>
        [[dx * w, -h - row * (h + 4)], [dx * w, -h + row * (h + 4)]]) : candidates
      for (const [dx, dy] of offsets) {
        const x = clamp(anchor.x + dx, w / 2 + 6, width - w / 2 - 6)
        const y = clamp(anchor.y + dy, 40 + h / 2, height - 37 - h / 2)
        const option = { ...item, x, y, dx, dy }
        if (placed.some(other => overlaps(option, other, 3))) continue
        if (row === 0 && items.some(other => other.id !== id && contains(option, other.anchor.x, other.anchor.y))) continue
        label = option
        break
      }
    }
    if (!label) {
      // At minimum width, pack the full set in rows if no nearby space remains.
      const cols = Math.ceil(items.length / Math.floor((height - 77) / (h + 4)))
      const cell = (width - 12) / cols
      return items.slice().sort((a, b) => a.anchor.y - b.anchor.y).map((l, i) => ({
        ...l, w: Math.min(l.w, cell - 4), x: 6 + (i % cols + 0.5) * cell,
        y: 40 + h / 2 + Math.floor(i / cols) * (h + 4), dx: 0, dy: -h,
      }))
    }
    placed.push(label)
  }
  return placed
}

export function mountCity(canvas, { onSelect, onHover, onTip } = {}) {
  const ctx = canvas.getContext('2d')
  let width = 800, height = 600, scale = 1, cx = 400, cy = 320
  let rot = START, zoom = 1, autoRotate = true
  let buildings = [], routes = [], vehicles = [], hits = [], labels = [], arcs = []
  let alertNames = new Set()
  let activeId = null, hoveredId = null, showLabels = true, filtered = false
  let drag = null, lastFrame = 0, elapsed = 0, lastDataAt = 0, pendingGraph = null
  let dirty = true, lastAnimate = false, background
  const slotMemory = { west: new Map(), east: new Map() }
  const offsets = new Map()

  function applyGraph(graph, now, temporary = false) {
    const memory = temporary ? structuredClone(slotMemory) : slotMemory
    const layout = layoutCity(graph, buildings, { slotMemory: memory, now })
    buildings = layout.buildings
    routes = layout.routes
    const old = new Map(vehicles.map(v => [v.key, v.phase]))
    vehicles = []
    for (const route of routes) {
      for (const reverse of [false, true]) {
        const rate = reverse ? route.received : route.sent
        if (!rate) continue
        const key = route.id + (reverse ? '/in' : '/out')
        vehicles.push({ key, route, reverse, phase: old.get(key) ?? stableHash(key) / 2 ** 32,
          speed: (0.00032 + route.share * 0.00029) / route.length })
      }
    }
    vehicles.sort((a, b) => b.route.rate - a.route.rate)
    lastDataAt = now
    pendingGraph = null
    dirty = true
  }

  function drawRoutes(focus, anchors, animate) {
    const links = routes.filter(r => linkHighlighted(r, focus)).sort((a, b) => a.rate - b.rate)
    for (const r of links) {
      const a = anchors.get(r.from), b = anchors.get(r.to)
      const lift = clamp(Math.hypot(a.x - b.x, a.y - b.y) * 0.36, 54, 162)
      const apex = Math.max(18, Math.min(a.y, b.y) - lift)
      const loop = r.from === r.to ? 60 : 0
      const left = a.x - loop, right = b.x + loop
      const color = r.local ? '#2464dc' : '#00a383'
      const curve = new Path2D()
      curve.moveTo(a.x, a.y)
      curve.bezierCurveTo(left, apex, right, apex, b.x, b.y)
      arcs.push({ id: r.id, curve })
      ctx.lineWidth = 5 + r.share * 2; ctx.strokeStyle = '#ffffffdf'; ctx.stroke(curve)
      ctx.lineWidth -= 2.8; ctx.strokeStyle = color; ctx.stroke(curve)
      if (animate) for (const reverse of [true, false]) {
        if (!(reverse ? r.received : r.sent)) continue
        const t = (elapsed / 3100 + (reverse ? 0.43 : 0) + stableHash(r.id) / 2 ** 32) % 1
        const u = reverse ? 1 - t : t, v = 1 - u
        const x = v ** 3 * a.x + 3 * v * u * (v * left + u * right) + u ** 3 * b.x
        const y = v ** 3 * a.y + 3 * v * u * apex + u ** 3 * b.y
        ctx.beginPath(); ctx.arc(x, y, 3.2, 0, TAU)
        ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 1.5; ctx.stroke()
      }
    }
  }

  function drawLabels(anchors, related, focus) {
    const compact = width < 750 || height < 510
    ctx.font = '600 ' + (compact ? 10 : 11) + 'px -apple-system, system-ui, sans-serif'
    const padding = compact ? 24 : 30
    const items = buildings.filter(b => showLabels || related.has(b.id) || alertNames.has(b.fullName.toLocaleLowerCase())).map(b => {
      const anchor = anchors.get(b.id)
      const alert = alertNames.has(b.fullName.toLocaleLowerCase())
      const limit = width < 540 ? 9 : compact ? 14 : 17
      const name = b.name.length > limit ? b.name.slice(0, limit - 1) + '…' : b.name
      const w = Math.min(Math.ceil(ctx.measureText(name).width) + padding, width / 3 - 8)
      const h = compact ? 18 : 21
      return { id: b.id, b, name, alert, anchor, w, h }
    }).filter(({ anchor: p }) => p.x >= 0 && p.x <= width && p.y >= -24 && p.y < height)
      .sort((a, b) => a.b.slotIndex - b.b.slotIndex || a.id.localeCompare(b.id))
    labels = placeCityLabels(items, width, height, offsets)
    offsets.clear()
    for (const l of labels) {
      const { x, y, anchor, id } = l
      offsets.set(id, [l.dx, l.dy])
      if (focus && !related.has(id)) continue
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(anchor.x, anchor.y)
      ctx.strokeStyle = '#50758e9c'; ctx.lineWidth = 1; ctx.stroke()
      ctx.beginPath(); ctx.arc(anchor.x, anchor.y, l.alert ? 3.6 : 2, 0, TAU)
      ctx.fillStyle = l.alert ? '#e8473a' : '#6686a2'; ctx.fill()
    }
    ctx.textBaseline = 'middle'
    for (const { id, b, name, alert, x, y, w, h } of labels) {
      const selected = id === focus
      const accent = b.district === 'cloud' ? '#007e71' : '#1559b4'
      ctx.globalAlpha = !focus || related.has(id) || alert ? 1 : 0.42
      ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, 6)
      ctx.fillStyle = alert ? '#d94439' : selected ? accent : '#fffffff5'
      ctx.shadowColor = '#24466530'; ctx.shadowOffsetY = 2; ctx.shadowBlur = 5
      ctx.fill()
      ctx.shadowColor = 'transparent'
      ctx.strokeStyle = focus && related.has(id) ? accent : '#31557720'; ctx.lineWidth = 0.8; ctx.stroke()
      const icon = selected || alert ? '#ffffff' : accent
      const ix = x - w / 2 + (compact ? 10 : 12)
      if (!drawServiceIconCanvas(ctx, b.fullName, ix, y, compact ? 12 : 14, icon)) {
        ctx.save(); ctx.font = '700 9px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = icon
        ctx.fillText(serviceMonogram(b.fullName), ix, y + 0.5, 13); ctx.restore()
      }
      ctx.fillStyle = selected || alert ? '#ffffff' : '#203349'
      ctx.fillText(name, ix + (compact ? 9 : 11), y + 0.5, w - padding)
    }
    ctx.globalAlpha = 1
  }

  function draw(time, { fresh = true, warmingUp = false, reducedMotion = false } = {}) {
    const animate = Boolean(fresh && !warmingUp && !reducedMotion)
    if (pendingGraph && Date.now() - lastDataAt >= CITY_REFRESH_MS) applyGraph(pendingGraph, Date.now())
    if (!dirty && animate === lastAnimate && (!animate || time - lastFrame < 30)) return
    const dt = lastFrame ? clamp(time - lastFrame, 0, 64) : 0
    lastFrame = time; lastAnimate = animate; dirty = false
    const focus = activeId
    if (animate) {
      elapsed += dt
      if (autoRotate && !drag && !focus) rot += dt * 0.000007
      for (const v of vehicles) v.phase = (v.phase + v.speed * dt) % 1
    }
    ctx.fillStyle = background
    ctx.fillRect(0, 0, width, height)
    arcs = []
    if (!buildings.length) { hits = []; labels = []; return }
    const related = new Set(focus ? [focus] : [])
    for (const r of routes) if (linkHighlighted(r, focus)) { related.add(r.from); related.add(r.to) }
    const scene = cityScene(ctx, rot)
    const sc = scale * zoom
    const screen = p => ({ x: cx + p.x * sc, y: cy + p.y * sc })
    const anchors = new Map()
    for (const b of buildings) {
      b.displayH += (b.h - b.displayH) * (animate ? 1 - Math.exp(-dt / 330) : 1)
      anchors.set(b.id, screen(scene.project(b.wx * 100, b.wy * 100, roofHeight(b))))
    }
    ctx.save()
    ctx.translate(cx, cy); ctx.scale(sc, sc)
    hits = scene.draw(buildings, vehicles, elapsed).map(p => ({ ...p, ...screen(p), w: p.w * sc, h: p.h * sc }))
    ctx.restore()
    if (focus) drawRoutes(focus, anchors, animate)
    drawLabels(anchors, related, focus)
  }

  function hitTest(e) {
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left, y = e.clientY - rect.top
    const label = labels.find(l => contains(l, x, y))
    if (label) return label.id
    if (arcs.length) {
      ctx.save(); ctx.resetTransform(); ctx.lineWidth = 10
      const arc = arcs.findLast(a => ctx.isPointInStroke(a.curve, x, y))
      ctx.restore()
      if (arc) return arc.id
    }
    for (let i = hits.length - 1; i >= 0; i--) if (contains(hits[i], x, y)) return hits[i].id
    return null
  }
  function hover(id) {
    if (id === hoveredId) return
    hoveredId = id; dirty = true
    canvas.style.cursor = id ? 'pointer' : ''
    onHover?.(id); onTip?.(id)
  }
  const events = {
    pointerdown(e) {
      if (e.button !== 0) return
      drag = { x: e.clientX, angle: rot, moved: false, id: hitTest(e) }
      canvas.setPointerCapture?.(e.pointerId)
    },
    pointermove(e) {
      if (!drag) return hover(hitTest(e))
      const dx = e.clientX - drag.x
      if (!drag.moved && Math.abs(dx) < 4) return
      drag.moved = true; hover(null)
      rot = drag.angle + dx * 0.006
      dirty = true
    },
    pointerup() {
      if (drag && !drag.moved) onSelect?.(drag.id)
      drag = null
    },
    pointercancel() { drag = null; hover(null) },
    pointerleave() { hover(null) },
    wheel(e) {
      e.preventDefault()
      zoom = clamp(zoom * Math.exp(-e.deltaY * 0.001), 0.7, 1.8)
      dirty = true
    },
  }
  for (const [event, handler] of Object.entries(events)) canvas.addEventListener(event, handler, { passive: false })

  return {
    resize(w, h) {
      width = w; height = h
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      scale = Math.min((width - 46) / 740, (height - 66) / 560)
      cx = width / 2; cy = height * 0.548
      background = ctx.createLinearGradient(0, 0, 0, height)
      background.addColorStop(0, '#f9fcff'); background.addColorStop(0.7, '#edf6fc'); background.addColorStop(1, '#f7fbff')
      offsets.clear(); dirty = true
    },
    update(graph, alerts = [], { force = false } = {}) {
      alertNames = new Set(alerts.filter(a => !a.muted).map(a => String(a.program ?? '').toLocaleLowerCase()))
      const now = Date.now()
      if (force || filtered || !buildings.length || !graph.nodes.length || now - lastDataAt >= CITY_REFRESH_MS) applyGraph(graph, now, force)
      else pendingGraph = graph
      filtered = force
      dirty = true
    },
    setLabels(enabled) { showLabels = enabled; offsets.clear(); dirty = true },
    highlight(active) {
      if (activeId !== active) dirty = true
      activeId = active
    },
    setOrbit(enabled) { autoRotate = Boolean(enabled) },
    reset() { rot = START; zoom = 1; offsets.clear(); dirty = true },
    draw,
    destroy() {
      for (const [event, handler] of Object.entries(events)) canvas.removeEventListener(event, handler)
    },
  }
}
