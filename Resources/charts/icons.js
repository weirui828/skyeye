// Crisp monochrome 16x16 vector icons for known apps and services (works in both SVG and 2D/3D Canvas).
const SVG_NS = 'http://www.w3.org/2000/svg'

const ICONS = {
  chrome: [
    { t: 'circle', cx: 8, cy: 8, r: 6.1, s: 1.35 },
    { t: 'circle', cx: 8, cy: 8, r: 2.3, f: true },
    { t: 'path', d: 'M8 5.7h5.7M5.9 9.2 3.1 4.4M10.1 9.2 7.3 13.9', s: 1.2 },
  ],
  safari: [
    { t: 'circle', cx: 8, cy: 8, r: 6.1, s: 1.35 },
    { t: 'path', d: 'M10.9 5.1 9 9 5.1 10.9 7 7 10.9 5.1Z', f: true },
  ],
  claude: [
    { t: 'path', d: 'M4.7 12.2 7.1 3.8h1.2l2.4 8.4H9.3l-.5-2H6.6l-.5 2H4.7Zm2.2-3.2h1.5L7.7 5.9 6.9 9Z', f: true },
    { t: 'rect', x: 11.4, y: 3.8, w: 1.35, h: 8.4, rx: 0.3, f: true },
  ],
  chatgpt: [
    { t: 'circle', cx: 8, cy: 8, r: 5.4, s: 1.35, dash: [3.2, 1.6] },
    { t: 'circle', cx: 8, cy: 8, r: 2.1, s: 1.3 },
  ],
  terminal: [
    { t: 'rect', x: 2.2, y: 3.1, w: 11.6, h: 9.8, rx: 2, s: 1.35 },
    { t: 'path', d: 'M5 6.4 7.1 8 5 9.6M8.3 9.8h2.6', s: 1.35 },
  ],
  drive: [
    { t: 'path', d: 'M6.1 3.2h3.8l4 6.9-1.9 2.7H4L2.1 10.1l4-6.9Z', s: 1.3 },
    { t: 'path', d: 'M6.1 3.2 10 10.1M4 12.8l3.9-6.9M2.1 10.1h11.8', s: 1.1 },
  ],
  docker: [
    { t: 'path', d: 'M2.2 8.8h9.8c.9 0 1.6-.4 1.9-1 .4.2.8.1 1.1-.1-.2-.6-.6-.9-1.2-.9-.1-.7-.5-1.1-1-1.4-.4.5-.5 1.1-.3 1.7-.4.3-.9.4-1.5.4H2.2c0 2.5 1.6 4.4 4.7 4.4 3.4 0 5.9-1.6 6.8-4.1', s: 1.2 },
    { t: 'path', d: 'M4.2 6.8h1.4v1.3H4.2zm2.1 0h1.4v1.3H6.3zm2.1 0h1.4v1.3H8.4zm-2.1-1.9h1.4v1.3H6.3zm2.1 0h1.4v1.3H8.4z', f: true },
  ],
  postgres: [
    { t: 'ellipse', cx: 8, cy: 4.6, rx: 4.6, ry: 1.9, s: 1.3 },
    { t: 'path', d: 'M3.4 4.6v6.8c0 1 2.1 1.9 4.6 1.9s4.6-.9 4.6-1.9V4.6M3.4 8c0 1 2.1 1.9 4.6 1.9s4.6-.9 4.6-1.9', s: 1.3 },
  ],
  github: [
    { t: 'path', d: 'M8 2.2a5.8 5.8 0 0 0-1.8 11.3c.3.1.4-.1.4-.3v-1.1c-1.6.4-2-.7-2-.7-.3-.7-.6-.9-.6-.9-.5-.4 0-.4 0-.4.6 0 .9.6.9.6.5.9 1.4.6 1.7.5.1-.4.2-.6.4-.8-1.3-.1-2.7-.7-2.7-2.9 0-.6.2-1.2.6-1.6-.1-.2-.3-.8.1-1.6 0 0 .5-.2 1.6.6a5.5 5.5 0 0 1 2.9 0c1.1-.8 1.6-.6 1.6-.6.3.8.1 1.4.1 1.6.4.4.6 1 .6 1.6 0 2.2-1.4 2.8-2.7 2.9.2.2.4.6.4 1.1v1.6c0 .2.1.4.4.3A5.8 5.8 0 0 0 8 2.2Z', f: true },
  ],
  cloudflare: [
    { t: 'path', d: 'M4.2 11.4h7.8a2.2 2.2 0 0 0 .3-4.4 3.4 3.4 0 0 0-6.5-.8 2.6 2.6 0 0 0-1.6 5.2Z', s: 1.35 },
  ],
  google: [
    { t: 'path', d: 'M13.2 8.2H8v1.9h3c-.3 1.2-1.4 2-2.9 2a3.9 3.9 0 1 1 0-7.8c1 0 1.9.4 2.6 1l1.4-1.4A5.8 5.8 0 1 0 8.1 14c3.3 0 5.3-2.3 5.3-5.6 0-.4 0-.7-.2-1.2Z', f: true },
  ],
  aws: [
    { t: 'path', d: 'M3.2 10.6c2.6 1.7 6.8 1.8 9.6-.1m-1.3-.3 1.6-.1-.3 1.6', s: 1.35 },
    { t: 'path', d: 'M4.4 8.2 5.6 4.4h.9l1.2 3.8M4.8 7h2.4M9.1 4.5l.7 3.7.8-2.5.8 2.5.7-3.7', s: 1.2 },
  ],
  apple: [
    { t: 'path', d: 'M10.7 8.4c0-1.3 1-1.9 1.1-2-.6-.9-1.5-1-1.9-1-.8-.1-1.5.5-1.9.5s-1-.5-1.6-.5c-.8 0-1.6.5-2 1.2-.9 1.5-.2 3.8.6 5 .4.6.9 1.2 1.5 1.2.6 0 .8-.4 1.6-.4.7 0 .9.4 1.6.4.7 0 1.1-.6 1.5-1.2.5-.7.7-1.4.7-1.4-.1 0-1.2-.5-1.2-1.8ZM9.4 4.3c.3-.4.6-1 .5-1.6-.5 0-1.1.4-1.5.8-.3.4-.6 1-.5 1.5.6.1 1.1-.3 1.5-.7Z', f: true },
  ],
  microsoft: [
    { t: 'rect', x: 3, y: 3, w: 4.5, h: 4.5, rx: 0.4, f: true },
    { t: 'rect', x: 8.5, y: 3, w: 4.5, h: 4.5, rx: 0.4, f: true },
    { t: 'rect', x: 3, y: 8.5, w: 4.5, h: 4.5, rx: 0.4, f: true },
    { t: 'rect', x: 8.5, y: 8.5, w: 4.5, h: 4.5, rx: 0.4, f: true },
  ],
  vercel: [
    { t: 'path', d: 'M8 3.1 13.5 12.6H2.5L8 3.1Z', f: true },
  ],
  ssh: [
    { t: 'rect', x: 3, y: 6.2, w: 10, h: 6.6, rx: 1.5, s: 1.35 },
    { t: 'path', d: 'M5.6 6.2V5.1a2.4 2.4 0 0 1 4.8 0v1.1', s: 1.35 },
    { t: 'circle', cx: 8, cy: 9.5, r: 1.1, f: true },
  ],
  messages: [
    { t: 'path', d: 'M8 2.8c-3.1 0-5.6 2-5.6 4.6 0 1.4.8 2.7 2 3.5l-.6 2.2 2.3-1.1c.6.2 1.2.2 1.9.2 3.1 0 5.6-2 5.6-4.6S11.1 2.8 8 2.8Z', s: 1.35 },
  ],
  music: [
    { t: 'path', d: 'M6.4 11.4V4.5l6.2-1.2v6.9', s: 1.35 },
    { t: 'circle', cx: 4.9, cy: 11.6, r: 1.5, f: true },
    { t: 'circle', cx: 11.1, cy: 10.4, r: 1.5, f: true },
  ],
  skyeye: [
    { t: 'circle', cx: 8, cy: 8, r: 5.6, s: 1.35 },
    { t: 'circle', cx: 8, cy: 8, r: 2.2, f: true },
    { t: 'path', d: 'M8 2.4v1.4M8 12.2v1.4M2.4 8h1.4M12.2 8h1.4', s: 1.25 },
  ],
  lan: [
    { t: 'circle', cx: 8, cy: 4.2, r: 1.7, s: 1.3 },
    { t: 'circle', cx: 4.2, cy: 11.6, r: 1.7, s: 1.3 },
    { t: 'circle', cx: 11.8, cy: 11.6, r: 1.7, s: 1.3 },
    { t: 'path', d: 'M8 5.9v2.2M8 8.1 5.3 10.3M8 8.1l2.7 2.2', s: 1.2 },
  ],
  adobe: [
    { t: 'path', d: 'M3 13V3h3.6L3 13Zm10 0V3H9.4L13 13ZM8 6.8 10.3 13H8.6l-.6-1.8H6.5L8 6.8Z', f: true },
  ],
  slack: [
    { t: 'path', d: 'M6.3 3.2v9.6M9.7 3.2v9.6M3.2 6.3h9.6M3.2 9.7h9.6', s: 1.35 },
  ],
  code: [
    { t: 'path', d: 'M5.8 5.2 3 8l2.8 2.8M10.2 5.2 13 8l-2.8 2.8M8.7 4.2 7.3 11.8', s: 1.35 },
  ],
}

