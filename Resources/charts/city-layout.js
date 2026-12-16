import { shortName } from './flow-style.js'

export const DISK_RADIUS = 3.55
export const CITY_REFRESH_MS = 5000
const SLOT_TTL_MS = 45_000
export const QUAY = 0.79
export const AVENUE = 0.82
export const BLOCK = 0.86
export const BRIDGE = BLOCK * 1.5
export const riverCenterX = y => Math.sin(y * 1.14) * 0.105
export const riverWestX = y => riverCenterX(y) - 0.485
export const riverEastX = y => riverCenterX(y) + 0.485

const STYLES = ['spire', 'lantern', 'terrace', 'atrium', 'crown', 'garden']
const LOCAL = [
  ['#d9f1ff', '#81bdf7', '#3156ab'],
  ['#e5f6ff', '#71b8e5', '#305691'],
  ['#eeefff', '#9eaef0', '#4855a3'],
  ['#d9f8ff', '#65c8ef', '#1464a9'],
]
const REMOTE = [
  ['#ddfff5', '#55d2bd', '#087378'],
  ['#e1fff6', '#42c9d5', '#056e92'],
  ['#f1ffea', '#87ddaf', '#168369'],
  ['#ecfffa', '#65dccf', '#138598'],
]

export function stableHash(str) {
  let h = 2166136261
  for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}

export function buildingAppearance(id, district) {
  const h = stableHash(id)
  const palettes = district === 'cloud' ? REMOTE : LOCAL
  return { style: STYLES[(h + (district === 'mac' ? 3 : 0)) % STYLES.length], color: palettes[(h >>> 4) % palettes.length] }
}

// Center the busiest lots near the river. Keep the corners clear of the sea wall.
export const LOTS = [
  [0, -1], [1, 0], [0, 1], [1, -2], [1, 2], [2, 0], [0, 0],
  [0, 2], [0, -2], [1, -1], [1, 1], [2, -1], [2, 1],
].map(([col, row]) => ({ x: QUAY + (col + 0.5) * AVENUE, y: row * BLOCK }))

function assignStableSlots(nodes, memory, now) {
  const ids = new Set(nodes.map(n => n.id))
  for (const [id, old] of memory) {
    if (!ids.has(id) && now - old.lastSeen > SLOT_TTL_MS) memory.delete(id)
  }
  const reserved = new Set([...memory.values()].map(old => old.slotIndex))
  for (const node of nodes) {
    if (memory.has(node.id)) {
      memory.get(node.id).lastSeen = now
      continue
    }
    let index = LOTS.findIndex((_, i) => !reserved.has(i))
    if (index < 0) {
      const [id, entry] = [...memory].filter(([id]) => !ids.has(id)).sort((a, b) => a[1].lastSeen - b[1].lastSeen)[0]
      index = entry.slotIndex
      memory.delete(id)
    }
    reserved.add(index)
    memory.set(node.id, { slotIndex: index, lastSeen: now })
  }
  return nodes.map(node => ({ node, slotIndex: memory.get(node.id).slotIndex }))
}

export function buildStreetPath(a, b) {
  const sameBank = a.district === b.district
  const y = (a.wy + b.wy < 0 ? -1 : 1) * BRIDGE
  const exit = (lot, target) => lot.wy + (Math.sign(target - lot.wy) || -Math.sign(lot.wy) || 1) * BLOCK / 2
  const ay = exit(a, sameBank ? b.wy : y)
  const by = exit(b, sameBank ? a.wy : y)
  const pts = [{ x: a.wx, y: a.wy }, { x: a.wx, y: ay }]
  if (sameBank) {
    const x = a.wx + (Math.sign(b.wx - a.wx) || -Math.sign(a.wx)) * AVENUE / 2
    pts.push({ x, y: ay }, { x, y: by })
  } else {
    const x = Math.sign(a.wx) * QUAY
    pts.push({ x, y: ay }, { x, y }, { x: -x, y }, { x: -x, y: by })
  }
  pts.push({ x: b.wx, y: by }, { x: b.wx, y: b.wy })
  return pts
}

export const roofHeight = b => b.displayH + (['spire', 'lantern'].includes(b.style) ? 28 : 14)

export function layoutCity(graph, previous = [], { slotMemory = null, now = Date.now() } = {}) {
  const nodes = graph?.nodes ?? []
  const links = graph?.links ?? []
  const loads = new Map()
  for (const l of links) {
    for (const id of new Set([l.from, l.to])) loads.set(id, (loads.get(id) ?? 0) + l.sent + l.received)
  }
  const peak = Math.max(1, ...loads.values())
  const byLoad = (a, b) => (loads.get(b.id) ?? 0) - (loads.get(a.id) ?? 0) || a.name.localeCompare(b.name)
  const prevHeight = new Map(previous.map(b => [b.id, b.displayH ?? b.h]))
  const buildings = []
  for (const [district, side, sign] of [['mac', 'west', -1], ['cloud', 'east', 1]]) {
    const members = nodes.filter(n => (n.kind === 'remote') === (district === 'cloud')).sort(byLoad).slice(0, LOTS.length)
    const memory = slotMemory?.[side] ?? new Map(previous.filter(b => b.district === district)
      .map(b => [b.id, { slotIndex: b.slotIndex, lastSeen: now }]))
    for (const { node, slotIndex } of assignStableSlots(members, memory, now)) {
      const lot = LOTS[slotIndex]
      const load = loads.get(node.id) ?? 0
      const busy = Math.pow(load / peak, 0.4)
      const h = 31 + busy * 120
      buildings.push({
        id: node.id, name: shortName(node, 17), fullName: node.name,
        district, slotIndex, wx: sign * lot.x, wy: lot.y,
        h, displayH: prevHeight.get(node.id) ?? h, busy, load,
        ...buildingAppearance(node.id, district),
      })
    }
  }

  const byId = new Map(buildings.map(b => [b.id, b]))
  const routes = []
  for (const l of links) {
    const a = byId.get(l.from), b = byId.get(l.to)
    if (!a || !b) continue
    const rate = l.sent + l.received
    const local = l.local || (a.district === 'mac' && b.district === 'mac')
    const pts = buildStreetPath(a, b)
    let length = 0
    const segments = []
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], dx = pts[i].x - p.x, dy = pts[i].y - p.y
      const len = Math.hypot(dx, dy)
      if (len < 0.001) continue
      segments.push({ ...p, dx: dx / len, dy: dy / len, start: length, len })
      length += len
    }
    routes.push({ id: l.id, from: a.id, to: b.id, local, rate, sent: l.sent, received: l.received,
      share: Math.sqrt(rate / peak), color: local ? 'blue' : 'yellow', pts, length, segments })
  }
  return { buildings, routes }
}

export function streetPosition(route, u, reverse) {
  const d = (reverse ? 1 - u : u) * route.length
  const s = route.segments.find(s => d < s.start + s.len) ?? route.segments.at(-1)
  const sign = reverse ? -1 : 1
  return {
    x: s.x + s.dx * (d - s.start) - s.dy * 0.038 * sign,
    y: s.y + s.dy * (d - s.start) + s.dx * 0.038 * sign,
    dx: s.dx * sign, dy: s.dy * sign,
  }
}
