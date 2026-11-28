import { d3, bytes } from './util.js'
import { mountGlobe } from './globe.js'
import { connectionWidth, flowPhase, linkHighlighted, shortName } from './flow-style.js'
import { createServiceIconElement, renderServiceIconSVG, serviceMonogram } from './icons.js'

const rate = n => `${bytes(Math.max(0, n))}/s`
// A moving pulse: a single continuous tapered ribbon, PULSE_LENGTH pixels long, fading smoothly to 0 at the tail.
const PULSE_LENGTH = 52
const PULSE_SAMPLES = 9
const total = link => link.sent + link.received
const color = node => node.key?.startsWith('local:') ? 'var(--local)' : node.kind === 'remote' ? 'var(--accent)' : 'var(--node-ink)'

export function projectActivity(sample, { query = '', focus = null, previous = [] } = {}) {
  const lookup = new Map((sample.nodes ?? []).map(n => [n.id, n]))
  const needle = query.trim().toLocaleLowerCase()
  const links = (sample.links ?? []).filter(l => {
    if (focus && l.from !== focus && l.to !== focus) return false
    return !needle || [lookup.get(l.from)?.name, lookup.get(l.to)?.name, ...l.hosts, ...l.ports].some(v => String(v ?? '').toLocaleLowerCase().includes(needle))
  })
  const weights = new Map()
  for (const l of links) for (const id of [l.from, l.to]) weights.set(id, (weights.get(id) ?? 0) + total(l) + l.connections)
  const remembered = new Map((query || focus ? [] : previous).map(n => [n.id, n]))
  const active = [...lookup.values()].filter(n => weights.has(n.id)).map(node => {
    const last = remembered.get(node.id)
    const elapsed = Math.max(0, (sample.at ?? 0) - (last?.scoreAt ?? 0))
    const score = Math.max(weights.get(node.id), (last?.score ?? 0) * Math.exp(-elapsed / 6500))
    return { ...node, score, scoreAt: sample.at ?? 0 }
  })
  const remap = new Map()
  const nodes = []
  for (const external of [false, true]) {
    const candidates = active.filter(n => (n.kind === 'remote') === external)
      .sort((a, b) => (b.id === focus) - (a.id === focus) || Number(remembered.has(b.id)) - Number(remembered.has(a.id)) || b.score - a.score || a.name.localeCompare(b.name))
    const cap = external ? 9 : 12
    nodes.push(...candidates.slice(0, cap))
    for (const n of candidates.slice(0, cap)) remap.set(n.id, n.id)
    const rest = candidates.slice(cap)
    if (rest.length) {
      const id = external ? 'group:remote' : 'group:program'
      nodes.push({ id, name: `Other ${external ? 'destinations' : 'programs'} · ${rest.length}`, kind: external ? 'remote' : 'program', pids: [], members: rest })
      for (const n of rest) remap.set(n.id, id)
    }
  }
  const grouped = new Map()
  for (const l of links) {
    const from = remap.get(l.from), to = remap.get(l.to)
    const id = JSON.stringify([from, to, l.local])
    const item = grouped.get(id) ?? { ...l, id, from, to, sent: 0, received: 0, connections: 0, ports: [], hosts: [], protocols: [] }
    item.sent += l.sent; item.received += l.received; item.connections += l.connections
    for (const key of ['ports', 'hosts', 'protocols']) item[key] = [...new Set([...item[key], ...l[key]])]
    grouped.set(id, item)
  }
  return { nodes, links: [...grouped.values()], connections: links.reduce((sum, l) => sum + l.connections, 0) }
}

export function programRows(graph) {
  const names = new Map(graph.nodes.map(n => [n.id, n.name]))
  const kinds = new Map(graph.nodes.map(n => [n.id, n.kind]))
  const groups = new Map()
  const credit = (id, peerId, link) => {
    if (kinds.get(id) === 'remote') return
    const group = groups.get(id) ?? { id, external: 0, local: 0, connections: 0, peers: new Map() }
    group[link.local ? 'local' : 'external'] += total(link)
    group.connections += link.connections
    group.peers.set(peerId, (group.peers.get(peerId) ?? 0) + total(link))
    groups.set(id, group)
  }
  for (const l of graph.links) {
    credit(l.from, l.to, l)
    if (l.local && l.to !== l.from) credit(l.to, l.from, l)
  }
  return [...groups.values()].map(g => {
    const peers = [...g.peers].sort((a, b) => b[1] - a[1]).map(([id]) => names.get(id))
    return { ...g, total: g.external + g.local, name: names.get(g.id),
      detail: peers.length > 2 ? `${peers.slice(0, 2).join(' · ')} +${peers.length - 2}` : peers.join(' · ') }
  }).sort((a, b) => b.total - a.total || b.connections - a.connections || a.name.localeCompare(b.name))
}

export function orderSemicircles(leftNodes, rightNodes, externalLinks) {
  let left = [...leftNodes].sort((a, b) => a.name.localeCompare(b.name))
  let right = [...rightNodes].sort((a, b) => a.name.localeCompare(b.name))
  if (left.length <= 1 || right.length <= 1 || !externalLinks.length) return { left, right }
  const leftIDs = new Set(left.map(n => n.id)), rightIDs = new Set(right.map(n => n.id))
  const edges = externalLinks.map(l => {
    const a = leftIDs.has(l.from) ? l.from : leftIDs.has(l.to) ? l.to : null
    const b = rightIDs.has(l.to) ? l.to : rightIDs.has(l.from) ? l.from : null
    return a && b ? { a, b, w: total(l) + l.connections * 1e-3 + 1e-6 } : null
  }).filter(Boolean)
  const refine = (target, fixed, side) => {
    const pos = new Map(fixed.map((n, i) => [n.id, i / Math.max(1, fixed.length - 1)]))
    const sums = new Map(), weights = new Map()
    for (const e of edges) {
      const t = side === 'right' ? e.b : e.a
      const f = side === 'right' ? e.a : e.b
      const p = pos.get(f)
      if (p === undefined) continue
      sums.set(t, (sums.get(t) ?? 0) + p * e.w)
      weights.set(t, (weights.get(t) ?? 0) + e.w)
    }
    const base = new Map(target.map((n, i) => [n.id, i / Math.max(1, target.length - 1)]))
    return [...target].sort((a, b) => {
      const wa = weights.get(a.id), wb = weights.get(b.id)
      const ka = wa ? sums.get(a.id) / wa : base.get(a.id)
      const kb = wb ? sums.get(b.id) / wb : base.get(b.id)
      return ka - kb || a.name.localeCompare(b.name)
    })
  }
  right = refine(right, left, 'right')
  left = refine(left, right, 'left')
  return { left, right }
}

