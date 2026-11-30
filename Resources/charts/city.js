import { drawServiceIconCanvas, serviceMonogram } from './icons.js'
import { shortName } from './flow-style.js'

const WEST_SLOTS = [
  { gx: 1, gy: 1, style: 'artdeco', color: ['#fbfcfe', '#dce5f0', '#9eb2c7'] },
  { gx: 2, gy: 2, style: 'dome', color: ['#f8f4ec', '#e4dac8', '#baa992'] },
  { gx: 1, gy: 3, style: 'flatiron', color: ['#f7f1e7', '#e2d4be', '#b6a182'] },
  { gx: 0, gy: 2, style: 'glass_slant', color: ['#e8f2ff', '#a5ccfb', '#316ec9'] },
  { gx: 2, gy: 4, style: 'brick_loft', color: ['#f6e4d8', '#dba98e', '#a96e50'] },
  { gx: 0, gy: 4, style: 'terrace', color: ['#ecf2f8', '#c2d3e6', '#7c97b5'] },
  { gx: 0, gy: 1, style: 'brick_loft', color: ['#f5ece2', '#dcc5af', '#b08e70'] },
  { gx: 2, gy: 1, style: 'terrace', color: ['#e8eef5', '#bfd0e2', '#7c95b0'] },
]

const EAST_SLOTS = [
  { gx: 5.2, gy: 1.0, style: 'glass_slant', color: ['#e0fbf2', '#7fe2c3', '#009c77'] },
  { gx: 6.3, gy: 1.2, style: 'artdeco', color: ['#e6faf1', '#7edbb4', '#06885d'] },
  { gx: 5.3, gy: 2.2, style: 'terrace', color: ['#dcf8f5', '#76dfd4', '#0d9185'] },
  { gx: 6.3, gy: 2.4, style: 'dome', color: ['#e3f5ff', '#8bd4fa', '#0c82c4'] },
  { gx: 5.2, gy: 3.6, style: 'flatiron', color: ['#e8fceb', '#98e6aa', '#1e9952'] },
  { gx: 6.3, gy: 3.8, style: 'brick_loft', color: ['#eef2f6', '#becbd9', '#5f7288'] },
  { gx: 5.3, gy: 4.5, style: 'terrace', color: ['#dffaf0', '#82e2c0', '#009c77'] },
  { gx: 6.3, gy: 4.5, style: 'glass_slant', color: ['#e3f0ff', '#88bbfa', '#1f5cc6'] },
]

const AMBIENT_BLOCKS = [
  { gx: 0.08, gy: 3.08, s: 0.46, h: 18, garden: true, c: ['#faf6ef', '#e8dfd2', '#cfc3b2'] },
  { gx: 1.08, gy: 2.08, s: 0.44, h: 18, garden: true, c: ['#f7f9fb', '#e2e8f0', '#c6d2df'] },
  { gx: 1.08, gy: 4.08, s: 0.46, h: 20, garden: false, c: ['#faf6ef', '#e8dfd2', '#cfc3b2'] },
  { gx: 2.08, gy: 0.12, s: 0.44, h: 16, garden: true, c: ['#f7f9fb', '#e2e8f0', '#c6d2df'] },
  { gx: 2.08, gy: 3.08, s: 0.44, h: 18, garden: true, c: ['#faf6ef', '#e8dfd2', '#cfc3b2'] },
]

export function riverCenterX(gy) {
  return 3.92 + Math.sin(gy * 0.85 - 0.45) * 0.36 + Math.cos(gy * 0.42) * 0.08
}
export function riverWestX(gy) { return riverCenterX(gy) - 0.66 }
export function riverEastX(gy) { return riverCenterX(gy) + 0.66 }

const linkRate = l => (l.sent ?? 0) + (l.received ?? 0)

function assignSlots(nodes, slots, previousById) {
  const used = new Set()
  const chosen = new Map()
  const list = nodes.slice(0, slots.length)
  for (const n of list) {
    const prev = previousById.get(n.id)
    if (prev !== undefined && prev < slots.length && !used.has(prev)) {
      chosen.set(n.id, prev)
      used.add(prev)
    }
  }
  let cursor = 0
  for (const n of list) {
    if (chosen.has(n.id)) continue
    while (used.has(cursor) && cursor < slots.length) cursor++
    if (cursor < slots.length) {
      chosen.set(n.id, cursor)
      used.add(cursor)
    }
  }
  return list.map(n => ({ node: n, slotIndex: chosen.get(n.id) ?? 0 }))
}

export function buildStreetPath(bA, bB) {
  const ax = bA.gx + 0.38, ay = bA.gy + 0.38
  const bx = bB.gx + 0.38, by = bB.gy + 0.38
  const startY = Math.round(bA.gy) + 0.88
  const endY = Math.round(bB.gy) + 0.88
  const pts = [{ x: ax, y: ay }, { x: ax, y: startY }]
  const crosses = bA.district !== bB.district
  if (crosses) {
    const bridgeY = (ay + by) * 0.5 < 2.8 ? 1.88 : 3.88
    const appX = bA.district === 'mac' ? 2.88 : 5.02
    const extX = bB.district === 'mac' ? 2.88 : 5.02
    pts.push({ x: appX, y: startY }, { x: appX, y: bridgeY }, { x: extX, y: bridgeY }, { x: extX, y: endY })
  } else {
    pts.push({ x: bx, y: startY }, { x: bx, y: endY })
  }
  pts.push({ x: bx, y: by })
  return pts
}