const MATCHERS = [
  [/chrome|chromium|brave|arc/, 'chrome'],
  [/safari|webkit/, 'safari'],
  [/claude|anthropic/, 'claude'],
  [/chatgpt|openai/, 'chatgpt'],
  [/terminal|iterm|ghostty|warp|alacritty|kitty|zsh|bash/, 'terminal'],
  [/google drive|googledrive/, 'drive'],
  [/docker|orbstack|colima|podman/, 'docker'],
  [/postgres|psql|pgadmin|mysql|redis|mongo|sqlite/, 'postgres'],
  [/github/, 'github'],
  [/cloudflare|fastly|akamai/, 'cloudflare'],
  [/google|gcp|youtube/, 'google'],
  [/aws|amazon|cloudfront/, 'aws'],
  [/apple|icloud|itunes|app store|continuity|simulator/, 'apple'],
  [/microsoft|azure|outlook|office|onedrive/, 'microsoft'],
  [/vercel/, 'vercel'],
  [/\bssh\b|openssh|tailscale|wireguard|vpn/, 'ssh'],
  [/messages|imessage|whatsapp|telegram|signal|discord/, 'messages'],
  [/music|spotify/, 'music'],
  [/skyeye/, 'skyeye'],
  [/local network|lan|router|gateway/, 'lan'],
  [/adobe|creative cloud/, 'adobe'],
  [/slack|teams|zoom/, 'slack'],
  [/code|cursor|xcode|zed|node|python|swift|frontend|backend/, 'code'],
]