function placeSlots(members, area, remembered, circular = false) {
  const placed = members.map(node => ({ node, slot: remembered.get(`${area}:${node.id}`) }))
  if (!placed.some(n => Number.isFinite(n.slot))) return placed.map((n, i) => ({ ...n, slot: (i + 0.5) / placed.length }))
  const occupied = placed.filter(n => Number.isFinite(n.slot)).map(n => n.slot).sort((a, b) => a - b)
  for (const item of placed.filter(n => !Number.isFinite(n.slot))) {
    const bounds = circular ? [...occupied, occupied[0] + 1] : [0, ...occupied, 1]
    let start = bounds[0], end = bounds[1]
    for (let i = 1; i < bounds.length - 1; i++) {
      if (bounds[i + 1] - bounds[i] > end - start) { start = bounds[i]; end = bounds[i + 1] }
    }
    item.slot = ((start + end) / 2) % 1
    occupied.push(item.slot)
    occupied.sort((a, b) => a - b)
  }
  return placed
}

export function layoutActivity(graph, width, height, previous = []) {
  const remembered = new Map(previous.map(n => [n.key, n.slot]))
  const external = graph.links.filter(l => !l.local)
  const internal = graph.links.filter(l => l.local)
  const externalIDs = new Set(external.flatMap(l => [l.from, l.to]))
  const localIDs = new Set(internal.flatMap(l => [l.from, l.to]))
  const split = external.length > 0 && internal.length > 0
  const nodes = [], arcs = [], captions = [], circles = [], summaries = []
  const loads = new Map()
  for (const link of graph.links) for (const id of [link.from, link.to]) loads.set(id, (loads.get(id) ?? 0) + total(link))
  // The internal ring sits top right; place it first so the external semicircle can keep clear of it.
  let ring = null
  if (internal.length) {
    const count = graph.nodes.filter(n => localIDs.has(n.id)).length
    const capacity = previous.find(n => n.key.startsWith('local:'))?.ringCapacity ?? count
    const r = split ? Math.min(Math.max(58, capacity * 9), width * 0.1, height * 0.17) : Math.min(width / 2 - 130, height / 2 - 70)
    const quiet = false
    ring = { r, quiet, capacity, cx: split ? width - r - 118 : width / 2, cy: split ? r + 62 : height / 2 - 5 }
    // The area the ring and its labels take up beside the semicircle; nothing is drawn for it.
    if (split) {
      const pad = quiet ? 24 : 104
      ring.area = { x: ring.cx - r - pad, y: ring.cy - r - 44, width: 2 * (r + pad), height: 2 * r + 72 }
    }
  }
  if (external.length) {
    let r = Math.min(height * 0.39, split ? width * 0.25 : width / 2 - 150)
    const cx = split ? width * 0.4 : width / 2
    let cy = Math.min(height * 0.56, height - r - 46)
    // External labels reach about 110px right of their node, and the ring's left labels about 100px left of it.
    // Where those bands share rows, slide the semicircle down, then shrink it, until they clear.
    if (ring && split) {
      const bottom = ring.area.y + ring.area.height, left = ring.area.x + 8
      const reach = () => {
        const dy = Math.max(0, cy - bottom)
        return dy >= r ? -Infinity : cx + Math.sqrt(r * r - dy * dy) + 110
      }
      while (reach() > left && cy + r < height - 46) cy += 4
      while (reach() > left && r > 80) { r -= 4; cy = Math.min(cy, height - r - 46) }
    }
    const leftRaw = graph.nodes.filter(n => externalIDs.has(n.id) && n.kind !== 'remote')
    const rightRaw = graph.nodes.filter(n => externalIDs.has(n.id) && n.kind === 'remote')
    const { left: orderedLeft, right: orderedRight } = orderSemicircles(leftRaw, rightRaw, external)
    for (const [remote, side] of [[false, orderedLeft], [true, orderedRight]]) {
      placeSlots(side, 'external', remembered).forEach(({ node: n, slot }) => {
        const y = -r + slot * 2 * r
        const x = Math.sqrt(Math.max(0, r * r - y * y)) * (remote ? 1 : -1)
        // Below about 28px between rows there is no room for a second line with the rate.
        nodes.push({ ...n, key: `external:${n.id}`, slot, x: cx + x, y: cy + y, cx, cy, right: remote, compact: false, tight: 2 * r / side.length < 28, load: loads.get(n.id) ?? 0 })
      })
      arcs.push(`M${cx},${cy - r} A${r},${r} 0 0,${remote ? 1 : 0} ${cx},${cy + r}`)
      captions.push({ text: remote ? 'External' : 'On this Mac', x: cx + (remote ? 1 : -1) * r * 0.65, y: cy - r - 22 })
    }
  }
  if (ring) {
    const { r, cx, cy } = ring
    const members = graph.nodes.filter(n => localIDs.has(n.id)).sort((a, b) => a.name.localeCompare(b.name))
    placeSlots(members, 'local', remembered, true).forEach(({ node: n, slot }) => {
      const angle = slot * Math.PI * 2 - Math.PI / 2
      nodes.push({ ...n, key: `local:${n.id}`, slot, ringCapacity: ring.capacity, x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r,
        cx, cy, right: Math.cos(angle) >= 0, compact: split, quiet: false, load: loads.get(n.id) ?? 0 })
    })
    circles.push({ cx, cy, r })
    captions.push({ text: 'Inside this Mac', x: cx, y: cy - r - 22 })
    summaries.push({ text: `${internal.reduce((sum, l) => sum + l.connections, 0)} connections`, x: cx, y: cy + 4 })
  }
  return { nodes, arcs, circles, captions, summaries }
}

