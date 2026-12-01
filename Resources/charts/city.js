import { drawServiceIconCanvas, serviceMonogram } from './icons.js'
import { shortName } from './flow-style.js'

export const DISK_RADIUS = 3.55
export const CITY_REFRESH_MS = 5000
const SLOT_TTL_MS = 45_000

const STYLES = ['artdeco', 'glass_slant', 'dome', 'flatiron', 'brick_loft', 'terrace']

const LOCAL_PALETTES = [
  ['#fbfcfe', '#dce5f0', '#9eb2c7'],
  ['#f8f4ec', '#e4dac8', '#baa992'],
  ['#e8f2ff', '#a5ccfb', '#316ec9'],
  ['#f7f1e7', '#e2d4be', '#b6a182'],
  ['#f6e4d8', '#dba98e', '#a96e50'],
  ['#ecf2f8', '#c2d3e6', '#7c97b5'],
]

const REMOTE_PALETTES = [
  ['#e0fbf2', '#7fe2c3', '#009c77'],
  ['#e6faf1', '#7edbb4', '#06885d'],
  ['#dcf8f5', '#76dfd4', '#0d9185'],
  ['#e3f5ff', '#8bd4fa', '#0c82c4'],
  ['#e8fceb', '#98e6aa', '#1e9952'],
  ['#eef2f6', '#becbd9', '#5f7288'],
]

// Building lots inside the circular Flat-Earth disk (centered at 0,0; radius 3.55)
const WEST_SLOTS = [
  { wx: -1.65, wy: -1.35 },
  { wx: -1.45, wy: 0.0 },
  { wx: -1.65, wy: 1.35 },
  { wx: -2.55, wy: -0.65 },
  { wx: -2.55, wy: 0.65 },
  { wx: -1.25, wy: -2.25 },
  { wx: -1.25, wy: 2.25 },
  { wx: -2.35, wy: -1.65 },
]

const EAST_SLOTS = [
  { wx: 1.65, wy: -1.35 },
  { wx: 1.45, wy: 0.0 },
  { wx: 1.65, wy: 1.35 },
  { wx: 2.55, wy: -0.65 },
  { wx: 2.55, wy: 0.65 },
  { wx: 1.25, wy: -2.25 },
  { wx: 1.25, wy: 2.25 },
  { wx: 2.35, wy: 1.65 },
]

const AMBIENT_BLOCKS = [
  { wx: -2.55, wy: 1.55, hs: 0.21, h: 16, garden: true, c: ['#faf6ef', '#e8dfd2', '#cfc3b2'] },
  { wx: -2.05, wy: -2.15, hs: 0.2, h: 18, garden: false, c: ['#f7f9fb', '#e2e8f0', '#c6d2df'] },
  { wx: 2.25, wy: -1.85, hs: 0.2, h: 17, garden: true, c: ['#faf6ef', '#e8dfd2', '#cfc3b2'] },
  { wx: 2.05, wy: 2.2, hs: 0.2, h: 16, garden: true, c: ['#f7f9fb', '#e2e8f0', '#c6d2df'] },
]

export function riverCenterX(wy) {
  return Math.sin(wy * 0.78) * 0.34
}
export function riverWestX(wy) { return riverCenterX(wy) - 0.56 }
export function riverEastX(wy) { return riverCenterX(wy) + 0.56 }