export function layoutCity(graph, previous = []) {
  const nodes = graph?.nodes ?? []
  const links = graph?.links ?? []
  const loads = new Map()
  for (const l of links) {
    const r = linkRate(l)
    loads.set(l.from, (loads.get(l.from) ?? 0) + r)
    loads.set(l.to, (loads.get(l.to) ?? 0) + r)
  }
  const byLoad = (a, b) => (loads.get(b.id) ?? 0) - (loads.get(a.id) ?? 0) || a.name.localeCompare(b.name)
  const localNodes = nodes.filter(n => n.kind !== 'remote').sort(byLoad)
  const remoteNodes = nodes.filter(n => n.kind === 'remote').sort(byLoad)
  const maxLoad = Math.max(1, ...nodes.map(n => loads.get(n.id) ?? 0))

  const prevWest = new Map(previous.filter(b => b.district === 'mac').map(b => [b.id, b.slotIndex]))
  const prevEast = new Map(previous.filter(b => b.district === 'cloud').map(b => [b.id, b.slotIndex]))

  const buildings = []
  for (const { node, slotIndex } of assignSlots(localNodes, WEST_SLOTS, prevWest)) {
    const slot = WEST_SLOTS[slotIndex]
    const load = loads.get(node.id) ?? 0
    const share = Math.sqrt(load / maxLoad)
    buildings.push({
      id: node.id,
      name: shortName(node, 16),
      fullName: node.name,
      district: 'mac',
      slotIndex,
      gx: slot.gx,
      gy: slot.gy,
      h: Math.round(52 + share * 74),
      busy: share,
      load,
      style: slot.style,
      color: slot.color,
    })
  }
  for (const { node, slotIndex } of assignSlots(remoteNodes, EAST_SLOTS, prevEast)) {
    const slot = EAST_SLOTS[slotIndex]
    const load = loads.get(node.id) ?? 0
    const share = Math.sqrt(load / maxLoad)
    buildings.push({
      id: node.id,
      name: shortName(node, 16),
      fullName: node.name,
      district: 'cloud',
      slotIndex,
      gx: slot.gx,
      gy: slot.gy,
      h: Math.round(52 + share * 74),
      busy: share,
      load,
      style: slot.style,
      color: slot.color,
    })
  }

  const byId = new Map(buildings.map(b => [b.id, b]))
  const maxLink = Math.max(1, ...links.map(linkRate))
  const routes = []
  for (const l of links) {
    const bA = byId.get(l.from), bB = byId.get(l.to)
    if (!bA || !bB || bA.id === bB.id) continue
    const rate = linkRate(l)
    const share = rate / maxLink
    routes.push({
      id: l.id,
      from: l.from,
      to: l.to,
      fromName: bA.name,
      toName: bB.name,
      local: Boolean(l.local || (bA.district === 'mac' && bB.district === 'mac')),
      rate,
      color: (l.local || (bA.district === 'mac' && bB.district === 'mac')) ? 'blue' : 'yellow',
      size: share > 0.45 && rate > 0 ? 'truck' : 'cab',
      count: rate > 0 ? Math.max(1, Math.min(4, Math.ceil(share * 3.5))) : 1,
      active: rate > 0,
      pts: buildStreetPath(bA, bB),
    })
  }
  return { buildings, routes }
}

function samplePath(pts, u) {
  const segs = []
  let total = 0
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y)
    segs.push({ a: pts[i], b: pts[i + 1], len })
    total += len
  }
  let d = u * total
  for (const s of segs) {
    if (d <= s.len || s === segs[segs.length - 1]) {
      const k = s.len ? d / s.len : 0
      return {
        x: s.a.x + (s.b.x - s.a.x) * k,
        y: s.a.y + (s.b.y - s.a.y) * k,
        dx: s.b.x - s.a.x,
        dy: s.b.y - s.a.y,
      }
    }
    d -= s.len
  }
  return { x: pts[0].x, y: pts[0].y, dx: 1, dy: 0 }
}