export function mountMonitoring(root) {
  root.replaceChildren()
  root.classList.add('monitoring-board')
  const panel = document.createElement('div')
  panel.className = 'monitoring-root'
  panel.dataset.palette = 'pantone'
  let style = 'lake'
  try {
    const param = new URLSearchParams(location.search).get('style')
    const saved = localStorage.getItem('skyeye.monitorStyle')
    if (param === 'glass' || param === 'lake') style = param
    else if (saved === 'glass' || saved === 'lake') style = saved
  } catch {}
  panel.dataset.style = style
  panel.innerHTML = `
    <div class="monitor-metrics">
      <div><div class="metric-head"><span class="metric-label">Download</span><span class="spark-peak" data-peak="received"></span></div><strong data-metric="received">—</strong><svg class="metric-spark" data-spark="received" viewBox="0 0 72 18" preserveAspectRatio="none" role="slider" aria-label="Download last 30 seconds"><path class="spark-area"></path><path class="spark-line"></path><line class="spark-cursor" y1="0" y2="18" hidden></line></svg></div>
      <div><div class="metric-head"><span class="metric-label">Upload</span><span class="spark-peak" data-peak="sent"></span></div><strong data-metric="sent">—</strong><svg class="metric-spark" data-spark="sent" viewBox="0 0 72 18" preserveAspectRatio="none" role="slider" aria-label="Upload last 30 seconds"><path class="spark-area"></path><path class="spark-line"></path><line class="spark-cursor" y1="0" y2="18" hidden></line></svg></div>
      <div><div class="metric-head"><span class="metric-label">Inside this Mac</span><span class="spark-peak" data-peak="internalRate"></span></div><strong data-metric="internalRate">—</strong><svg class="metric-spark" data-spark="internalRate" viewBox="0 0 72 18" preserveAspectRatio="none" role="slider" aria-label="Inside this Mac last 30 seconds"><path class="spark-area"></path><path class="spark-line"></path><line class="spark-cursor" y1="0" y2="18" hidden></line></svg></div>
      <div class="metric-count"><span class="metric-label">Connections</span><strong data-metric="connections">—</strong></div>
    </div>
    <div class="monitor-controls">
      <div class="monitor-navigation"><div class="monitor-view" role="group" aria-label="View">
        <button data-view="2d" aria-pressed="true">2D</button><button data-view="3d" aria-pressed="false">3D</button>
      </div><div class="monitor-style" role="group" aria-label="Style">
        <button data-style-choice="lake" aria-pressed="${style === 'lake'}">Lake</button><button data-style-choice="glass" aria-pressed="${style === 'glass'}">Glass</button>
      </div></div>
      <div class="monitor-tools">
        <input class="monitor-search" type="search" placeholder="Find a program, host or port" aria-label="Find a program, host or port">
        <div class="monitor-sampler">
          <i class="sampler-dot" aria-hidden="true"></i>
          <span class="sampler-status">Connecting…</span>
          <button class="sampler-toggle" title="Pause or resume (Space)">Pause</button>
        </div>
      </div>
    </div>
    <div class="monitor-body">
      <div class="monitor-canvas"><div class="stage-heading"><small></small></div><svg class="monitor-map" role="img" aria-label="Live network connections"></svg>
        <canvas class="monitor-globe" role="img" aria-label="3D network sphere" tabindex="0" hidden></canvas>
        <div class="globe-controls" hidden><button data-orbit aria-pressed="true">Rotate</button><button data-reset>Reset</button></div>
        <div class="monitor-empty"><i class="empty-pulse" aria-hidden="true"></i><b>Reading network counters…</b><span>The first sample sets a baseline. Rates appear a second later.</span><button class="empty-action" hidden>Clear search</button></div>
        <div class="monitor-paused" hidden><span class="paused-text">Paused · showing the last sample</span><button class="paused-action" hidden>Back to live</button></div>
        <div class="monitor-legend"><span class="legend-local">Inside this Mac</span><span class="legend-remote">External</span><span class="legend-pulse">Traffic moving now</span><span class="monitor-freshness">Waiting for samples</span></div>
      </div>
      <aside class="monitor-detail"><div class="detail-heading"></div><div class="detail-content"></div></aside>
    </div>`
  root.append(panel)
  const map = d3.select(panel.querySelector('.monitor-map'))
  const defs = map.append('defs')
  const nodeGrad = defs.append('radialGradient').attr('id', 'glass-node-grad').attr('cx', '32%').attr('cy', '28%').attr('r', '72%')
  nodeGrad.append('stop').attr('offset', '0%').attr('stop-color', '#ffffff')
  nodeGrad.append('stop').attr('offset', '65%').attr('stop-color', '#f6f9fc')
  nodeGrad.append('stop').attr('offset', '100%').attr('stop-color', '#e8eef5')
  const nodeShadow = defs.append('filter').attr('id', 'glass-node-shadow').attr('x', '-35%').attr('y', '-35%').attr('width', '170%').attr('height', '170%')
  nodeShadow.append('feDropShadow').attr('dx', '0').attr('dy', '1').attr('stdDeviation', '1.4').attr('flood-color', '#10181e').attr('flood-opacity', '0.07')
  const scene = map.append('g')
  const guides = scene.append('g').attr('class', 'monitor-guides')
  const paths = scene.append('g')
  const glassLayer = scene.append('g').attr('class', 'monitor-glass-layer').attr('aria-hidden', 'true')
  const particles = scene.append('g').attr('class', 'monitor-particles').attr('aria-hidden', 'true')
  const foreground = scene.append('g').attr('class', 'monitor-foreground').attr('pointer-events', 'none').attr('aria-hidden', 'true')
  const peers = scene.append('g')
  const center = scene.append('g').attr('class', 'monitor-center')
  let sample = null, scrubSample = null, projected = null, selected = null, hovered = null
  let query = '', focus = null, mode = '2d'
  let width = 800, height = 600, destroyed = false, animation = 0, lastTick = 0
  let lastFreshness = null, samplerRunning = true, samplerStatus = 'Connecting…'
  const positions = new Map()
  let mainNodes = [], flatNodes = []
  let trend = [], snapshots = [], showQuiet = false, alerts = []
  const post = message => window.webkit?.messageHandlers?.skyeye?.postMessage(message)
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const currentSample = () => scrubSample ?? sample
  const chosen = () => selected ?? hovered
  const fresh = () => {
    const s = currentSample()
    if (!s) return false
    if (scrubSample) return !s.warmingUp
    return s.active !== false && Date.now() - s.at < 5000
  }
  const visibleRate = value => fresh() && !currentSample()?.warmingUp ? value : 0
  const heading = panel.querySelector('.detail-heading')
  const content = panel.querySelector('.detail-content')
  const globeCanvas = panel.querySelector('.monitor-globe')
  const orbitButton = panel.querySelector('[data-orbit]')
  const searchInput = panel.querySelector('.monitor-search')
  const samplerDot = panel.querySelector('.sampler-dot')
  const samplerStatusEl = panel.querySelector('.sampler-status')
  const samplerToggle = panel.querySelector('.sampler-toggle')
  const pausedBanner = panel.querySelector('.monitor-paused')
  const pausedText = panel.querySelector('.paused-text')
  const pausedAction = panel.querySelector('.paused-action')

  function tooltipFor(id) {
    if (!id || !projected) return null
    const names = new Map(projected.nodes.map(n => [n.id, n.name]))
    const link = projected.links.find(l => l.id === id)
    if (link) {
      return `${names.get(link.from)} → ${names.get(link.to)}  ${shownRate(link.sent)}\n${names.get(link.to)} → ${names.get(link.from)}  ${shownRate(link.received)}\n${link.connections} connections · ${link.protocols.join('/')}`
    }
    const node = projected.nodes.find(n => n.id === id)
    if (!node) return null
    let load = 0, connections = 0
    for (const l of projected.links) {
      if (l.from === id || l.to === id) { load += total(l); connections += l.connections }
    }
    return `${node.name}\n${shownRate(load)} · ${connections} connections`
  }

  const globe = mountGlobe(globeCanvas, {
    onSelect(id) { selected = selected === id ? null : id; if (id === null) focus = null; paint() },
    onHover(id) { if (hovered !== id) { hovered = id; highlight() } },
    onTip(id) {
      const tip = tooltipFor(id)
      if (tip) globeCanvas.setAttribute('data-tip', tip)
      else globeCanvas.removeAttribute('data-tip')
    },
  })

  function button(text, action, className = '') {
    const el = document.createElement('button')
    el.textContent = text; el.className = className; el.addEventListener('click', action)
    return el
  }

  function updateSamplerUI() {
    const isScrubbing = Boolean(scrubSample)
    samplerDot.classList.toggle('live', !isScrubbing && samplerRunning)
    samplerDot.classList.toggle('scrub', isScrubbing)
    if (isScrubbing) {
      const ago = Math.max(0, Math.round(((sample?.at ?? Date.now()) - scrubSample.at) / 1000))
      samplerStatusEl.textContent = ago ? `History · ${ago}s ago` : 'History'
      samplerToggle.textContent = 'Live'
    } else {
      samplerStatusEl.textContent = samplerStatus
      samplerToggle.textContent = samplerRunning ? 'Pause' : 'Resume'
    }
  }

  function togglePause() {
    if (scrubSample) {
      scrubSample = null
      paint()
      return
    }
    if (window.webkit?.messageHandlers?.skyeye) {
      post({ type: 'pause' })
    } else if (window.SkyEyeMonitoringDemo) {
      if (samplerRunning) {
        window.SkyEyeMonitoringDemo.pause()
        samplerRunning = false
        samplerStatus = 'Paused'
        if (sample) sample = { ...sample, active: false }
      } else {
        window.SkyEyeMonitoringDemo.resume()
        samplerRunning = true
        samplerStatus = 'Live · 1s'
        if (sample) sample = { ...sample, active: true }
      }
      paint()
    }
  }

  function copyHost(host, el) {
    post({ type: 'copy', text: host })
    navigator.clipboard?.writeText?.(host).catch(() => {})
    el.classList.add('copied')
    clearTimeout(el._copyTimer)
    el._copyTimer = setTimeout(() => el.classList.remove('copied'), 1200)
  }

  // The panel is rebuilt only when what it lists changes; each sample then updates its numbers in place,
  // so hover, focus and scroll position survive the one-second refresh.
  let detailKey = '', detailRows = new Map()
  const shownRate = value => fresh() && !currentSample()?.warmingUp ? rate(value) : '—'

  function meterRow(item, onClick) {
    const row = button('', onClick, 'activity-row')
    row.addEventListener('mouseenter', () => { hovered = item.id; highlight() })
    row.addEventListener('mouseleave', () => { if (hovered === item.id) { hovered = null; highlight() } })
    const badge = document.createElement('span'); badge.className = 'row-icon'; badge.setAttribute('aria-hidden', 'true')
    const iconEl = createServiceIconElement(item.name)
    if (iconEl) badge.append(iconEl)
    else { const m = document.createElement('span'); m.textContent = serviceMonogram(item.name); badge.append(m) }
    const words = document.createElement('span'); words.className = 'row-names'
    const name = document.createElement('b'), sub = document.createElement('span')
    name.textContent = item.name; sub.textContent = item.detail
    words.append(name, sub)
    const number = document.createElement('small')
    const meter = document.createElement('span'); meter.className = 'row-meter'
    const ext = document.createElement('i'), loc = document.createElement('i')
    loc.className = 'local'; meter.append(ext, loc)
    row.append(badge, words, number, meter)
    detailRows.set(item.id, { number, meter, ext, loc })
    return row
  }

  function fillRows(items, maximum) {
    for (const item of items) {
      const row = detailRows.get(item.id)
      if (!row) continue
      row.number.textContent = shownRate(item.total)
      row.meter.style.width = `${100 * Math.sqrt(visibleRate(item.total) / maximum)}%`
      row.ext.style.flexGrow = item.external; row.loc.style.flexGrow = item.local
    }
  }

  function findAlertNode(program) {
    const nodes = currentSample()?.nodes ?? []
    const needle = program.toLocaleLowerCase()
    return nodes.find(n => n.name === program) ?? nodes.find(n => n.name.toLocaleLowerCase() === needle) ?? null
  }

  // Alerts from SkyEye's background scans, with what the user can do about each program.
  function alertSection() {
    const section = document.createElement('section')
    section.className = 'monitor-alerts'
    const title = document.createElement('h4')
    title.textContent = alerts.length === 1 ? '1 alert' : `${alerts.length} alerts`
    section.append(title)
    for (const alert of alerts) {
      const item = document.createElement('div'); item.className = 'alert-item'
      const name = button(alert.program, () => {
        const match = findAlertNode(alert.program)
        if (match) {
          selected = match.id; focus = match.id; query = ''; searchInput.value = ''; paint()
        } else {
          query = alert.program; searchInput.value = alert.program; selected = null; focus = null; paint()
        }
      }, 'alert-program')
      name.title = `Focus ${alert.program}`
      name.addEventListener('mouseenter', () => {
        const match = findAlertNode(alert.program)
        if (match) { hovered = match.id; highlight() }
      })
      name.addEventListener('mouseleave', () => {
        const match = findAlertNode(alert.program)
        if (match && hovered === match.id) { hovered = null; highlight() }
      })
      const text = document.createElement('p'); text.textContent = alert.text
      const actions = document.createElement('div'); actions.className = 'alert-actions'
      actions.append(button('Trust', () => post({ type: 'alert', action: 'trust', program: alert.program })))
      if (alert.muted) {
        const muted = document.createElement('span'); muted.textContent = 'Muted for a day'; actions.append(muted)
      } else {
        actions.append(button('Mute for a day', () => post({ type: 'alert', action: 'mute', program: alert.program })))
      }
      item.append(name, text, actions)
      section.append(item)
    }
    return section
  }

  function details() {
    const active = currentSample()
    if (!active || !projected) return
    const node = projected.nodes.find(n => n.id === selected)
    const link = projected.links.find(l => l.id === selected)
    const names = new Map(projected.nodes.map(n => [n.id, n.name]))
    let items = [], hidden = 0
    if (!node && !link) {
      const all = programRows(projected)
      const busy = all.filter(g => g.total > 0)
      items = showQuiet ? all : busy.slice(0, 8)
      hidden = all.length - items.length
    } else if (node && !node.members) {
      items = projected.links.filter(l => l.from === node.id || l.to === node.id).map(l => {
        const other = l.from === node.id ? l.to : l.from
        return { id: l.id, name: names.get(other), detail: `${l.connections} connections${l.local ? ' · inside this Mac' : ''}`,
          total: total(l), external: l.local ? 0 : total(l), local: l.local ? total(l) : 0 }
      }).sort((a, b) => b.total - a.total)
    }
    const maximum = Math.max(1, ...items.map(i => visibleRate(i.total)))
    const key = JSON.stringify([selected, focus, showQuiet, node?.members?.length, link?.hosts.length, items.map(i => i.id), hidden, projected.links.length, alerts.map(a => a.id + a.muted)])
    if (key === detailKey) {
      fillRows(items, maximum)
      if (link) content.querySelectorAll('.detail-direction b').forEach((b, i) => { b.textContent = shownRate(i ? link.received : link.sent) })
      return
    }
    detailKey = key
    detailRows = new Map()
    heading.replaceChildren()
    content.replaceChildren()
    if (selected || focus) heading.append(button('← All programs', () => { selected = null; focus = null; paint() }, 'detail-back'))
    const title = document.createElement('h3')
    title.textContent = node?.name ?? (link ? `${names.get(link.from)} ↔ ${names.get(link.to)}` : 'Programs')
    if (!node && !link) {
      const count = document.createElement('span'); count.className = 'activity-count'
      count.textContent = `${projected.links.length} connections`
      title.append(count)
    }
    heading.append(title)
    if (node?.members) {
      for (const member of node.members) content.append(button(member.name, () => { selected = member.id; focus = member.id; paint() }, 'activity-row plain'))
      return
    }
    if (node) {
      const p = document.createElement('p'); p.className = 'detail-meta'
      p.textContent = node.pids?.length ? `PID ${node.pids.join(', ')}` : node.kind === 'remote' ? 'External destination' : 'Local endpoint · process unavailable'
      heading.append(p)
      if (focus !== node.id) heading.append(button('Show only this', () => { focus = node.id; paint() }, 'detail-focus'))
    }
    if (link) {
      const info = document.createElement('p'); info.className = 'detail-meta'
      info.textContent = `${link.local ? 'Inside this Mac' : 'External'} · ${link.connections} connections · ${link.protocols.join(', ')}`
      content.append(info)
      for (const [label, value] of [[`${names.get(link.from)} → ${names.get(link.to)}`, link.sent], [`${names.get(link.to)} → ${names.get(link.from)}`, link.received]]) {
        const p = document.createElement('p'); p.className = 'detail-direction'
        const number = document.createElement('b'); number.textContent = shownRate(value)
        p.append(`${label}  `, number); content.append(p)
      }
      const ports = document.createElement('p'); ports.className = 'detail-meta'
      ports.textContent = `Ports ${link.ports.join(', ')}`; content.append(ports)
      for (const host of link.hosts.slice(0, 80)) {
        const row = button(host, () => copyHost(host, row), 'detail-host')
        row.title = 'Click to copy'
        content.append(row)
      }
      if (link.hosts.length > 80) { const p = document.createElement('p'); p.className = 'detail-meta'; p.textContent = `+${link.hosts.length - 80} addresses`; content.append(p) }
      return
    }
    if (!node && alerts.length) content.append(alertSection())
    for (const item of items) {
      content.append(meterRow(item, () => { selected = item.id; detailKey = ''; details(); highlight() }))
    }
    fillRows(items, maximum)
    if (!node && hidden > 0) content.append(button(`${hidden} more programs`, () => { showQuiet = true; detailKey = ''; details() }, 'quiet-toggle'))
    else if (!node && showQuiet) content.append(button('Show less', () => { showQuiet = false; detailKey = ''; details() }, 'quiet-toggle'))
    if (!items.length) {
      const p = document.createElement('p'); p.className = 'detail-meta'
      p.textContent = projected.links.length ? 'Quiet right now' : 'No matching connections'; content.prepend(p)
    }
  }

  function highlight() {
    const id = chosen()
    globe.highlight(id, selected)
    const link = projected?.links.find(l => l.id === id)
    const related = new Set(link ? [link.from, link.to] : id ? [id] : [])
    for (const l of projected?.links ?? []) if (l.from === id || l.to === id) { related.add(l.from); related.add(l.to) }
    paths.selectAll('.monitor-link').classed('dim', l => Boolean(id && l.id !== id && l.from !== id && l.to !== id))
      .classed('emphasized', l => Boolean(id && (l.id === id || l.from === id || l.to === id)))
    glassLayer.selectAll('g.glass-link').classed('dim', l => Boolean(id && l.id !== id && l.from !== id && l.to !== id))
    particles.selectAll('g.pulse-link').classed('dim', l => Boolean(id && l.id !== id && l.from !== id && l.to !== id))
    peers.selectAll('g.monitor-peer').classed('dim', n => Boolean(id && !related.has(n.id)))
      .classed('picked', n => n.id === id)
    const front = (projected?.links ?? []).map((link, index) => ({ link, index })).filter(d => linkHighlighted(d.link, id))
    foreground.selectAll('g').data(front, d => d.link.id).join('g')
      .selectAll('use').data(d => ['monitor-line', 'monitor-surface', 'monitor-flow'].map(prefix => `#${prefix}-${d.index}`))
      .join('use').attr('href', d => d)
  }

  function geometry(link) {
    const area = link.local ? 'local' : 'external'
    const a = positions.get(`${area}:${link.from}`), b = positions.get(`${area}:${link.to}`)
    if (!a || !b) return ''
    if (link.from === link.to) {
      const loop = a.compact ? 22 : 45
      return `M${a.x},${a.y} C${a.x + loop},${a.y - loop} ${a.x - loop},${a.y - loop} ${a.x},${a.y}`
    }
    if (!link.local) {
      const bend = (b.x - a.x) * 0.44
      return `M${a.x},${a.y} C${a.x + bend},${a.y} ${b.x - bend},${b.y} ${b.x},${b.y}`
    }
    return `M${a.x},${a.y} C${a.cx + (a.x - a.cx) * 0.2},${a.cy + (a.y - a.cy) * 0.2} ${b.cx + (b.x - b.cx) * 0.2},${b.cy + (b.y - b.cy) * 0.2} ${b.x},${b.y}`
  }

  function paint() {
    updateSamplerUI()
    const active = currentSample()
    if (!active || destroyed) return
    projected = projectActivity(active, { query, focus, previous: mainNodes })
    if (!query && !focus) mainNodes = projected.nodes
    if (selected && !projected.nodes.some(n => n.id === selected) && !projected.links.some(l => l.id === selected)) selected = null
    map.attr('hidden', mode === '3d' ? '' : null)
    globeCanvas.hidden = mode !== '3d'
    panel.querySelector('.globe-controls').hidden = mode !== '3d'
    if (mode === '3d') globe.update(projected)
    else paintFlat()
    paintReadouts()
  }

  function paintFlat() {
    const layout = layoutActivity(projected, width, height, query || focus ? [] : flatNodes)
    if (!query && !focus) flatNodes = layout.nodes
    guides.selectAll('path').data(layout.arcs).join('path').attr('d', d => d)
    guides.selectAll('circle').data(layout.circles).join('circle').attr('cx', d => d.cx).attr('cy', d => d.cy).attr('r', d => d.r)
    guides.selectAll('text').data(layout.captions).join('text').attr('x', d => d.x).attr('y', d => d.y)
      .attr('text-anchor', 'middle').text(d => d.text)
    center.selectAll('text').data(layout.summaries).join('text').attr('class', 'center-count')
      .attr('x', d => d.x).attr('y', d => d.y).text(d => d.text)
    positions.clear()
    for (const n of layout.nodes) positions.set(n.key, n)
    const maxRate = Math.max(1, ...projected.links.map(total))
    const dominant = new Set([...projected.links].filter(l => total(l) > 0).sort((a, b) => total(b) - total(a)).slice(0, 4).map(l => l.id))
    const line = paths.selectAll('path').data(projected.links, l => l.id)
    line.exit().filter(function() { return !this.classList.contains('departing') }).classed('departing', true)
      .interrupt().transition().duration(650).style('opacity', 0).remove()
    const enter = line.enter().append('path').attr('class', 'monitor-link').attr('d', geometry).style('opacity', 0)
      .on('mouseenter', (_, l) => { hovered = l.id; highlight() })
      .on('mouseleave', () => { hovered = null; highlight() })
      .on('click', (_, l) => { selected = selected === l.id ? null : l.id; details(); highlight() })
    const merged = enter.merge(line).attr('id', (_, i) => `monitor-line-${i}`).classed('departing', false).classed('local', l => l.local)
      .classed('carrying', l => visibleRate(total(l)) > 0).classed('dominant', l => dominant.has(l.id) && visibleRate(total(l)) > 0)
    const names = new Map(projected.nodes.map(n => [n.id, n.name]))
    merged.attr('data-tip', l => `${names.get(l.from)} → ${names.get(l.to)}  ${shownRate(l.sent)}\n${names.get(l.to)} → ${names.get(l.from)}  ${shownRate(l.received)}\n${l.connections} connections · ${l.protocols.join('/')}`)
    merged.interrupt().transition().duration(650).style('opacity', 1).attr('d', geometry)
      .attr('stroke-width', l => {
        const speed = visibleRate(total(l))
        return connectionWidth(speed, maxRate)
      })
    const dots = peers.selectAll('g.monitor-peer').data(layout.nodes, n => n.key)
    dots.exit().filter(function() { return !this.classList.contains('departing') }).classed('departing', true)
      .interrupt().transition().duration(500).style('opacity', 0).remove()
    const added = dots.enter().append('g').attr('class', 'monitor-peer').style('opacity', 0)
      .attr('transform', n => `translate(${n.x},${n.y})`).attr('tabindex', 0).attr('role', 'button')
      .on('mouseenter', (_, n) => { hovered = n.id; highlight() })
      .on('mouseleave', () => { hovered = null; highlight() })
      .on('click', (_, n) => { selected = selected === n.id ? null : n.id; details(); highlight() })
      .on('keydown', (e, n) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selected = n.id; details(); highlight() } })
    added.append('circle').attr('class', 'node-halo').attr('r', 13)
    added.append('circle').attr('class', 'node-core').attr('r', 5.5)
    added.append('g').attr('class', 'node-icon')
    added.append('text').attr('class', 'node-monogram')
    added.append('text').attr('class', 'peer-name')
    added.append('text').attr('class', 'peer-rate')
    const allDots = added.merge(dots).classed('departing', false).classed('compact', n => n.compact)
      .classed('busy', n => visibleRate(n.load) > 0).classed('remote', n => n.kind === 'remote')
      .classed('cluster', n => Boolean(n.members)).classed('local', n => n.key.startsWith('local:')).attr('aria-label', n => `${n.name} · ${n.compact ? 'inside this Mac' : n.kind === 'remote' ? 'external' : 'on this Mac'}`)
    allDots.interrupt().transition().duration(650).style('opacity', 1)
      .attr('transform', n => `translate(${n.x},${n.y})`)
    allDots.select('.node-core').attr('fill', 'url(#glass-node-grad)').attr('r', n => n.compact ? 7.5 : 11)
    allDots.select('.node-halo').attr('fill', color).attr('r', n => n.compact ? 12 : 16)
    allDots.each(function(n) {
      const g = d3.select(this)
      const iconGroup = g.select('.node-icon')
      const mono = g.select('.node-monogram')
      if (n.members) {
        iconGroup.node().dataset.iconKey = ''
        iconGroup.node().replaceChildren()
        mono.text('')
        return
      }
      const drew = renderServiceIconSVG(iconGroup.node(), n.name)
      if (drew) {
        const s = n.compact ? 0.62 : 0.84
        iconGroup.attr('transform', `scale(${s}) translate(-8,-8)`)
        mono.text('')
      } else {
        mono.text(serviceMonogram(n.name))
      }
    })
    const counts = new Map()
    for (const l of projected.links) for (const id of new Set([l.from, l.to])) counts.set(id, (counts.get(id) ?? 0) + l.connections)
    allDots.attr('data-tip', n => `${n.name}\n${shownRate(n.load)} · ${counts.get(n.id) ?? 0} connections`)
    allDots.select('.peer-name').attr('x', n => {
      const off = n.compact ? 12 : 17
      return n.right ? off : -off
    }).attr('dy', n => !n.compact && !n.tight && visibleRate(n.load) > 0 ? '-0.2em' : '0.35em').attr('text-anchor', n => n.right ? 'start' : 'end')
      .text(n => shortName(n, n.compact ? 18 : width < 740 ? 20 : 27))
    allDots.select('.peer-rate').attr('x', n => (n.right ? 1 : -1) * 18).attr('y', 13)
      .attr('text-anchor', n => n.right ? 'start' : 'end').text(n => !n.compact && !n.tight && visibleRate(n.load) > 0 ? rate(n.load) : '')
    const glassLinks = glassLayer.selectAll('g.glass-link').data(projected.links, l => l.id).join('g').attr('class', 'glass-link').attr('id', (_, i) => `monitor-surface-${i}`)
    glassLinks.each(function() {
      const g = d3.select(this)
      if (g.select('.glass-core').empty()) {
        g.append('path').attr('class', 'glass-core')
        g.append('path').attr('class', 'glass-sheen').attr('transform', 'translate(0,-0.65)')
      }
    })
    // One continuous tapered ribbon + linearGradient directly under <defs> per direction (no stepped segments).
    const gradData = projected.links.flatMap((l, idx) => [true, false].map(forward => ({ id: `pg-${idx}-${forward ? 'f' : 'r'}`, local: l.local })))
    const grads = defs.selectAll('linearGradient.pulse-grad').data(gradData, d => d.id).join('linearGradient')
      .attr('class', 'pulse-grad').attr('id', d => d.id).attr('gradientUnits', 'userSpaceOnUse')
    grads.each(function(d) {
      const g = d3.select(this)
      if (g.select('stop').empty()) {
        g.append('stop').attr('offset', '0%').attr('stop-opacity', '0')
        g.append('stop').attr('offset', '45%').attr('stop-opacity', '0.35')
        g.append('stop').attr('offset', '84%').attr('stop-opacity', '0.86')
        g.append('stop').attr('offset', '100%').attr('stop-opacity', '1')
      }
      g.selectAll('stop').style('stop-color', d.local ? 'var(--pulse-local)' : 'var(--pulse)')
    })
    const moving = particles.selectAll('g.pulse-link').data(projected.links, l => l.id).join('g').attr('class', 'pulse-link').attr('id', (_, i) => `monitor-flow-${i}`)
    moving.each(function(l, idx) {
      const group = d3.select(this).classed('local', l.local)
      group.selectAll('path').data([true, false]).join('path')
        .attr('class', 'flow-pulse')
        .attr('data-grad', forward => `pg-${idx}-${forward ? 'f' : 'r'}`)
    })
  }

  // Metrics glide to each new sample instead of jumping once a second.
  const shown = new Map()
  function tweenMetric(metric, target) {
    const from = shown.get(metric) ?? target
    shown.set(metric, target)
    const draw = value => {
      const [number, unit] = rate(value).split(' ')
      const a = document.createElement('span'), b = document.createElement('span')
      a.className = 'metric-value'; b.className = 'metric-unit'
      a.textContent = number; b.textContent = ` ${unit}`
      metric.replaceChildren(a, b)
    }
    if (reducedMotion.matches || scrubSample || from === target) { d3.select(metric).interrupt(); draw(target); return }
    d3.select(metric).interrupt().transition().duration(700).ease(d3.easeCubicOut)
      .tween('text', () => t => draw(from + (target - from) * t))
  }

  function paintReadouts() {
    const active = currentSample()
    const anchorAt = sample?.at ?? active.at
    panel.querySelector('.stage-heading small').textContent = `${active.nodes.filter(n => n.pids.length).length} programs · ${projected.connections} connections`
    const empty = panel.querySelector('.monitor-empty')
    empty.hidden = projected.links.length > 0
    if (!empty.hidden) {
      const searching = Boolean(query.trim() || focus)
      empty.querySelector('b').textContent = searching ? `Nothing matches “${query.trim() || 'this focus'}”` : 'No TCP or UDP connections right now'
      empty.querySelector('span').textContent = searching ? 'Try a program name, a host or a port number.' : 'Connections appear here as soon as a program opens one.'
      empty.querySelector('.empty-action').hidden = !searching
      empty.classList.toggle('searching', searching)
    }
    if (scrubSample) {
      const ago = Math.max(0, Math.round((anchorAt - scrubSample.at) / 1000))
      pausedText.textContent = ago ? `History · ${ago}s ago` : 'History · latest'
      pausedAction.hidden = false
      pausedBanner.hidden = false
    } else if (sample?.active === false) {
      pausedText.textContent = 'Paused · showing the last sample'
      pausedAction.hidden = true
      pausedBanner.hidden = false
    } else {
      pausedBanner.hidden = true
    }
    center.style('display', projected.links.length ? null : 'none')
    const history = trend.filter(point => point.at >= anchorAt - 30_000)
    const scrubX = scrubSample ? Math.max(0, Math.min(72, 72 * (scrubSample.at - anchorAt + 30_000) / 30_000)) : null
    for (const key of ['sent', 'received', 'internalRate']) {
      const metric = panel.querySelector(`[data-metric="${key}"]`)
      if (fresh() && !active.warmingUp) tweenMetric(metric, active[key])
      else { shown.delete(metric); d3.select(metric).interrupt(); metric.textContent = '—' }
      const peak = Math.max(0, ...history.map(point => point[key]))
      const peakEl = panel.querySelector(`[data-peak="${key}"]`)
      peakEl.textContent = peak > 0 ? `peak ${rate(peak)}` : ''
      const ceiling = Math.max(1, peak)
      const xs = history.map(point => (72 * (point.at - anchorAt + 30_000) / 30_000).toFixed(1))
      const path = history.length > 1 ? history.map((point, i) => `${i ? 'L' : 'M'}${xs[i]},${(16 - 13 * point[key] / ceiling).toFixed(1)}`).join(' ') : ''
      panel.querySelector(`[data-spark="${key}"] .spark-line`).setAttribute('d', path)
      panel.querySelector(`[data-spark="${key}"] .spark-area`).setAttribute('d', path ? `${path} L${xs.at(-1)},18 L${xs[0]},18 Z` : '')
      const cursor = panel.querySelector(`[data-spark="${key}"] .spark-cursor`)
      if (scrubX !== null) {
        cursor.setAttribute('x1', scrubX.toFixed(1))
        cursor.setAttribute('x2', scrubX.toFixed(1))
        cursor.removeAttribute('hidden')
      } else {
        cursor.setAttribute('hidden', '')
      }
    }
    panel.querySelector('[data-metric="connections"]').textContent = projected.connections
    details(); highlight()
  }

  function scrubToClientX(svg, clientX) {
    if (!snapshots.length || !sample) return
    const rect = svg.getBoundingClientRect()
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)))
    const targetAt = sample.at - 30_000 + frac * 30_000
    let best = snapshots[0], bestDist = Math.abs(best.at - targetAt)
    for (const snap of snapshots) {
      const d = Math.abs(snap.at - targetAt)
      if (d < bestDist) { best = snap; bestDist = d }
    }
    if (scrubSample !== best) { scrubSample = best; paint() }
  }

  panel.querySelectorAll('.metric-spark').forEach(svg => {
    let dragging = false
    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !snapshots.length) return
      dragging = true
      svg.setPointerCapture(e.pointerId)
      scrubToClientX(svg, e.clientX)
    })
    svg.addEventListener('pointermove', e => { if (dragging) scrubToClientX(svg, e.clientX) })
    const end = e => {
      if (!dragging) return
      dragging = false
      if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId)
    }
    svg.addEventListener('pointerup', end)
    svg.addEventListener('pointercancel', end)
  })

  function setView(next) {
    if (mode === next) return
    mode = next; hovered = null
    globeCanvas.removeAttribute('data-tip')
    panel.dataset.view = mode
    panel.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === mode)))
    paint()
  }

  function setStyle(next) {
    if (style === next) return
    style = next
    panel.dataset.style = style
    panel.querySelectorAll('[data-style-choice]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.styleChoice === style)))
    try { localStorage.setItem('skyeye.monitorStyle', style) } catch {}
    paint()
  }

  panel.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)))
  panel.querySelectorAll('[data-style-choice]').forEach(b => b.addEventListener('click', () => setStyle(b.dataset.styleChoice)))
  samplerToggle.addEventListener('click', togglePause)
  pausedAction.addEventListener('click', () => { scrubSample = null; paint() })
  orbitButton.addEventListener('click', () => {
    const active = orbitButton.getAttribute('aria-pressed') !== 'true'
    orbitButton.setAttribute('aria-pressed', String(active)); globe.setOrbit(active)
  })
  panel.querySelector('[data-reset]').addEventListener('click', () => globe.reset())
  panel.querySelector('.empty-action').addEventListener('click', () => {
    searchInput.value = ''; query = ''; focus = null; selected = null; paint(); searchInput.focus()
  })
  searchInput.addEventListener('input', e => { query = e.target.value; focus = null; selected = null; paint() })
  map.on('click', e => { if (e.target === map.node()) { selected = null; focus = null; paint() } })

  const onKeyDown = e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const inInput = document.activeElement === searchInput || document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA'
    if (e.key === 'Escape') {
      if (inInput) {
        if (searchInput.value) { searchInput.value = ''; query = ''; focus = null; selected = null; paint() }
        searchInput.blur()
      } else if (scrubSample) {
        scrubSample = null; paint()
      } else if (selected || focus) {
        selected = null; focus = null; paint()
      }
      return
    }
    if (inInput) return
    if (e.key === ' ') { e.preventDefault(); togglePause() }
    else if (e.key === '/') { e.preventDefault(); searchInput.focus(); searchInput.select() }
    else if (e.key === '2') setView('2d')
    else if (e.key === '3') setView('3d')
  }
  window.addEventListener('keydown', onKeyDown)

  function tick(time) {
    if (destroyed) return
    animation = requestAnimationFrame(tick)
    if (document.hidden || time - lastTick < 16) return
    lastTick = time
    const isFresh = Boolean(fresh())
    const active = currentSample()
    if (lastFreshness !== isFresh) {
      lastFreshness = isFresh
      panel.querySelector('.monitor-freshness').textContent = scrubSample
        ? 'History snapshot'
        : isFresh ? '1 second samples' : sample?.active === false ? 'Paused' : sample ? 'No fresh sample' : 'Waiting for samples'
      if (active) paint()
    }
    if (mode === '3d') {
      globe.draw(time, { fresh: isFresh && !scrubSample, warmingUp: active?.warmingUp, reducedMotion: reducedMotion.matches })
      return
    }
    const pathByID = new Map(paths.selectAll('path').nodes().map(path => [d3.select(path).datum().id, path]))
    {
      glassLayer.selectAll('g.glass-link').each(function(l) {
        const g = d3.select(this)
        const path = pathByID.get(l.id)
        const d = path?.getAttribute('d')
        if (!d) { g.attr('visibility', 'hidden'); return }
        const linkWidth = parseFloat(path.getAttribute('stroke-width')) || 2.6
        const coreWidth = Math.max(1.3, linkWidth - 1.2)
        g.attr('visibility', 'visible')
        g.select('.glass-core').attr('d', d).attr('stroke-width', coreWidth.toFixed(2))
        g.select('.glass-sheen').attr('d', d)
      })
    }
    particles.selectAll('g.pulse-link').each(function(l) {
      if (!isFresh || scrubSample || reducedMotion.matches || visibleRate(total(l)) <= 0) {
        d3.select(this).selectAll('path').attr('visibility', 'hidden')
        return
      }
      const path = pathByID.get(l.id)
      const length = path?.getTotalLength() ?? 0
      if (!length) { d3.select(this).selectAll('path').attr('visibility', 'hidden'); return }
      const linkWidth = parseFloat(path.getAttribute('stroke-width')) || 3.6
      const pulseWidth = Math.max(1.1, Math.min(2.2, linkWidth * 0.32))
      const pulseLen = Math.min(PULSE_LENGTH, length * 0.42)
      d3.select(this).selectAll('path').each(function(forward) {
        const speed = visibleRate(forward ? l.sent : l.received)
        const el = d3.select(this)
        if (speed <= 0) { el.attr('visibility', 'hidden'); return }
        const phase = flowPhase(time, speed, l.id, !forward)
        const headDist = phase * length
        const tailDist = headDist - (forward ? 1 : -1) * pulseLen
        const pts = Array.from({ length: PULSE_SAMPLES }, (_, i) => {
          const dist = Math.max(0, Math.min(length, tailDist + (headDist - tailDist) * i / (PULSE_SAMPLES - 1)))
          return path.getPointAtLength(dist)
        })
        const tail = pts[0], head = pts[PULSE_SAMPLES - 1]
        if (Math.hypot(head.x - tail.x, head.y - tail.y) < 1.2) { el.attr('visibility', 'hidden'); return }
        const left = [], right = []
        let hdx = 1, hdy = 0
        for (let i = 0; i < PULSE_SAMPLES; i++) {
          const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(PULSE_SAMPLES - 1, i + 1)]
          const dx = next.x - prev.x, dy = next.y - prev.y
          const segLen = Math.hypot(dx, dy) || 1
          const nx = -dy / segLen, ny = dx / segLen
          const hw = (pulseWidth / 2) * Math.pow(i / (PULSE_SAMPLES - 1), 0.85)
          left.push(`${(pts[i].x + nx * hw).toFixed(1)},${(pts[i].y + ny * hw).toFixed(1)}`)
          right.push(`${(pts[i].x - nx * hw).toFixed(1)},${(pts[i].y - ny * hw).toFixed(1)}`)
          if (i === PULSE_SAMPLES - 1) { hdx = dx / segLen; hdy = dy / segLen }
        }
        const r = pulseWidth / 2
        const cap = [
          `${(head.x + (hdx * 0.86 - hdy * 0.5) * r).toFixed(1)},${(head.y + (hdy * 0.86 + hdx * 0.5) * r).toFixed(1)}`,
          `${(head.x + hdx * r).toFixed(1)},${(head.y + hdy * r).toFixed(1)}`,
          `${(head.x + (hdx * 0.86 + hdy * 0.5) * r).toFixed(1)},${(head.y + (hdy * 0.86 - hdx * 0.5) * r).toFixed(1)}`,
        ]
        const ribbon = `M${tail.x.toFixed(1)},${tail.y.toFixed(1)} L${left.slice(1).join(' L')} L${cap.join(' L')} L${right.slice(1).reverse().join(' L')} Z`
        const gradId = el.attr('data-grad')
        const grad = defs.select(`#${gradId}`)
        if (!grad.empty()) {
          grad.attr('x1', tail.x.toFixed(1)).attr('y1', tail.y.toFixed(1))
            .attr('x2', head.x.toFixed(1)).attr('y2', head.y.toFixed(1))
        }
        const fade = Math.min(1, phase * 12, (1 - phase) * 12)
        el.attr('visibility', 'visible').attr('d', ribbon).attr('fill', `url(#${gradId})`).attr('opacity', fade.toFixed(3))
      })
    })
  }
  animation = requestAnimationFrame(tick)
  const observer = new ResizeObserver(entries => {
    const rect = entries[0].contentRect
    width = Math.max(400, rect.width); height = Math.max(400, rect.height)
    map.attr('viewBox', `0 0 ${width} ${height}`)
    globe.resize(width, height)
    paint()
  })
  observer.observe(panel.querySelector('.monitor-canvas'))
  return {
    setAlerts(value) {
      alerts = Array.isArray(value?.alerts) ? value.alerts : []
      detailKey = ''
      if (currentSample()) details()
    },
    update(value) {
      if (typeof value?.running === 'boolean') samplerRunning = value.running
      else if (value?.active === false) samplerRunning = false
      if (typeof value?.status === 'string') samplerStatus = value.status
      else if (value?.active === false) samplerStatus = 'Paused'
      else if (value?.nodes) samplerStatus = value.warmingUp ? 'Measuring…' : 'Live · 1s'
      updateSamplerUI()
      if (!value?.nodes || !value?.links) return
      if (value.active !== false && !value.warmingUp && value.at > (trend.at(-1)?.at ?? 0)) {
        if (trend.length && value.at - trend.at(-1).at > 5000) { trend = []; snapshots = [] }
        trend.push({ at: value.at, sent: value.sent, received: value.received, internalRate: value.internalRate })
        trend = trend.filter(point => point.at >= value.at - 30_000).slice(-60)
        snapshots.push(value)
        snapshots = snapshots.filter(snap => snap.at >= value.at - 32_000).slice(-35)
      }
      sample = value; lastFreshness = null
      if (!scrubSample) paint()
      else paintReadouts()
    },
    destroy() {
      destroyed = true
      window.removeEventListener('keydown', onKeyDown)
      globe.destroy()
      cancelAnimationFrame(animation)
      observer.disconnect()
      paths.selectAll('*').interrupt()
      peers.selectAll('*').interrupt()
      root.classList.remove('monitoring-board')
    },
  }
}