function stableHash(str) {
  let h = 2166136261
  const s = String(str ?? '')
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

export function buildingAppearance(id, district) {
  const h = stableHash(id)
  const palettes = district === 'cloud' ? REMOTE_PALETTES : LOCAL_PALETTES
  return {
    style: STYLES[h % STYLES.length],
    color: palettes[(h >>> 4) % palettes.length],
  }
}

const linkRate = l => (l.sent ?? 0) + (l.received ?? 0)

function assignStableSlots(nodes, slots, memory, now) {
  const activeIds = new Set(nodes.map(n => n.id))
  for (const [id, entry] of memory.entries()) {
    if (!activeIds.has(id) && now - entry.lastSeen > SLOT_TTL_MS) memory.delete(id)
  }

  const used = new Set()
  const chosen = new Map()
  const list = nodes.slice(0, slots.length)

  // 1. Preserve remembered slots for active nodes
  for (const n of list) {
    const remembered = memory.get(n.id)
    if (remembered !== undefined && remembered.slotIndex < slots.length && !used.has(remembered.slotIndex)) {
      chosen.set(n.id, remembered.slotIndex)
      used.add(remembered.slotIndex)
      remembered.lastSeen = now
    }
  }
  // 2. Reserve slots held by recently-seen quiet nodes so they don't get displaced immediately
  const reserved = new Set(used)
  for (const [id, entry] of memory.entries()) {
    if (!activeIds.has(id) && now - entry.lastSeen <= SLOT_TTL_MS) reserved.add(entry.slotIndex)
  }
  // 3. Assign new nodes to free unreserved slots first, then fall back to oldest reserved slot
  for (const n of list) {
    if (chosen.has(n.id)) continue
    let pick = -1
    for (let i = 0; i < slots.length; i++) {
      if (!reserved.has(i)) { pick = i; break }
    }
    if (pick === -1) {
      for (let i = 0; i < slots.length; i++) {
        if (!used.has(i)) { pick = i; break }
      }
    }
    if (pick >= 0) {
      chosen.set(n.id, pick)
      used.add(pick)
      reserved.add(pick)
      memory.set(n.id, { slotIndex: pick, lastSeen: now })
    }
  }
  return list.map(n => ({ node: n, slotIndex: chosen.get(n.id) ?? 0 }))
}

export function buildStreetPath(bA, bB) {
  const ax = bA.wx, ay = bA.wy
  const bx = bB.wx, by = bB.wy
  const startLaneY = ay < 0 ? -0.68 : 0.68
  const endLaneY = by < 0 ? -0.68 : 0.68
  const pts = [{ x: ax, y: ay }, { x: ax, y: startLaneY }]
  const crosses = bA.district !== bB.district
  if (crosses) {
    const bridgeY = (ay + by) * 0.5 < 0 ? -1.05 : 1.05
    const appX = bA.district === 'mac' ? -0.92 : 0.92
    const extX = bB.district === 'mac' ? -0.92 : 0.92
    pts.push({ x: appX, y: startLaneY }, { x: appX, y: bridgeY }, { x: extX, y: bridgeY }, { x: extX, y: endLaneY })
  } else {
    pts.push({ x: bx, y: startLaneY }, { x: bx, y: endLaneY })
  }
  pts.push({ x: bx, y: by })
  return pts
}

export function layoutCity(graph, previous = [], { slotMemory = null, now = Date.now() } = {}) {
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

  const westMem = slotMemory?.west ?? new Map(previous.filter(b => b.district === 'mac').map(b => [b.id, { slotIndex: b.slotIndex, lastSeen: now }]))
  const eastMem = slotMemory?.east ?? new Map(previous.filter(b => b.district === 'cloud').map(b => [b.id, { slotIndex: b.slotIndex, lastSeen: now }]))
  const prevHeight = new Map(previous.map(b => [b.id, b.displayH ?? b.h]))

  const buildings = []
  for (const { node, slotIndex } of assignStableSlots(localNodes, WEST_SLOTS, westMem, now)) {
    const slot = WEST_SLOTS[slotIndex]
    const load = loads.get(node.id) ?? 0
    const share = Math.sqrt(load / maxLoad)
    const h = Math.round(52 + share * 72)
    const { style, color } = buildingAppearance(node.id, 'mac')
    buildings.push({
      id: node.id,
      name: shortName(node, 16),
      fullName: node.name,
      district: 'mac',
      slotIndex,
      wx: slot.wx,
      wy: slot.wy,
      gx: slot.wx,
      gy: slot.wy,
      h,
      displayH: prevHeight.get(node.id) ?? h,
      busy: share,
      load,
      style,
      color,
    })
  }
  for (const { node, slotIndex } of assignStableSlots(remoteNodes, EAST_SLOTS, eastMem, now)) {
    const slot = EAST_SLOTS[slotIndex]
    const load = loads.get(node.id) ?? 0
    const share = Math.sqrt(load / maxLoad)
    const h = Math.round(52 + share * 72)
    const { style, color } = buildingAppearance(node.id, 'cloud')
    buildings.push({
      id: node.id,
      name: shortName(node, 16),
      fullName: node.name,
      district: 'cloud',
      slotIndex,
      wx: slot.wx,
      wy: slot.wy,
      gx: slot.wx,
      gy: slot.wy,
      h,
      displayH: prevHeight.get(node.id) ?? h,
      busy: share,
      load,
      style,
      color,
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
    const isLocal = Boolean(l.local || (bA.district === 'mac' && bB.district === 'mac'))
    routes.push({
      id: l.id,
      from: l.from,
      to: l.to,
      fromName: bA.name,
      toName: bB.name,
      local: isLocal,
      rate,
      color: isLocal ? 'blue' : 'yellow',
      size: share > 0.45 && rate > 0 ? 'truck' : 'cab',
      count: rate > 0 ? Math.max(1, Math.min(3, Math.ceil(share * 3))) : 1,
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
  let width = 800, height = 600, scale = 86, cx = 400, cy = 320
  let rot = -0.35, zoom = 1, autoRotate = true
  let buildings = [], routes = [], vehicles = [], hitBoxes = []
  let alertNames = new Set()
  let activeId = null, selectedId = null, hoveredId = null
  let dragging = false, dragMoved = false, dragStartX = 0, dragStartRot = 0
  let lastFrame = 0, lastDataAt = 0, pendingGraph = null
  const slotMemory = { west: new Map(), east: new Map() }
  const ferries = [
    { wy: -2.2, speed: 0.00016, dir: 1, col: '#f59e0b' },
    { wy: 2.1, speed: 0.00014, dir: -1, col: '#ffffff' },
  ]

  function proj(wx, wy, wz = 0) {
    const c = Math.cos(rot), s = Math.sin(rot)
    const rx = wx * c - wy * s
    const ry = wx * s + wy * c
    const sc = scale * zoom
    return {
      x: cx + rx * sc,
      y: cy + ry * sc * 0.54 - wz * zoom,
      depth: ry,
    }
  }

  function poly(coords, fill, stroke, lw = 1, wz = 0) {
    ctx.beginPath()
    for (let i = 0; i < coords.length; i++) {
      const p = proj(coords[i][0], coords[i][1], wz)
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y)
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
          speed: (r.size === 'truck' ? 0.000038 : 0.000050) + (rIdx % 3) * 0.000005,
          laneOffset: (rIdx % 2 ? 0.04 : -0.04),
        })
      }
    })
    vehicles = next
  }

  function applyGraph(graph, now) {
    const layout = layoutCity(graph, buildings, { slotMemory, now })
    buildings = layout.buildings
    routes = layout.routes
    syncVehicles()
    lastDataAt = now
    pendingGraph = null
  }

  function drawTree(wx, wy, size = 4.2, col = '#2fa36b', hi = '#63d498') {
    const s = size * zoom
    const sh = proj(wx, wy, 0)
    ctx.beginPath(); ctx.ellipse(sh.x + 2 * zoom, sh.y + 1 * zoom, s * 0.9, s * 0.5, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(20,28,36,0.08)'; ctx.fill()
    const tr1 = proj(wx, wy, size * 0.7)
    ctx.strokeStyle = '#8b6a4f'; ctx.lineWidth = Math.max(1.1, 1.3 * zoom)
    ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(tr1.x, tr1.y); ctx.stroke()
    const p = proj(wx, wy, size * 1.2)
    ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill()
    ctx.beginPath(); ctx.arc(p.x - s * 0.28, p.y - s * 0.28, s * 0.4, 0, Math.PI * 2); ctx.fillStyle = hi; ctx.fill()
  }

  function drawFlatEarthDisk(time, dt, animate) {
    const bg = ctx.createLinearGradient(0, 0, 0, height)
    bg.addColorStop(0, '#f8fbff'); bg.addColorStop(1, '#eaf1f8')
    ctx.fillStyle = bg; ctx.fillRect(0, 0, width, height)

    const rx = DISK_RADIUS * scale * zoom
    const ry = rx * 0.54
    const rimH = 22 * zoom

    // 1. Floating shadow below the Flat-Earth disk
    ctx.save()
    ctx.beginPath()
    ctx.ellipse(cx, cy + rimH + 26 * zoom, rx * 0.92, ry * 0.88, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(24, 48, 76, 0.09)'
    ctx.fill()
    ctx.restore()

    // 2. Stratified circular limestone/earth cliff rim (visible front half: 0 .. PI)
    // Upper stone stratum
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI)
    ctx.ellipse(cx, cy + rimH * 0.48, rx, ry, 0, Math.PI, 0, true)
    ctx.closePath()
    const stoneGrad = ctx.createLinearGradient(cx - rx, cy, cx + rx, cy)
    stoneGrad.addColorStop(0, '#cfc5b4'); stoneGrad.addColorStop(0.45, '#e3dacb'); stoneGrad.addColorStop(1, '#b8ae9c')
    ctx.fillStyle = stoneGrad; ctx.fill()

    // Lower geological earth stratum
    ctx.beginPath()
    ctx.ellipse(cx, cy + rimH * 0.48, rx, ry, 0, 0, Math.PI)
    ctx.ellipse(cx, cy + rimH, rx * 0.97, ry * 0.97, 0, Math.PI, 0, true)
    ctx.closePath()
    const earthGrad = ctx.createLinearGradient(cx - rx, cy, cx + rx, cy)
    earthGrad.addColorStop(0, '#aba08e'); earthGrad.addColorStop(0.5, '#c4b9a6'); earthGrad.addColorStop(1, '#948977')
    ctx.fillStyle = earthGrad; ctx.fill()

    // 3. Circular top surface clipped cleanly to the Flat-Earth disk
    ctx.save()
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.fillStyle = '#f6f1e7'
    ctx.fill()
    ctx.clip()

    // S-curved river spanning from -DISK_RADIUS to +DISK_RADIUS
    const steps = 36, yMin = -DISK_RADIUS - 0.1, yMax = DISK_RADIUS + 0.1
    const westEdge = [], eastEdge = []
    for (let i = 0; i <= steps; i++) {
      const wy = yMin + (i / steps) * (yMax - yMin)
      westEdge.push([riverWestX(wy), wy])
      eastEdge.push([riverEastX(wy), wy])
    }
    poly([...westEdge, ...[...eastEdge].reverse()], '#b5dcf7')
    poly([...westEdge.map(([x, y]) => [x + 0.18, y]), ...[...eastEdge.map(([x, y]) => [x - 0.18, y])].reverse()], '#a1d0f4')

    // Riverside green promenades
    poly([...westEdge.map(([x, y]) => [x - 0.16, y]), ...[...westEdge].reverse()], '#d4efe0')
    poly([...eastEdge, ...[...eastEdge.map(([x, y]) => [x + 0.16, y])].reverse()], '#d4efe0')

    // Animated water currents ONLY on river
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath()
      for (let i = 0; i <= steps; i++) {
        const wy = yMin + (i / steps) * (yMax - yMin)
        const p = proj(riverCenterX(wy) + k * 0.2, wy, 0)
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y)
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.48)'
      ctx.lineWidth = 1.2 * zoom
      ctx.setLineDash([10 * zoom, 16 * zoom])
      ctx.lineDashOffset = animate ? -(time * 0.015) * (k === 0 ? 1.15 : 0.85) : 0
      ctx.stroke()
    }
    // Reset dash & offset immediately so road markings stay 100% static!
    ctx.setLineDash([])
    ctx.lineDashOffset = 0

    // Wooden piers along west bank
    for (const py of [-0.35, 1.7]) {
      const wx = riverWestX(py)
      poly([[wx - 0.04, py - 0.08], [wx + 0.24, py - 0.08], [wx + 0.24, py + 0.08], [wx - 0.04, py + 0.08]], '#d4ae86', '#ad8862', 0.8)
    }

    // Gliding ferries
    for (const f of ferries) {
      if (animate) {
        f.wy += f.speed * dt * f.dir
        if (f.wy > 2.9) f.wy = -2.9
        if (f.wy < -2.9) f.wy = 2.9
      }
      const fx = riverCenterX(f.wy) + (f.dir > 0 ? -0.13 : 0.13)
      const p = proj(fx, f.wy, 1.2)
      const p2 = proj(riverCenterX(f.wy + f.dir * 0.15) + (f.dir > 0 ? -0.13 : 0.13), f.wy + f.dir * 0.15, 1.2)
      const ang = Math.atan2(p2.y - p.y, p2.x - p.x)
      ctx.save()
      ctx.translate(p.x, p.y); ctx.rotate(ang); ctx.scale(zoom, zoom)
      ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-16, -4); ctx.moveTo(-6, 0); ctx.lineTo(-16, 4); ctx.stroke()
      ctx.fillStyle = f.col; ctx.beginPath(); ctx.roundRect(-6.5, -2.8, 13, 5.6, 2.8); ctx.fill()
      ctx.fillStyle = '#1e293b'; ctx.fillRect(-1.8, -1.4, 4.8, 2.8)
      ctx.restore()
    }

    // City Park on west-north green patch
    poly([[-2.45, -2.35], [-1.75, -2.45], [-1.65, -1.85], [-2.45, -1.75]], '#ccefd9', '#abdcc0', 0.9)
    poly([[-2.22, -2.18], [-1.92, -2.2], [-1.9, -1.96], [-2.2, -1.94]], '#b3daf7')
    drawTree(-2.32, -2.22, 4.2, '#2c9b64', '#5bd091')
    drawTree(-1.82, -2.32, 3.8, '#e39b28', '#f9c761')
    drawTree(-2.32, -1.88, 4.0, '#3bae75', '#72dda6')
    for (const ty of [-2.4, -0.5, 0.5, 2.1]) {
      drawTree(riverWestX(ty) - 0.1, ty, 3.1, '#2e9f68', '#5ed194')
      drawTree(riverEastX(ty) + 0.1, ty, 3.0, '#39ab72', '#6dd9a1')
    }

    // District ground landmarks
    const gLabel = (wx, wy, text, col) => {
      const p = proj(wx, wy, 0.2)
      ctx.save(); ctx.font = `800 ${9.5 * zoom}px -apple-system, BlinkMacSystemFont, sans-serif`
      ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.fillText(text, p.x, p.y); ctx.restore()
    }
    gLabel(-1.95, 2.65, 'THIS MAC', 'rgba(20,28,36,0.34)')
    gLabel(1.95, -2.55, 'EXTERNAL', 'rgba(0,130,98,0.46)')

    // Static street grid inside the circular disk (never moves!)
    const street = (a, b) => {
      ctx.lineDashOffset = 0
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y)
      ctx.strokeStyle = '#cfd6de'; ctx.lineWidth = 9.5 * zoom; ctx.stroke()
      ctx.strokeStyle = '#dde3ea'; ctx.lineWidth = 7.5 * zoom; ctx.stroke()
      ctx.strokeStyle = 'rgba(255,255,255,0.88)'; ctx.lineWidth = 1.1 * zoom
      ctx.setLineDash([4 * zoom, 5 * zoom]); ctx.stroke()
      ctx.setLineDash([])
    }
    for (const x of [-2.1, -0.92, 0.92, 2.1]) street(proj(x, -3.1, 0), proj(x, 3.1, 0))
    for (const y of [-1.75, -0.68, 0.68, 1.75]) {
      street(proj(-3.3, y, 0), proj(riverWestX(y) - 0.12, y, 0))
      street(proj(riverEastX(y) + 0.12, y, 0), proj(3.3, y, 0))
    }

    // Highlight selected building's street routes
    const focus = activeId || hoveredId
    if (focus) {
      for (const r of routes) {
        if (r.id !== focus && r.from !== focus && r.to !== focus) continue
        ctx.beginPath()
        r.pts.forEach((pt, i) => {
          const onB = pt.x > riverWestX(pt.y) && pt.x < riverEastX(pt.y)
          const p = proj(pt.x, pt.y, onB ? 6.5 : 0.6)
          if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y)
        })
        ctx.strokeStyle = r.color === 'yellow' ? '#f5b400' : '#0147ba'
        ctx.lineWidth = 3.2 * zoom; ctx.globalAlpha = 0.78; ctx.stroke(); ctx.globalAlpha = 1
      }
    }

    ctx.restore() // end circular disk clip

    // Crisp rim outline around circular disk
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(180, 168, 148, 0.65)'; ctx.lineWidth = 1.4; ctx.stroke()

    // Two sculptural bridges drawn over the river (outside clip so towers rise cleanly)
    drawBridge(-1.05, 'suspension')
    drawBridge(1.05, 'arch')
  }

  function drawBridge(by, kind) {
    const wx = riverWestX(by) - 0.18, ex = riverEastX(by) + 0.18
    const p1 = proj(wx, by, 6), p2 = proj(ex, by, 6)
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y + 7 * zoom); ctx.lineTo(p2.x, p2.y + 7 * zoom)
    ctx.strokeStyle = 'rgba(20,28,36,0.09)'; ctx.lineWidth = 10 * zoom; ctx.stroke()
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y)
    ctx.strokeStyle = kind === 'suspension' ? (alertNames.size ? '#d97706' : '#a89882') : '#627891'
    ctx.lineWidth = 11 * zoom; ctx.stroke()
    ctx.strokeStyle = kind === 'suspension' ? '#ece6dc' : '#e0e7f0'
    ctx.lineWidth = 7.5 * zoom; ctx.stroke()

    if (kind === 'suspension') {
      const t1x = wx + (ex - wx) * 0.28, t2x = wx + (ex - wx) * 0.72
      for (const tx of [t1x, t2x]) {
        const b = proj(tx, by, 4), top = proj(tx, by, 32)
        ctx.strokeStyle = '#b4a187'; ctx.lineWidth = 4.6 * zoom
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(top.x, top.y); ctx.stroke()
      }
      const T1 = proj(t1x, by, 31), T2 = proj(t2x, by, 31), mid = proj((t1x + t2x) / 2, by, 9)
      ctx.strokeStyle = 'rgba(130,114,94,0.8)'; ctx.lineWidth = 1.3 * zoom
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.quadraticCurveTo(T1.x, T1.y, mid.x, mid.y); ctx.quadraticCurveTo(T2.x, T2.y, p2.x, p2.y); ctx.stroke()
    } else {
      const archTop = proj((wx + ex) / 2, by, 28)
      ctx.strokeStyle = '#4a6584'; ctx.lineWidth = 2.4 * zoom
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.quadraticCurveTo(archTop.x, archTop.y, p2.x, p2.y); ctx.stroke()
    }
  }

  // 360°-rotation-safe 3D box with automatic front-face culling & sunlight shading
  function drawRotatedBox(wx, wy, hs, z0, z1, [cT, cL, cR], winMode = 'stripes', selected = false, busy = 0.5) {
    const corners = [
      [wx - hs, wy - hs],
      [wx + hs, wy - hs],
      [wx + hs, wy + hs],
      [wx - hs, wy + hs],
    ]
    const centerDepth = proj(wx, wy, 0).depth
    const warmWin = busy > 0.65 ? 'rgba(255,244,204,0.88)' : 'rgba(255,255,255,0.52)'
    let bestFace = null

    const faces = []
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4]
      const mid = proj((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, 0)
      if (mid.depth > centerDepth) {
        faces.push({ a, b, depth: mid.depth, lit: (i % 2 === 0) })
      }
    }
    faces.sort((u, v) => u.depth - v.depth)

    for (const f of faces) {
      const pA1 = proj(f.a[0], f.a[1], z1), pB1 = proj(f.b[0], f.b[1], z1)
      const pB0 = proj(f.b[0], f.b[1], z0), pA0 = proj(f.a[0], f.a[1], z0)
      ctx.beginPath(); ctx.moveTo(pA1.x, pA1.y); ctx.lineTo(pB1.x, pB1.y); ctx.lineTo(pB0.x, pB0.y); ctx.lineTo(pA0.x, pA0.y); ctx.closePath()
      ctx.fillStyle = f.lit ? cL : cR; ctx.fill()

      if (winMode === 'stripes') {
        const floors = Math.floor((z1 - z0 - 8) / 10)
        ctx.strokeStyle = warmWin; ctx.lineWidth = 1.15 * zoom
        for (let fl = 1; fl <= floors; fl++) {
          const z = z0 + 6 + fl * 10
          const w1 = proj(f.a[0] + (f.b[0] - f.a[0]) * 0.1, f.a[1] + (f.b[1] - f.a[1]) * 0.1, z)
          const w2 = proj(f.a[0] + (f.b[0] - f.a[0]) * 0.9, f.a[1] + (f.b[1] - f.a[1]) * 0.9, z)
          ctx.beginPath(); ctx.moveTo(w1.x, w1.y); ctx.lineTo(w2.x, w2.y); ctx.stroke()
        }
      } else if (winMode === 'glass_x') {
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.9 * zoom
        ctx.beginPath(); ctx.moveTo(pA1.x, pA1.y); ctx.lineTo(pB0.x, pB0.y); ctx.moveTo(pB1.x, pB1.y); ctx.lineTo(pA0.x, pA0.y); ctx.stroke()
      } else if (winMode === 'brick') {
        const floors = Math.floor((z1 - z0 - 8) / 11)
        ctx.fillStyle = warmWin
        for (let fl = 1; fl <= floors; fl++) {
          const z = z0 + 6 + fl * 11
          for (const t of [0.22, 0.5, 0.78]) {
            const w = proj(f.a[0] + (f.b[0] - f.a[0]) * t, f.a[1] + (f.b[1] - f.a[1]) * t, z)
            ctx.fillRect(w.x - 1.3 * zoom, w.y - 2.2 * zoom, 2.6 * zoom, 3.6 * zoom)
          }
        }
      }
      if (!bestFace || f.depth > bestFace.depth) bestFace = f
    }

    // Roof
    ctx.beginPath()
    corners.forEach((c, i) => { const p = proj(c[0], c[1], z1); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y) })
    ctx.closePath()
    ctx.fillStyle = cT; ctx.fill()
    ctx.strokeStyle = selected ? '#141c24' : 'rgba(255,255,255,0.7)'; ctx.lineWidth = selected ? 1.5 : 0.75; ctx.stroke()
    return bestFace
  }

  function drawFacadeLogoOnFace(b, face, zLogo) {
    if (!face) return
    const pA = proj(face.a[0], face.a[1], zLogo)
    const pB = proj(face.b[0], face.b[1], zLogo)
    const left = pA.x <= pB.x ? pA : pB
    const right = pA.x <= pB.x ? pB : pA
    const dx = right.x - left.x, dy = right.y - left.y
    const len = Math.hypot(dx, dy)
    if (len < 12) return
    const ux = dx / len, uy = dy / len
    const mx = (left.x + right.x) * 0.5, my = (left.y + right.y) * 0.5

    ctx.save()
    ctx.translate(mx, my)
    ctx.transform(ux, uy, 0, 1, 0, 0)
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
    b.displayH += (b.h - b.displayH) * 0.06
    const h = b.displayH
    const hs = 0.28
    const isSel = selectedId === b.id || hoveredId === b.id || activeId === b.id
    const isAlert = alertNames.has(b.fullName.toLocaleLowerCase()) || alertNames.has(b.name.toLocaleLowerCase())

    ctx.globalAlpha = alpha
    // Courtyard pad
    poly([[b.wx - hs - 0.05, b.wy - hs - 0.05], [b.wx + hs + 0.05, b.wy - hs - 0.05], [b.wx + hs + 0.05, b.wy + hs + 0.05], [b.wx - hs - 0.05, b.wy + hs + 0.05]], '#ebe5da', '#d7cfc0', 0.8)

    let topZ = h + 18
    let face = null
    if (b.style === 'artdeco') {
      face = drawRotatedBox(b.wx, b.wy, hs, 0, h * 0.72, b.color, 'stripes', isSel, b.busy)
      drawRotatedBox(b.wx, b.wy, hs * 0.74, h * 0.72, h * 0.92, b.color, 'stripes', isSel, b.busy)
      drawRotatedBox(b.wx, b.wy, hs * 0.48, h * 0.92, h + 8, ['#ffffff', b.color[1], b.color[2]], 'none', isSel, b.busy)
      const sp0 = proj(b.wx, b.wy, h + 8), sp1 = proj(b.wx, b.wy, h + 34)
      ctx.beginPath(); ctx.moveTo(sp0.x, sp0.y); ctx.lineTo(sp1.x, sp1.y)
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5 * zoom; ctx.stroke()
      topZ = h + 42
    } else if (b.style === 'glass_slant') {
      face = drawRotatedBox(b.wx, b.wy, hs, 0, h, b.color, 'glass_x', isSel, b.busy)
      topZ = h + 18
    } else if (b.style === 'dome') {
      face = drawRotatedBox(b.wx, b.wy, hs, 0, h * 0.76, b.color, 'stripes', isSel, b.busy)
      drawRotatedBox(b.wx, b.wy, hs * 0.72, h * 0.76, h * 0.9, b.color, 'none', isSel, b.busy)
      const dc = proj(b.wx, b.wy, h * 0.9)
      ctx.beginPath(); ctx.arc(dc.x, dc.y, 12 * zoom, Math.PI, 0); ctx.closePath(); ctx.fillStyle = '#47ab8f'; ctx.fill()
      topZ = h * 0.9 + 22
    } else if (b.style === 'brick_loft') {
      face = drawRotatedBox(b.wx, b.wy, hs, 0, h, b.color, 'brick', isSel, b.busy)
      const wt = proj(b.wx - 0.06, b.wy - 0.06, h + 3)
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(wt.x - 3, wt.y); ctx.lineTo(wt.x - 3, wt.y - 5); ctx.moveTo(wt.x + 3, wt.y); ctx.lineTo(wt.x + 3, wt.y - 5); ctx.stroke()
      ctx.fillStyle = '#9c6b45'; ctx.fillRect(wt.x - 4.5, wt.y - 11, 9, 6.5)
      ctx.beginPath(); ctx.moveTo(wt.x - 5.5, wt.y - 11); ctx.lineTo(wt.x, wt.y - 16); ctx.lineTo(wt.x + 5.5, wt.y - 11); ctx.closePath(); ctx.fillStyle = '#754d30'; ctx.fill()
      topZ = h + 22
    } else if (b.style === 'flatiron') {
      face = drawRotatedBox(b.wx, b.wy, hs * 0.88, 0, h, b.color, 'stripes', isSel, b.busy)
      topZ = h + 16
    } else {
      face = drawRotatedBox(b.wx, b.wy, hs, 0, h * 0.68, b.color, 'stripes', isSel, b.busy)
      drawRotatedBox(b.wx, b.wy, hs * 0.72, h * 0.68, h, b.color, 'stripes', isSel, b.busy)
      const rg = proj(b.wx, b.wy, h + 3)
      ctx.beginPath(); ctx.arc(rg.x - 3.5 * zoom, rg.y, 3.6 * zoom, 0, Math.PI * 2); ctx.fillStyle = '#38ad74'; ctx.fill()
      ctx.beginPath(); ctx.arc(rg.x + 3.5 * zoom, rg.y + 1, 2.8 * zoom, 0, Math.PI * 2); ctx.fillStyle = '#60d394'; ctx.fill()
      topZ = h + 18
    }

    drawFacadeLogoOnFace(b, face, Math.max(20, h * 0.5))

    if (isAlert) {
      const bp = proj(b.wx, b.wy, topZ - 5)
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.008)
      ctx.beginPath(); ctx.arc(bp.x, bp.y, (5 + pulse * 8) * zoom, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(217, 56, 41, ${0.35 * (1 - pulse)})`; ctx.fill()
      ctx.beginPath(); ctx.arc(bp.x, bp.y, 3.4 * zoom, 0, Math.PI * 2); ctx.fillStyle = '#d93829'; ctx.fill()
    }

    const lbl = proj(b.wx, b.wy, topZ + (isAlert ? 6 : 0))
    ctx.textAlign = 'center'
    ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, sans-serif'
    const tw = ctx.measureText(b.name).width
    ctx.fillStyle = isAlert ? '#d93829' : (isSel ? '#141c24' : 'rgba(255,255,255,0.92)')
    ctx.beginPath(); ctx.roundRect(lbl.x - tw / 2 - 6, lbl.y - 12, tw + 12, 17, 5); ctx.fill()
    ctx.fillStyle = (isSel || isAlert) ? '#ffffff' : '#141c24'
    ctx.fillText(b.name, lbl.x, lbl.y - 1)

    const center = proj(b.wx, b.wy, h * 0.45)
    hitBoxes.push({ id: b.id, x: center.x, y: center.y, r: 32 * zoom })
    ctx.globalAlpha = 1; ctx.textAlign = 'left'
  }

  function drawVehicle(v, labelOnly = false) {
    const focus = activeId || hoveredId
    const rel = !focus || v.route.id === focus || v.route.from === focus || v.route.to === focus
    const pos = samplePath(v.route.pts, v.u)
    const onBridge = pos.x > riverWestX(pos.y) && pos.x < riverEastX(pos.y)
    const z = onBridge ? 6 : 0
    const wx = pos.x + v.laneOffset, wy = pos.y + v.laneOffset
    const p = proj(wx, wy, z)
    const pNext = proj(wx + pos.dx * 0.1, wy + pos.dy * 0.1, z)
    const angle = Math.atan2(pNext.y - p.y, pNext.x - p.x)
    const isTruck = v.route.size === 'truck'
    const isYellow = v.route.color === 'yellow'

    if (!labelOnly) {
      ctx.save()
      ctx.globalAlpha = rel ? (v.route.active ? 1 : 0.45) : 0.1
      const len = isTruck ? 21 : 16, half = len / 2
      const bodyCol = isYellow ? '#f5b400' : '#0147ba'
      const sideCol = isYellow ? '#d49800' : '#01348c'
      const roofCol = isYellow ? '#ffd54f' : '#4080f7'

      ctx.save(); ctx.translate(p.x, p.y + 1.2 * zoom); ctx.rotate(angle); ctx.scale(zoom, zoom)
      ctx.fillStyle = 'rgba(20,28,36,0.34)'; ctx.beginPath(); ctx.roundRect(-half, -3.4, len, 6.8, 2.2); ctx.fill()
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

  // Drag horizontally to spin the Flat-Earth disk; click to select a building
  const onPointerDown = e => {
    dragging = true; dragMoved = false
    dragStartX = e.clientX; dragStartRot = rot
    canvas.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = e => {
    if (dragging) {
      const dx = e.clientX - dragStartX
      if (Math.abs(dx) > 4) dragMoved = true
      rot = dragStartRot + dx * 0.006
      return
    }
    const hit = hitTest(e.clientX, e.clientY)
    if (hit !== hoveredId) { hoveredId = hit; onHover?.(hit); onTip?.(hit) }
  }
  const onPointerUp = e => {
    dragging = false
    if (dragMoved) return
    onSelect?.(hitTest(e.clientX, e.clientY))
  }
  const onPointerLeave = () => {
    dragging = false
    if (hoveredId !== null) { hoveredId = null; onHover?.(null); onTip?.(null) }
  }
  const onWheel = e => {
    e.preventDefault()
    zoom = Math.max(0.7, Math.min(1.6, zoom - e.deltaY * 0.001))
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
      scale = Math.min(width / 8.2, height / 5.4)
      cx = width * 0.5
      cy = height * 0.54
    },
    update(graph, alerts = [], { force = false } = {}) {
      alertNames = new Set((alerts ?? []).filter(a => !a.muted).map(a => String(a.program ?? '').toLocaleLowerCase()))
      const now = Date.now()
      // Dedicated calmer refresh cadence (every 5s) unless first sample or forced by user filter/select
      if (force || !lastDataAt || now - lastDataAt >= CITY_REFRESH_MS) {
        applyGraph(graph, now)
      } else {
        pendingGraph = graph
      }
    },
    highlight(active, selected) {
      activeId = active
      selectedId = selected
    },
    setOrbit(enabled) {
      autoRotate = Boolean(enabled)
    },
    reset() {
      rot = -0.35; zoom = 1
    },
    draw(time, { fresh = true, warmingUp = false, reducedMotion = false } = {}) {
      const dt = lastFrame ? Math.min(50, time - lastFrame) : 16
      lastFrame = time
      const animate = Boolean(fresh && !warmingUp && !reducedMotion)

      if (pendingGraph && Date.now() - lastDataAt >= CITY_REFRESH_MS) {
        applyGraph(pendingGraph, Date.now())
      }
      if (animate && autoRotate && !dragging) {
        rot += dt * 0.000007
      }

      ctx.clearRect(0, 0, width, height)
      drawFlatEarthDisk(time, dt, animate)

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
      for (const a of AMBIENT_BLOCKS) drawables.push({ kind: 'amb', depth: proj(a.wx, a.wy, 0).depth, a })
      for (const b of buildings) drawables.push({ kind: 'b', depth: proj(b.wx, b.wy, 0).depth, b })
      for (const v of vehicles) {
        const pos = samplePath(v.route.pts, v.u)
        drawables.push({ kind: 'v', depth: proj(pos.x, pos.y, 0).depth, v })
      }
      drawables.sort((a, b) => a.depth - b.depth)

      for (const item of drawables) {
        if (item.kind === 'amb') {
          ctx.globalAlpha = focus ? 0.28 : 0.86
          drawRotatedBox(item.a.wx, item.a.wy, item.a.hs, 0, item.a.h, item.a.c, 'none', false, 0.2)
          if (item.a.garden) {
            const g = proj(item.a.wx, item.a.wy, item.a.h + 2)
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