export function mountCity(canvas, { onSelect, onHover, onTip } = {}) {
  const ctx = canvas.getContext('2d')
  let width = 800, height = 600, tile = 54, baseOx = 400, baseOy = 160
  let panX = 0, panY = 0, zoom = 1
  let buildings = [], routes = [], vehicles = [], hitBoxes = []
  let alertNames = new Set()
  let activeId = null, selectedId = null, hoveredId = null
  let dragging = false, dragMoved = false, dragStartX = 0, dragStartY = 0
  let lastFrame = 0
  const ferries = [
    { gy: 0.6, speed: 0.00018, dir: 1, col: '#f59e0b' },
    { gy: 4.3, speed: 0.00015, dir: -1, col: '#ffffff' },
  ]

  function iso(gx, gy, gz = 0) {
    const t = tile * zoom
    return {
      x: baseOx + panX + (gx - gy) * t,
      y: baseOy + panY + (gx + gy) * t * 0.52 - gz * zoom,
    }
  }

  function poly(coords, fill, stroke, lw = 1) {
    ctx.beginPath()
    for (let i = 0; i < coords.length; i++) {
      const p = iso(coords[i][0], coords[i][1], 0)
      if (i === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    }
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke() }
  }

  function syncVehicles() {
    const prevByKey = new Map(vehicles.map(v => [v.key, v]))
    const next = []
    routes.forEach((r, rIdx) => {
      for (let i = 0; i < r.count; i++) {
        const key = `${r.id}:${i}`
        const prev = prevByKey.get(key)
        next.push({
          key,
          route: r,
          u: prev ? prev.u : (i / r.count + rIdx * 0.13) % 1,
          speed: (r.size === 'truck' ? 0.000042 : 0.000056) + (rIdx % 3) * 0.000006,
          laneOffset: (rIdx % 2 ? 0.042 : -0.042),
        })
      }
    })
    vehicles = next
  }

  function drawTree(gx, gy, size = 4.4, col = '#2fa36b', hi = '#63d498') {
    const s = size * zoom
    const sh = iso(gx + 0.05, gy + 0.06, 0)
    ctx.beginPath(); ctx.ellipse(sh.x, sh.y, s * 0.95, s * 0.55, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(20,28,36,0.08)'; ctx.fill()
    const tr0 = iso(gx, gy, 0), tr1 = iso(gx, gy, size * 0.7)
    ctx.strokeStyle = '#8b6a4f'; ctx.lineWidth = Math.max(1.1, 1.4 * zoom)
    ctx.beginPath(); ctx.moveTo(tr0.x, tr0.y); ctx.lineTo(tr1.x, tr1.y); ctx.stroke()
    const p = iso(gx, gy, size * 1.2)
    ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill()
    ctx.beginPath(); ctx.arc(p.x - s * 0.28, p.y - s * 0.28, s * 0.42, 0, Math.PI * 2); ctx.fillStyle = hi; ctx.fill()
  }

  function drawGround(time, dt, animate) {
    const bg = ctx.createLinearGradient(0, 0, 0, height)
    bg.addColorStop(0, '#f9fbfe'); bg.addColorStop(1, '#eef3f9')
    ctx.fillStyle = bg; ctx.fillRect(0, 0, width, height)

    const steps = 32, yMin = -0.35, yMax = 5.45
    const westEdge = [], eastEdge = []
    for (let i = 0; i <= steps; i++) {
      const y = yMin + (i / steps) * (yMax - yMin)
      westEdge.push([riverWestX(y), y])
      eastEdge.push([riverEastX(y), y])
    }

    // Soft floating archipelago shadow
    ctx.save()
    ctx.globalAlpha = 0.08
    poly([[-0.18, yMin + 0.35], [7.42, yMin + 0.35], [7.42, yMax + 0.35], [-0.18, yMax + 0.35]], '#1e3a5f')
    ctx.restore()

    // Curved river
    poly([...westEdge, ...[...eastEdge].reverse()], '#b8def8')
    poly([...westEdge.map(([x, y]) => [x + 0.2, y]), ...[...eastEdge.map(([x, y]) => [x - 0.2, y])].reverse()], '#a6d3f5')

    // Animated water currents ONLY on river
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath()
      for (let i = 0; i <= steps; i++) {
        const y = yMin + (i / steps) * (yMax - yMin)
        const p = iso(riverCenterX(y) + k * 0.24, y, 0)
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y)
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.48)'
      ctx.lineWidth = 1.2 * zoom
      ctx.setLineDash([12 * zoom, 18 * zoom])
      ctx.lineDashOffset = animate ? -(time * 0.015) * (k === 0 ? 1.15 : 0.85) : 0
      ctx.stroke()
    }
    // Strictly reset dash & offset so road markings NEVER move
    ctx.setLineDash([])
    ctx.lineDashOffset = 0

    // Wooden piers
    for (const py of [0.95, 2.95]) {
      const wx = riverWestX(py)
      poly([[wx - 0.04, py - 0.08], [wx + 0.25, py - 0.08], [wx + 0.25, py + 0.08], [wx - 0.04, py + 0.08]], '#d4ae86', '#ad8862', 0.8)
    }

    // Gliding ferries
    for (const f of ferries) {
      if (animate) {
        f.gy += f.speed * dt * f.dir
        if (f.gy > 5.2) f.gy = 0.0
        if (f.gy < 0.0) f.gy = 5.2
      }
      const fx = riverCenterX(f.gy) + (f.dir > 0 ? -0.15 : 0.15)
      const p = iso(fx, f.gy, 1.2)
      const p2 = iso(riverCenterX(f.gy + f.dir * 0.15) + (f.dir > 0 ? -0.15 : 0.15), f.gy + f.dir * 0.15, 1.2)
      const ang = Math.atan2(p2.y - p.y, p2.x - p.x)
      ctx.save()
      ctx.translate(p.x, p.y); ctx.rotate(ang); ctx.scale(zoom, zoom)
      ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1.1
      ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-18, -4.5); ctx.moveTo(-6, 0); ctx.lineTo(-18, 4.5); ctx.stroke()
      ctx.fillStyle = f.col; ctx.beginPath(); ctx.roundRect(-7, -3, 14, 6, 3); ctx.fill()
      ctx.fillStyle = '#1e293b'; ctx.fillRect(-2, -1.5, 5, 3)
      ctx.restore()
    }

    // Warm cream-limestone floating islands
    const islandSlab = (coords, depth = 8) => {
      ctx.beginPath()
      for (let i = 0; i < coords.length; i++) {
        const p = iso(coords[i][0], coords[i][1], 0)
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y)
      }
      ctx.closePath()
      ctx.save(); ctx.translate(0, depth * zoom); ctx.fillStyle = '#d3cbbd'; ctx.fill(); ctx.restore()
      poly(coords, '#f6f1e7', '#dfd6c7', 1.1)
    }
    islandSlab([[-0.35, yMin], ...westEdge, [-0.35, yMax]], 8)
    islandSlab([...eastEdge, [7.35, yMax], [7.35, yMin]], 8)

    // Riverside promenades
    poly([...westEdge.map(([x, y]) => [x - 0.17, y]), ...[...westEdge].reverse()], '#d6f0e1')
    poly([...eastEdge, ...[...eastEdge.map(([x, y]) => [x + 0.15, y])].reverse()], '#d6f0e1')

    // City Park at (0, 0)
    poly([[0.02, 0.02], [0.84, 0.02], [0.84, 0.84], [0.02, 0.84]], '#ccefd9', '#abdcc0')
    poly([[0.30, 0.28], [0.58, 0.24], [0.62, 0.52], [0.34, 0.56]], '#b3daf7')
    drawTree(0.15, 0.18, 4.8, '#2c9b64', '#5bd091')
    drawTree(0.72, 0.18, 4.2, '#3bae75', '#72dda6')
    drawTree(0.18, 0.72, 4.5, '#e39b28', '#f9c761')
    drawTree(0.72, 0.72, 4.5, '#258a57', '#50c286')
    for (const [i, ty] of [0.5, 1.35, 2.55, 3.35, 4.65].entries()) {
      drawTree(riverWestX(ty) - 0.1, ty, 3.3, i === 2 ? '#e39b28' : '#2e9f68', i === 2 ? '#f9c761' : '#5ed194')
    }

    // Ground district labels
    const gLabel = (gx, gy, text, col) => {
      const p = iso(gx, gy, 0.4)
      ctx.save(); ctx.font = `800 ${10 * zoom}px -apple-system, BlinkMacSystemFont, sans-serif`
      ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.fillText(text, p.x, p.y); ctx.restore()
    }
    gLabel(1.45, 0.36, 'THIS MAC', 'rgba(20,28,36,0.36)')
    gLabel(6.15, 0.28, 'EXTERNAL', 'rgba(0,130,98,0.48)')

    // Static street grid (never moves)
    const street = (a, b) => {
      ctx.lineDashOffset = 0
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y)
      ctx.strokeStyle = '#cfd6de'; ctx.lineWidth = 10 * zoom; ctx.stroke()
      ctx.strokeStyle = '#dde3ea'; ctx.lineWidth = 8 * zoom; ctx.stroke()
      ctx.strokeStyle = 'rgba(255,255,255,0.88)'; ctx.lineWidth = 1.1 * zoom
      ctx.setLineDash([4 * zoom, 5 * zoom]); ctx.stroke()
      ctx.setLineDash([])
    }
    for (const x of [0.88, 1.88, 2.88, 5.02, 6.02, 7.02]) street(iso(x, -0.15, 0), iso(x, 5.25, 0))
    for (const y of [0.88, 1.88, 2.88, 3.88, 4.88]) {
      street(iso(-0.22, y, 0), iso(riverWestX(y) - 0.14, y, 0))
      street(iso(riverEastX(y) + 0.12, y, 0), iso(7.25, y, 0))
    }

    // North Limestone Suspension Bridge (y = 1.88)
    {
      const by = 1.88, wx = riverWestX(by) - 0.2, ex = riverEastX(by) + 0.18
      const p1 = iso(wx, by, 6), p2 = iso(ex, by, 6)
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y + 8 * zoom); ctx.lineTo(p2.x, p2.y + 8 * zoom)
      ctx.strokeStyle = 'rgba(20,28,36,0.09)'; ctx.lineWidth = 11 * zoom; ctx.stroke()
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y)
      ctx.strokeStyle = alertNames.size ? '#d97706' : '#a89882'; ctx.lineWidth = 12 * zoom; ctx.stroke()
      ctx.strokeStyle = '#ece6dc'; ctx.lineWidth = 8.5 * zoom; ctx.stroke()
      const t1x = wx + (ex - wx) * 0.28, t2x = wx + (ex - wx) * 0.72
      for (const tx of [t1x, t2x]) {
        const b = iso(tx, by, 4), top = iso(tx, by, 35)
        ctx.strokeStyle = '#b4a187'; ctx.lineWidth = 5.2 * zoom
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(top.x, top.y); ctx.stroke()
        ctx.strokeStyle = '#dfd3c0'; ctx.lineWidth = 2.4 * zoom
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(top.x, top.y); ctx.stroke()
      }
      const T1 = iso(t1x, by, 34), T2 = iso(t2x, by, 34), mid = iso((t1x + t2x) / 2, by, 10)
      ctx.strokeStyle = 'rgba(130,114,94,0.8)'; ctx.lineWidth = 1.4 * zoom
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.quadraticCurveTo(T1.x, T1.y, mid.x, mid.y); ctx.quadraticCurveTo(T2.x, T2.y, p2.x, p2.y); ctx.stroke()
    }

    // South Steel Arch Bridge (y = 3.88)
    {
      const by = 3.88, wx = riverWestX(by) - 0.2, ex = riverEastX(by) + 0.18
      const p1 = iso(wx, by, 6), p2 = iso(ex, by, 6), archTop = iso((wx + ex) / 2, by, 31)
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y + 8 * zoom); ctx.lineTo(p2.x, p2.y + 8 * zoom)
      ctx.strokeStyle = 'rgba(20,28,36,0.09)'; ctx.lineWidth = 11 * zoom; ctx.stroke()
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y)
      ctx.strokeStyle = '#627891'; ctx.lineWidth = 11.5 * zoom; ctx.stroke()
      ctx.strokeStyle = '#e0e7f0'; ctx.lineWidth = 8 * zoom; ctx.stroke()
      ctx.strokeStyle = '#4a6584'; ctx.lineWidth = 2.6 * zoom
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.quadraticCurveTo(archTop.x, archTop.y, p2.x, p2.y); ctx.stroke()
    }

    // Highlight selected/hovered building routes on pavement
    const focus = activeId || hoveredId
    if (focus) {
      for (const r of routes) {
        if (r.id !== focus && r.from !== focus && r.to !== focus) continue
        ctx.beginPath()
        r.pts.forEach((pt, i) => {
          const onB = pt.x > riverWestX(pt.y) && pt.x < riverEastX(pt.y)
          const p = iso(pt.x, pt.y, onB ? 6.5 : 0.6)
          if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y)
        })
        ctx.strokeStyle = r.color === 'yellow' ? '#f5b400' : '#0147ba'
        ctx.lineWidth = 3.4 * zoom; ctx.globalAlpha = 0.78; ctx.stroke(); ctx.globalAlpha = 1
      }
    }
  }

  function drawIsoBox(x0, y0, sx, sy, z0, z1, cT, cL, cR, winMode = 'stripes', selected = false, busy = 0.5) {
    const p0 = iso(x0, y0, z1), p1 = iso(x0 + sx, y0, z1), p2 = iso(x0 + sx, y0 + sy, z1), p3 = iso(x0, y0 + sy, z1)
    const b1 = iso(x0 + sx, y0, z0), b2 = iso(x0 + sx, y0 + sy, z0), b3 = iso(x0, y0 + sy, z0)
    ctx.beginPath(); ctx.moveTo(p3.x, p3.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(b2.x, b2.y); ctx.lineTo(b3.x, b3.y); ctx.closePath()
    ctx.fillStyle = cL; ctx.fill()
    ctx.beginPath(); ctx.moveTo(p2.x, p2.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.closePath()
    ctx.fillStyle = cR; ctx.fill()
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.closePath()
    ctx.fillStyle = cT; ctx.fill()
    ctx.strokeStyle = selected ? '#141c24' : 'rgba(255,255,255,0.7)'; ctx.lineWidth = selected ? 1.5 : 0.75; ctx.stroke()

    const warmWin = busy > 0.65 ? 'rgba(255,244,204,0.88)' : 'rgba(255,255,255,0.52)'
    if (winMode === 'stripes') {
      const floors = Math.floor((z1 - z0 - 8) / 10)
      ctx.strokeStyle = warmWin; ctx.lineWidth = 1.2 * zoom
      for (let f = 1; f <= floors; f++) {
        const z = z0 + 6 + f * 10
        const wl1 = iso(x0 + 0.06, y0 + sy, z), wl2 = iso(x0 + sx - 0.06, y0 + sy, z)
        const wr1 = iso(x0 + sx, y0 + 0.06, z), wr2 = iso(x0 + sx, y0 + sy - 0.06, z)
        ctx.beginPath(); ctx.moveTo(wl1.x, wl1.y); ctx.lineTo(wl2.x, wl2.y); ctx.moveTo(wr1.x, wr1.y); ctx.lineTo(wr2.x, wr2.y); ctx.stroke()
      }
    } else if (winMode === 'glass_x') {
      ctx.strokeStyle = 'rgba(255,255,255,0.48)'; ctx.lineWidth = 1 * zoom
      ctx.beginPath()
      ctx.moveTo(p3.x, p3.y); ctx.lineTo(b2.x, b2.y); ctx.moveTo(p2.x, p2.y); ctx.lineTo(b3.x, b3.y)
      ctx.moveTo(p2.x, p2.y); ctx.lineTo(b1.x, b1.y); ctx.moveTo(p1.x, p1.y); ctx.lineTo(b2.x, b2.y)
      ctx.stroke()
    } else if (winMode === 'brick') {
      const floors = Math.floor((z1 - z0 - 8) / 11)
      ctx.fillStyle = warmWin
      for (let f = 1; f <= floors; f++) {
        const z = z0 + 6 + f * 11
        for (let c = 0.12; c < sx - 0.08; c += 0.16) {
          const w = iso(x0 + c, y0 + sy, z)
          ctx.fillRect(w.x - 1.4 * zoom, w.y - 2.3 * zoom, 2.8 * zoom, 3.8 * zoom)
        }
      }
    }
  }

  function drawFacadeLogo(b, gx, gy, s, h) {
    const logoZ = b.style === 'glass_slant' ? Math.max(22, h - 32) : Math.max(22, h * 0.54)
    const pos = iso(gx + s * 0.5, gy + s, logoZ)
    ctx.save()
    ctx.translate(pos.x, pos.y)
    ctx.transform(1, 0.52, 0, 1, 0, 0)
    ctx.scale(zoom, zoom)
    ctx.fillStyle = 'rgba(20,28,36,0.14)'
    ctx.beginPath(); ctx.roundRect(-8.5, -8, 18, 18, 4); ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.96)'
    ctx.beginPath(); ctx.roundRect(-9, -9, 18, 18, 4); ctx.fill()
    ctx.strokeStyle = 'rgba(20,28,36,0.12)'; ctx.lineWidth = 0.8; ctx.stroke()
    const iconColor = b.district === 'cloud' ? '#007d60' : '#141c24'
    if (!drawServiceIconCanvas(ctx, b.fullName, 0, 0, 13, iconColor)) {
      ctx.fillStyle = iconColor
      ctx.font = '700 8px -apple-system, BlinkMacSystemFont, sans-serif'
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(serviceMonogram(b.fullName), 0, 0.5)
    }
    ctx.restore()
  }

  function drawSkyscraper(b, alpha, time) {
    const s = 0.62, gx = b.gx + 0.06, gy = b.gy + 0.06, h = b.h
    const [cT, cL, cR] = b.color
    const isSel = selectedId === b.id || hoveredId === b.id || activeId === b.id
    const isAlert = alertNames.has(b.fullName.toLocaleLowerCase()) || alertNames.has(b.name.toLocaleLowerCase())

    ctx.globalAlpha = alpha
    poly([[gx - 0.05, gy - 0.05], [gx + s + 0.05, gy - 0.05], [gx + s + 0.05, gy + s + 0.05], [gx - 0.05, gy + s + 0.05]], '#ebe5da', '#d7cfc0', 0.8)

    const sh0 = iso(gx + s, gy, 0), sh1 = iso(gx + s + 0.34, gy - 0.14, 0), sh2 = iso(gx + s + 0.34, gy + s - 0.14, 0), sh3 = iso(gx + s, gy + s, 0)
    ctx.beginPath(); ctx.moveTo(sh0.x, sh0.y); ctx.lineTo(sh1.x, sh1.y); ctx.lineTo(sh2.x, sh2.y); ctx.lineTo(sh3.x, sh3.y); ctx.closePath()
    ctx.fillStyle = 'rgba(20,28,36,0.085)'; ctx.fill()

    let topZ = h + 18
    if (b.style === 'artdeco') {
      drawIsoBox(gx, gy, s, s, 0, h * 0.7, cT, cL, cR, 'stripes', isSel, b.busy)
      drawIsoBox(gx + 0.08, gy + 0.08, s - 0.16, s - 0.16, h * 0.7, h * 0.9, cT, cL, cR, 'stripes', isSel, b.busy)
      drawIsoBox(gx + 0.16, gy + 0.16, s - 0.32, s - 0.32, h * 0.9, h + 10, '#ffffff', cL, cR, 'none', isSel, b.busy)
      const sp0 = iso(gx + s / 2, gy + s / 2, h + 10), sp1 = iso(gx + s / 2, gy + s / 2, h + 38)
      ctx.beginPath(); ctx.moveTo(sp0.x, sp0.y); ctx.lineTo(sp1.x, sp1.y)
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.6 * zoom; ctx.stroke()
      topZ = h + 46
    } else if (b.style === 'flatiron') {
      const pA = iso(gx, gy + s, h), pB = iso(gx + s, gy + s, h), pC = iso(gx + s * 0.45, gy, h)
      const bA = iso(gx, gy + s, 0), bB = iso(gx + s, gy + s, 0), bC = iso(gx + s * 0.45, gy, 0)
      ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.lineTo(bB.x, bB.y); ctx.lineTo(bA.x, bA.y); ctx.closePath(); ctx.fillStyle = cL; ctx.fill()
      ctx.beginPath(); ctx.moveTo(pB.x, pB.y); ctx.lineTo(pC.x, pC.y); ctx.lineTo(bC.x, bC.y); ctx.lineTo(bB.x, bB.y); ctx.closePath(); ctx.fillStyle = cR; ctx.fill()
      ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.lineTo(pC.x, pC.y); ctx.closePath(); ctx.fillStyle = cT; ctx.fill()
      ctx.strokeStyle = isSel ? '#141c24' : 'rgba(255,255,255,0.75)'; ctx.lineWidth = isSel ? 1.5 : 0.8; ctx.stroke()
      topZ = h + 18
    } else if (b.style === 'glass_slant') {
      drawIsoBox(gx, gy, s, s, 0, Math.max(24, h - 18), cT, cL, cR, 'glass_x', isSel, b.busy)
      const baseH = Math.max(24, h - 18)
      const p0 = iso(gx, gy, h + 10), p1 = iso(gx + s, gy, h + 10), p2 = iso(gx + s, gy + s, baseH), p3 = iso(gx, gy + s, baseH)
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.closePath()
      ctx.fillStyle = 'rgba(255,255,255,0.78)'; ctx.fill(); ctx.strokeStyle = cR; ctx.lineWidth = 1.1; ctx.stroke()
      topZ = h + 22
    } else if (b.style === 'dome') {
      drawIsoBox(gx, gy, s, s, 0, h * 0.72, cT, cL, cR, 'stripes', isSel, b.busy)
      drawIsoBox(gx + 0.1, gy + 0.1, s - 0.2, s - 0.2, h * 0.72, h * 0.88, cT, cL, cR, 'none', isSel, b.busy)
      const dc = iso(gx + s / 2, gy + s / 2, h * 0.88)
      ctx.beginPath(); ctx.arc(dc.x, dc.y, 12.5 * zoom, Math.PI, 0); ctx.closePath(); ctx.fillStyle = '#47ab8f'; ctx.fill()
      topZ = h * 0.88 + 24
    } else if (b.style === 'brick_loft') {
      drawIsoBox(gx, gy, s, s, 0, h, cT, cL, cR, 'brick', isSel, b.busy)
      const wt = iso(gx + 0.22, gy + 0.22, h + 4)
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(wt.x - 3, wt.y); ctx.lineTo(wt.x - 3, wt.y - 5); ctx.moveTo(wt.x + 3, wt.y); ctx.lineTo(wt.x + 3, wt.y - 5); ctx.stroke()
      ctx.fillStyle = '#9c6b45'; ctx.fillRect(wt.x - 4.5, wt.y - 12, 9, 7)
      ctx.beginPath(); ctx.moveTo(wt.x - 5.5, wt.y - 12); ctx.lineTo(wt.x, wt.y - 17); ctx.lineTo(wt.x + 5.5, wt.y - 12); ctx.closePath()
      ctx.fillStyle = '#754d30'; ctx.fill()
      topZ = h + 24
    } else {
      drawIsoBox(gx, gy, s, s, 0, h * 0.65, cT, cL, cR, 'stripes', isSel, b.busy)
      drawIsoBox(gx + 0.08, gy + 0.08, s - 0.16, s - 0.16, h * 0.65, h, cT, cL, cR, 'stripes', isSel, b.busy)
      const rg = iso(gx + s * 0.5, gy + s * 0.5, h + 3)
      ctx.beginPath(); ctx.arc(rg.x - 4 * zoom, rg.y, 3.8 * zoom, 0, Math.PI * 2); ctx.fillStyle = '#38ad74'; ctx.fill()
      ctx.beginPath(); ctx.arc(rg.x + 4 * zoom, rg.y + 1, 3 * zoom, 0, Math.PI * 2); ctx.fillStyle = '#60d394'; ctx.fill()
      topZ = h + 20
    }

    drawFacadeLogo(b, gx, gy, s, h)

    if (isAlert) {
      const bp = iso(gx + s / 2, gy + s / 2, topZ - 6)
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.008)
      ctx.beginPath(); ctx.arc(bp.x, bp.y, (5 + pulse * 8) * zoom, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(217, 56, 41, ${0.35 * (1 - pulse)})`; ctx.fill()
      ctx.beginPath(); ctx.arc(bp.x, bp.y, 3.4 * zoom, 0, Math.PI * 2)
      ctx.fillStyle = '#d93829'; ctx.fill()
    }

    const lbl = iso(gx + s / 2, gy + s / 2, topZ + (isAlert ? 6 : 0))
    ctx.textAlign = 'center'
    ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, sans-serif'
    const tw = ctx.measureText(b.name).width
    ctx.fillStyle = isAlert ? '#d93829' : (isSel ? '#141c24' : 'rgba(255,255,255,0.92)')
    ctx.beginPath(); ctx.roundRect(lbl.x - tw / 2 - 6, lbl.y - 12, tw + 12, 17, 5); ctx.fill()
    ctx.fillStyle = (isSel || isAlert) ? '#ffffff' : '#141c24'
    ctx.fillText(b.name, lbl.x, lbl.y - 1)

    const center = iso(gx + s / 2, gy + s / 2, h * 0.45)
    hitBoxes.push({ id: b.id, x: center.x, y: center.y, r: 34 * zoom })
    ctx.globalAlpha = 1; ctx.textAlign = 'left'
  }

  function drawVehicle(v, labelOnly = false) {
    const focus = activeId || hoveredId
    const rel = !focus || v.route.id === focus || v.route.from === focus || v.route.to === focus
    const pos = samplePath(v.route.pts, v.u)
    const onBridge = pos.x > riverWestX(pos.y) && pos.x < riverEastX(pos.y)
    const z = onBridge ? 6 : 0
    const gx = pos.x + v.laneOffset, gy = pos.y + v.laneOffset
    const p = iso(gx, gy, z)
    const pNext = iso(gx + pos.dx * 0.1, gy + pos.dy * 0.1, z)
    const angle = Math.atan2(pNext.y - p.y, pNext.x - p.x)
    const isTruck = v.route.size === 'truck'
    const isYellow = v.route.color === 'yellow'

    if (!labelOnly) {
      ctx.save()
      ctx.globalAlpha = rel ? (v.route.active ? 1 : 0.45) : 0.1
      const len = isTruck ? 21 : 16
      const half = len / 2
      const bodyCol = isYellow ? '#f5b400' : '#0147ba'
      const sideCol = isYellow ? '#d49800' : '#01348c'
      const roofCol = isYellow ? '#ffd54f' : '#4080f7'

      ctx.save(); ctx.translate(p.x, p.y + 1.2 * zoom); ctx.rotate(angle); ctx.scale(zoom, zoom)
      ctx.fillStyle = 'rgba(20,28,36,0.34)'
      ctx.beginPath(); ctx.roundRect(-half, -3.4, len, 6.8, 2.2); ctx.fill()
      ctx.restore()

      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(angle); ctx.scale(zoom, zoom)
      ctx.fillStyle = '#1e293b'; ctx.beginPath(); ctx.roundRect(-half + 0.4, -3.4, len - 0.8, 6.2, 2); ctx.fill()
      ctx.fillStyle = sideCol; ctx.beginPath(); ctx.roundRect(-half, -3.8, len, 5.8, 2); ctx.fill()
      ctx.restore()

      ctx.save(); ctx.translate(p.x, p.y - (isTruck ? 2.8 : 2.1) * zoom); ctx.rotate(angle); ctx.scale(zoom, zoom)
      ctx.fillStyle = bodyCol; ctx.beginPath(); ctx.roundRect(-half, -3.6, len, 6.2, 2); ctx.fill()
      if (isTruck) {
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(-half + 1, -3.0, len - 7.5, 5.0, 1.2); ctx.fill()
        ctx.fillStyle = '#1e293b'; ctx.fillRect(half - 5.5, -2.8, 3.2, 4.6)
      } else {
        ctx.fillStyle = '#1e293b'; ctx.beginPath(); ctx.roundRect(-3.6, -2.8, 7.6, 5.0, 1.3); ctx.fill()
        ctx.fillStyle = roofCol; ctx.beginPath(); ctx.roundRect(-2.4, -2.1, 4.8, 3.6, 1); ctx.fill()
        ctx.fillStyle = '#ffffff'; ctx.fillRect(-0.7, -1.1, 1.4, 2.2)
      }
      if (alertNames.size && onBridge && isYellow) {
        ctx.fillStyle = '#ef4444'
        ctx.fillRect(-half - 0.6, -2.8, 1.6, 1.8)
        ctx.fillRect(-half - 0.6, 0.6, 1.6, 1.8)
      }
      ctx.restore()
      ctx.restore()
      return
    }

    if (!rel || !v.route.active) return
    if (!(focus || onBridge)) return

    const text = `${v.route.fromName} → ${v.route.toName}`
    ctx.save()
    ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace'
    const tw = ctx.measureText(text).width
    const bx = p.x - tw / 2 - 5, by = p.y - 24
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 7); ctx.lineTo(p.x, by + 13)
    ctx.strokeStyle = isYellow ? 'rgba(217,155,0,0.68)' : 'rgba(1,71,186,0.58)'; ctx.lineWidth = 1; ctx.stroke()
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.strokeStyle = isYellow ? '#e5a800' : '#0147ba'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.roundRect(bx, by, tw + 10, 14, 4); ctx.fill(); ctx.stroke()
    ctx.fillStyle = '#141c24'; ctx.fillText(text, bx + 5, by + 10)
    ctx.restore()
  }

  function hitTest(clientX, clientY) {
    const rect = canvas.getBoundingClientRect()
    const x = clientX - rect.left, y = clientY - rect.top
    for (let i = hitBoxes.length - 1; i >= 0; i--) {
      if (Math.hypot(x - hitBoxes[i].x, y - hitBoxes[i].y) < hitBoxes[i].r) return hitBoxes[i].id
    }
    return null
  }

  const onPointerDown = e => {
    dragging = true; dragMoved = false
    dragStartX = e.clientX - panX; dragStartY = e.clientY - panY
    canvas.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = e => {
    if (dragging) {
      const nx = e.clientX - dragStartX, ny = e.clientY - dragStartY
      if (Math.hypot(nx - panX, ny - panY) > 4) dragMoved = true
      panX = nx; panY = ny
      return
    }
    const hit = hitTest(e.clientX, e.clientY)
    if (hit !== hoveredId) {
      hoveredId = hit
      onHover?.(hit)
      onTip?.(hit)
    }
  }
  const onPointerUp = e => {
    dragging = false
    if (dragMoved) return
    const hit = hitTest(e.clientX, e.clientY)
    onSelect?.(hit)
  }
  const onPointerLeave = () => {
    dragging = false
    if (hoveredId !== null) { hoveredId = null; onHover?.(null); onTip?.(null) }
  }
  const onWheel = e => {
    e.preventDefault()
    zoom = Math.max(0.7, Math.min(1.65, zoom - e.deltaY * 0.001))
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })

  return {
    resize(w, h) {
      width = Math.max(400, w); height = Math.max(320, h)
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      tile = Math.min(width / 12.6, height / 7.9)
      baseOx = width * 0.42
      baseOy = height * 0.24
    },
    update(graph, alerts = []) {
      const layout = layoutCity(graph, buildings)
      buildings = layout.buildings
      routes = layout.routes
      alertNames = new Set((alerts ?? []).filter(a => !a.muted).map(a => String(a.program ?? '').toLocaleLowerCase()))
      syncVehicles()
    },
    highlight(active, selected) {
      activeId = active
      selectedId = selected
    },
    reset() {
      panX = 0; panY = 0; zoom = 1
    },
    draw(time, { fresh = true, warmingUp = false, reducedMotion = false } = {}) {
      const dt = lastFrame ? Math.min(50, time - lastFrame) : 16
      lastFrame = time
      const animate = Boolean(fresh && !warmingUp && !reducedMotion)

      ctx.clearRect(0, 0, width, height)
      drawGround(time, dt, animate)

      if (animate) {
        for (const v of vehicles) {
          if (!v.route.active) continue
          const pos = samplePath(v.route.pts, v.u)
          const onBridge = pos.x > riverWestX(pos.y) && pos.x < riverEastX(pos.y)
          const slow = alertNames.size && onBridge && v.route.color === 'yellow' ? 0.3 : 1
          v.u = (v.u + v.speed * dt * slow) % 1
        }
      }

      hitBoxes = []
      const focus = activeId || hoveredId
      const related = new Set(focus ? [focus] : [])
      if (focus) {
        for (const r of routes) {
          if (r.id === focus || r.from === focus || r.to === focus) { related.add(r.from); related.add(r.to) }
        }
      }

      const drawables = []
      for (const a of AMBIENT_BLOCKS) drawables.push({ kind: 'amb', depth: a.gx + a.gy + 0.6, a })
      for (const b of buildings) drawables.push({ kind: 'b', depth: b.gx + b.gy + 0.85, b })
      for (const v of vehicles) {
        const pos = samplePath(v.route.pts, v.u)
        drawables.push({ kind: 'v', depth: pos.x + pos.y, v })
      }
      drawables.sort((a, b) => a.depth - b.depth)

      for (const item of drawables) {
        if (item.kind === 'amb') {
          ctx.globalAlpha = focus ? 0.28 : 0.86
          drawIsoBox(item.a.gx, item.a.gy, item.a.s, item.a.s, 0, item.a.h, item.a.c[0], item.a.c[1], item.a.c[2], 'none', false, 0.2)
          if (item.a.garden) {
            const g = iso(item.a.gx + item.a.s * 0.5, item.a.gy + item.a.s * 0.5, item.a.h + 2)
            ctx.beginPath(); ctx.arc(g.x, g.y, 3 * zoom, 0, Math.PI * 2); ctx.fillStyle = '#4cb87f'; ctx.fill()
          }
          ctx.globalAlpha = 1
        } else if (item.kind === 'b') {
          drawSkyscraper(item.b, !focus || related.has(item.b.id) ? 1 : 0.22, time)
        } else {
          drawVehicle(item.v, false)
        }
      }
      for (const v of vehicles) drawVehicle(v, true)
    },
    destroy() {
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('wheel', onWheel)
    },
  }
}