export function serviceIconKey(name = '') {
  const lower = String(name).toLocaleLowerCase()
  for (const [pattern, key] of MATCHERS) if (pattern.test(lower)) return key
  return null
}

export function serviceMonogram(name = '') {
  const clean = String(name).replace(/^[^a-z0-9]+/i, '').trim()
  if (!clean) return '·'
  if (/^\d+\.\d+\./.test(clean) || clean.includes(':')) return 'IP'
  return clean.slice(0, 1).toUpperCase()
}

function buildSVGShape(shape) {
  const el = document.createElementNS(SVG_NS, shape.t)
  if (shape.t === 'path') el.setAttribute('d', shape.d)
  else if (shape.t === 'circle') {
    el.setAttribute('cx', shape.cx); el.setAttribute('cy', shape.cy); el.setAttribute('r', shape.r)
  } else if (shape.t === 'ellipse') {
    el.setAttribute('cx', shape.cx); el.setAttribute('cy', shape.cy); el.setAttribute('rx', shape.rx); el.setAttribute('ry', shape.ry)
  } else if (shape.t === 'rect') {
    el.setAttribute('x', shape.x); el.setAttribute('y', shape.y); el.setAttribute('width', shape.w); el.setAttribute('height', shape.h)
    if (shape.rx) el.setAttribute('rx', shape.rx)
  }
  el.setAttribute('fill', shape.f ? 'currentColor' : 'none')
  if (shape.s) {
    el.setAttribute('stroke', 'currentColor')
    el.setAttribute('stroke-width', shape.s)
    el.setAttribute('stroke-linecap', 'round')
    el.setAttribute('stroke-linejoin', 'round')
    if (shape.dash) el.setAttribute('stroke-dasharray', shape.dash.join(' '))
  }
  return el
}

export function renderServiceIconSVG(groupNode, name = '') {
  const key = serviceIconKey(name)
  if (groupNode.dataset.iconKey === (key ?? '')) return Boolean(key)
  groupNode.dataset.iconKey = key ?? ''
  groupNode.replaceChildren()
  if (!key) return false
  for (const shape of ICONS[key]) groupNode.append(buildSVGShape(shape))
  return true
}

export function createServiceIconElement(name = '') {
  const key = serviceIconKey(name)
  if (!key) return null
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.setAttribute('aria-hidden', 'true')
  for (const shape of ICONS[key]) svg.append(buildSVGShape(shape))
  return svg
}

const pathCache = new Map()
function path2d(d) {
  let p = pathCache.get(d)
  if (!p) { p = new Path2D(d); pathCache.set(d, p) }
  return p
}

export function drawServiceIconCanvas(ctx, name, cx, cy, size, color) {
  const key = serviceIconKey(name)
  if (!key) return false
  const scale = size / 16
  ctx.save()
  ctx.translate(cx - size / 2, cy - size / 2)
  ctx.scale(scale, scale)
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const shape of ICONS[key]) {
    if (shape.dash) ctx.setLineDash(shape.dash)
    else ctx.setLineDash([])
    if (shape.t === 'path') {
      const p = path2d(shape.d)
      if (shape.f) ctx.fill(p)
      if (shape.s) { ctx.lineWidth = shape.s; ctx.stroke(p) }
    } else if (shape.t === 'circle') {
      ctx.beginPath(); ctx.arc(shape.cx, shape.cy, shape.r, 0, Math.PI * 2)
      if (shape.f) ctx.fill()
      if (shape.s) { ctx.lineWidth = shape.s; ctx.stroke() }
    } else if (shape.t === 'ellipse') {
      ctx.beginPath(); ctx.ellipse(shape.cx, shape.cy, shape.rx, shape.ry, 0, 0, Math.PI * 2)
      if (shape.f) ctx.fill()
      if (shape.s) { ctx.lineWidth = shape.s; ctx.stroke() }
    } else if (shape.t === 'rect') {
      ctx.beginPath()
      if (ctx.roundRect) ctx.roundRect(shape.x, shape.y, shape.w, shape.h, shape.rx ?? 0)
      else ctx.rect(shape.x, shape.y, shape.w, shape.h)
      if (shape.f) ctx.fill()
      if (shape.s) { ctx.lineWidth = shape.s; ctx.stroke() }
    }
  }
  ctx.restore()
  return true
}
