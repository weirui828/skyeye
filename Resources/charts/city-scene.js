import { AVENUE, BLOCK, BRIDGE, DISK_RADIUS, LOTS, QUAY, riverCenterX, riverEastX, riverWestX, roofHeight, streetPosition } from './city-layout.js'

const R = DISK_RADIUS * 100
const TAU = Math.PI * 2
const TILT = 0.535
const WATER = -8
const bank = (side, y) => (side < 0 ? riverWestX : riverEastX)(y / 100) * 100
const trees = [
  ['#bada68', '#65b660', '#257d64'],
  ['#97e2ad', '#3cbb89', '#09796c'],
  ['#dce979', '#93c952', '#489458'],
  ['#ffe298', '#ffa659', '#df7047'],
]
const point = (x, y, z = 0) => ({ x, y, z })

export function cityScene(ctx, angle) {
  const c = Math.cos(angle), s = Math.sin(angle)
  const depth = (x, y) => s * x + c * y
  const project = (x, y, z = 0) => ({ x: c * x - s * y, y: TILT * depth(x, y) - z })
  const queue = []
  function add(x, y, draw) { queue.push({ d: depth(x, y), draw }) }
  function gradient(x, y, u, v, ...colors) {
    const g = ctx.createLinearGradient(x, y, u, v)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  function ellipse(x, y, rx, ry, fill) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU)
    ctx.fillStyle = fill; ctx.fill()
  }
  function path(coords, fill, stroke, width = 1) {
    ctx.beginPath()
    for (const p of coords) ctx.lineTo(p.x, p.y)
    if (fill) { ctx.closePath(); ctx.fillStyle = fill; ctx.fill() }
    if (stroke) { ctx.lineWidth = width; ctx.strokeStyle = stroke; ctx.stroke() }
  }
  function line(a, b, color, width = 1) {
    path([project(a.x, a.y, a.z), project(b.x, b.y, b.z)], null, color, width)
  }
  function plane(z = 0) {
    ctx.save()
    ctx.transform(c, s * TILT, -s, c * TILT, 0, -z)
  }
  function pad(x, y, w, h, radius, fill) {
    ctx.fillStyle = fill
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, radius); ctx.fill()
  }

  function island(time) {
    ctx.save()
    ctx.translate(0, 43)
    ctx.scale(1, TILT)
    const shadow = ctx.createRadialGradient(0, 0, R * 0.64, 0, 0, R * 1.14)
    shadow.addColorStop(0, '#345e8b50'); shadow.addColorStop(0.68, '#477ba432'); shadow.addColorStop(1, '#6a9abb00')
    ellipse(0, 0, R * 1.15, R * 1.15, shadow)
    ctx.restore()
    for (const [z, r, colors] of [
      [32, R - 4, ['#8bb6cc', '#e1eef4', '#9ebed4', '#76a2bf']],
      [28, R, ['#bcd5e6', '#ffffff', '#e9f5fa', '#93afc9']],
      [17, R, ['#399cd0', '#88e2f3', '#52bfdf', '#1c85bb']],
      [10, R, ['#76cde1', '#b2faf4', '#88e4f5', '#4dbbd9']],
      [8, R, ['#89d9fa', '#48bce7', '#52cdea', '#88e6ef']],
    ]) ellipse(0, z, r, r * TILT, gradient(-R, 0, R, 0, ...colors))

    plane(WATER)
    ctx.beginPath(); ctx.arc(0, 0, R - 1, 0, TAU); ctx.clip()
    ctx.fillStyle = gradient(-48, -320, 42, 325, '#88dff0', '#39b1e3', '#55cde9', '#8dece4')
    ctx.fillRect(-R, -R, 2 * R, 2 * R)
    ctx.save(); ctx.lineCap = 'round'
    for (const side of [-1, 1]) {
      const strip = []
      for (let y = -312; y <= 312; y += 12) strip.push(point(bank(side, y), y))
      path(strip, null, '#a1f8ea66', 45)
      path(strip, null, '#278ecc4a', 15)
    }
    ctx.restore()
    for (let i = 0; i < 340; i++) {
      const y = ((i * 181) % 701) - 350
      const x = (i < 195 ? ((i * 337 + i * i) % 701) - 350 : (i * 37) % 101 - 50) + 2 * Math.sin(time / 1800 + i)
      if (Math.abs(x) > 65 && x * x + y * y < 310 ** 2) continue
      const len = 1.4 + i % 9
      const tint = ['#ffffffb0', '#ffffff50', '#349fd84a'][i % 3]
      path([point(x, y), point(x + len * c, y - len * s)], null, tint, 1 + i % 3)
    }
    ctx.restore()

    for (const side of [-1, 1]) {
      const edge = []
      for (let y = -340; y <= 340; y += 8) edge.push(point(bank(side, y), y))
      const coast = [...edge, point(side * 340, 340), point(side * 340, -340)]
      for (const [z, radius, color] of [
        [WATER, 330, '#268cbc'], [-6, 326, '#b6a995'], [-2, 326, '#e7d7b7'], [0, 326, '#fff2d4'], [0, 320, '#b9de96'],
      ]) {
        plane(z)
        ctx.beginPath(); ctx.arc(0, 0, radius, 0, TAU); ctx.clip()
        path(coast, color)
        ctx.restore()
      }
      plane()
      ctx.beginPath(); ctx.arc(0, 0, 319, 0, TAU); ctx.clip()
      path(edge, null, '#fff3db', 13)
      const streets = []
      for (let col = 0; col < 3; col++) {
        const x = side * (QUAY + AVENUE * col) * 100
        streets.push([point(x, -330), point(x, 330)])
      }
      for (let row = -3; row < 3; row++) {
        const y = (row + 0.5) * BLOCK * 100
        streets.push([point(side * QUAY * 100, y), point(side * 330, y)])
      }
      for (const [width, color] of [[24, '#f7f5ec'], [17, '#ffffff'], [15, '#92a8bd']]) {
        for (const road of streets) path(road, null, color, width)
      }
      ctx.setLineDash([5, 5])
      for (const road of streets) path(road, null, '#ffffffcc', 1)
      ctx.setLineDash([])
      for (const [p] of streets.slice(0, 3)) for (const [q] of streets.slice(3)) {
        if (Math.hypot(p.x, q.y) > 305) continue
        pad(p.x, q.y, 16, 16, 2, '#92a8bd')
        ctx.fillStyle = '#f9fbf9'
        for (let i = -5; i <= 5; i += 2.5) {
          ctx.fillRect(p.x + side * 10 - 2, q.y + i, 4, 1.4)
          ctx.fillRect(p.x + i, q.y - 12, 1.4, 4)
          ctx.fillRect(p.x + i, q.y + 8, 1.4, 4)
        }
      }
      for (const { x, y } of LOTS) {
        pad(x * 100 * side, y * 100, 64, 68, 7, '#f5f4ec')
        pad(x * 100 * side, y * 100, 58, 62, 6, '#d4e9af')
      }
      ctx.restore()
      for (const y of [-206, 12, 196]) {
        const x = bank(side, y)
        plane(-4)
        pad(x - side * 8, y, 20, 11, 1, '#bb7651')
        for (let i = 0; i < 18; i += 3) pad(x - side * i, y, 2.5, 10, 0, '#f8bc7e')
        ctx.restore()
      }
    }
  }

  function tree(x, y, size, variant) {
    const base = project(x, y), r = size, tall = variant % 5 === 0
    const h = r * (tall ? 1.85 : 1.12)
    const palette = trees[variant % 11 === 0 ? 3 : variant % 3]
    ellipse(base.x + 3, base.y, r * 1.16, r * 0.52, '#3254502e')
    add(x, y, () => {
      ctx.fillStyle = '#946041'
      ctx.fillRect(base.x - 0.85, base.y - h, 1.7, h)
      const px = base.x, py = base.y - h - r * 0.6
      ellipse(px, py, r * (tall ? 0.66 : 1), h, gradient(px - r * 0.4, py - h, px + r * 0.45, py + h, ...palette))
    })
  }

  function greenery() {
    for (let i = 0; i < 94; i++) {
      const a = i / 94 * TAU
      const x = Math.cos(a) * 307, y = Math.sin(a) * 307
      if (Math.abs(x) < 70 || Math.abs(Math.abs(y) % 86 - 43) < 12 || Math.abs((Math.abs(x) + 3) % 82) < 12) continue
      if (Math.abs(x) > 256 && Math.abs(y) < 117) continue
      tree(x, y, 6 + (i * 13) % 5, i)
      if (i % 2) tree(x * 0.968, y * 0.968, 4.8, i + 7)
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 31; i++) {
        const y = i * 19 - 285
        if (Math.abs(Math.abs(y) - 129) < 16) continue
        tree(bank(side, y) + 7 * side, y, 4 + i % 4, i + 5)
      }
      for (const y of [-1, 1]) {
        plane()
        pad(118 * side, y * 251, 54, 49, 12, '#e0eead')
        ellipse(118 * side, y * 251, 16, 15, '#ffffff')
        ellipse(118 * side, y * 251, 13, 12, '#6bd5eb')
        ctx.restore()
        for (let i = 0; i < 6; i++) tree(side * (97 + i * 8), y * (273 + (i % 2) * 6), 7 + i % 3, i)
      }
    }
  }

  function lighthouse(x, y) {
    const p = project(x, y)
    add(x, y, () => {
      ellipse(p.x, p.y, 12, 6, '#b59375')
      ellipse(p.x, p.y - 2, 12, 6, '#fff3d9')
      const red = gradient(p.x - 7, 0, p.x + 7, 0, '#ffad6f', '#ff6549', '#c33c40')
      const white = gradient(p.x - 7, 0, p.x + 7, 0, '#fffbf1', '#fff', '#98b1c4')
      for (let i = 0; i < 4; i++) {
        const r = 8 - i, v = p.y - 2 - i * 8
        const fill = i % 2 ? red : white
        ellipse(p.x, v, r, r * TILT, fill)
        path([point(p.x - r, v), point(p.x - r + 1, v - 8), point(p.x + r - 1, v - 8), point(p.x + r, v)], fill)
      }
      ellipse(p.x, p.y - 34, 7, 3, '#284165')
      box(x, y, 6, 6, 34, 41, ['#ffffff', '#fffbc4', '#ffcd58'])
      ellipse(p.x, p.y - 41, 6, 3, red)
      path([point(p.x - 6, p.y - 41), point(p.x, p.y - 48), point(p.x + 6, p.y - 41)], red)
    })
  }

  function sailboat(time) {
    const x = -14 + Math.sin(time / 5000) * 3
    const y = 289 + Math.sin(time / 20000) * 16
    const p = project(x, y, WATER + 2 + Math.sin(time / 1000) * 0.6)
    ctx.save()
    ctx.translate(p.x, p.y)
    ellipse(0, 3, 15, 3, '#2488b754')
    path([point(-14, -2), point(14, -2), point(9, 3), point(-9, 3)], '#ffffff', '#288eb4', 0.8)
    path([point(-12, -1), point(11, -1)], null, '#ec6146', 1.4)
    path([point(1, -2), point(1, -32)], null, '#4d6881', 1)
    path([point(-1, -30), point(-1, -5), point(-12, -5)], '#ffffff')
    path([point(3, -24), point(3, -5), point(13, -5)], '#ff815e')
    path([point(3, -18), point(3, -13), point(8.7, -13), point(6, -18)], '#fff6ed')
    ctx.restore()
  }

  function ferry(t, direction) {
    const y = (t * 534 - 267) * direction
    const x = riverCenterX(y / 100) * 100 + direction * 13
    plane(WATER)
    ctx.translate(x, y); ctx.rotate(-0.12 * Math.cos(y * 0.0114))
    ctx.scale(direction, direction)
    path([point(-10, -34), point(0, 6), point(10, -34), point(0, -19)], '#ffffff66')
    path([point(-6, -12), point(6, -12), point(6, 7), point(0, 15), point(-6, 7)], '#ffffff', '#2884af')
    ctx.restore()
    box(x, y, 9, 15, -7, -3, ['#ffffff', '#37769d', '#235376'])
    box(x, y, 10, 12, -3, -1, ['#ffbd44', '#ff8c31', '#e77325'])
  }

  function bridge(y, suspension) {
    const x = QUAY * 100
    plane(WATER)
    pad(3, y + 3, 125, 24, 0, '#17688d50')
    ctx.restore()
    box(0, y, x * 2, 20, -5, 0, ['#90a6bd', '#69819f', '#596e89'])
    plane()
    ctx.setLineDash([6, 4])
    path([point(-x, y), point(x, y)], null, '#fffde8', 1)
    ctx.setLineDash([]); ctx.restore()
    for (const dy of [-10, 10]) {
      const v = y + dy
      const color = suspension ? '#fa6541' : '#fefdf2'
      const shade = suspension ? '#ba4135' : '#789cae'
      const post = (x, z) => point(x, v, z)
      add(0, v, () => {
        line(post(-65, 1), post(65, 1), color, 2.3)
        for (const tx of [-36, 36]) {
          box(tx, v, 8, 6, -8, 1, ['#f9f2de', '#c5c9c7', '#8c9eac'])
          if (suspension) box(tx, v, 4, 4, 1, 42, ['#ffd296', color, shade])
        }
        let prev
        for (let i = -14; i <= 14; i++) {
          const xx = i * 4.5
          const z = suspension ? (Math.abs(i) < 8 ? 9 + 31 * (i / 8) ** 2 : 40 - (Math.abs(i) - 8) * 6.2) : 3 + 20 * (1 - (i / 14) ** 2)
          const p = post(xx, z)
          if (i % 2 === 0) line(p, post(xx, 1), color, 1)
          if (prev) line(prev, p, color, suspension ? 1.55 : 3.4)
          prev = p
        }
      })
    }
    if (suspension) for (const x of [-36, 36]) {
      for (const z of [26, 37]) line(point(x, y - 10, z), point(x, y + 10, z), '#fc7149', 3)
    }
  }

  function facade(a, b, h, colors, style, seed) {
    const [light, mid, dark] = colors
    const w = b.x - a.x
    ctx.save()
    ctx.transform(w, b.y - a.y, 0, h, a.x, a.y)
    ctx.beginPath(); ctx.rect(0, 0, 1, 1); ctx.clip()
    ctx.fillStyle = gradient(0, 0, 0, 1, light, mid, dark)
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillStyle = b.y < a.y ? '#18386752' : '#ffffff16'
    ctx.fillRect(0, 0, 1, 1)
    path([point(0, 0.02), point(0.9, 0), point(0, 0.56)], '#ffffff29')
    const floors = Math.max(1, Math.floor(h / 7))
    const cols = Math.max(1, Math.ceil(w / 6))
    const fins = style === 'spire' || style === 'crown'
    const ribbon = style === 'terrace' || style === 'garden'
    for (let i = 0; i < floors; i++) {
      const top = i / floors
      ctx.fillStyle = ribbon ? '#f8feffe0' : '#ffffff77'
      ctx.fillRect(0, top, 1, (ribbon ? 0.32 : 0.13) / floors)
      ctx.fillStyle = '#163e682a'
      ctx.fillRect(0, top + (ribbon ? 0.32 : 0.13) / floors, 1, 0.11 / floors)
      for (let j = 0; j < cols; j++) {
        const n = (seed + i * 37 + j * 17 + j * i * 7) % 41
        if (n > 12) continue
        ctx.fillStyle = n < 3 ? '#fff4b6e8' : n < 7 ? '#ffffff66' : '#052f622f'
        ctx.fillRect((j + 0.09) / cols, top + 0.42 / floors, 0.81 / cols, 0.49 / floors)
      }
    }
    for (let j = 0; j <= cols; j++) {
      const wide = fins && j % 2 === 0
      ctx.fillStyle = wide ? '#f1faffeb' : '#e4f9ff80'
      ctx.fillRect(j / cols - (wide ? 0.15 : 0.05) / cols, 0, (wide ? 0.34 : 0.1) / cols, 1)
    }
    ctx.fillStyle = '#ffffffad'
    ctx.fillRect(0, 0, 1 / w, 1)
    ctx.restore()
  }

  function box(x, y, w, d, z0, z1, colors, style, seed = 0) {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => project(x + i * w / 2, y + j * d / 2, z1))
    const h = z1 - z0
    for (let i = 0; i < 4; i++) {
      const a = corners[(i + 1) % 4], b = corners[i]
      if (b.x <= a.x) continue
      const shaded = b.y < a.y
      const fill = colors[shaded ? 2 : 1]
      path([a, b, point(b.x, b.y + h), point(a.x, a.y + h)], fill, fill, 0.45)
      if (style && b.x - a.x > 2) facade(a, b, h, colors, style, seed + i)
    }
    path(corners, colors[0], style ? '#f8ffff' : null, 1.4)
  }

  const stone = ['#fffef5', '#ecf0f3', '#b1c5d6']
  function roof(x, y, w, h, b) {
    const top = h + 3
    box(x, y, w + 1, w + 1, h, top, stone)
    box(x, y, w - 4, w - 4, top, top + 0.5, [b.color[0], ...stone.slice(1)])
    if (b.style === 'spire' || b.style === 'lantern') {
      box(x, y, w * 0.52, w * 0.52, top, top + 7, stone)
      line(point(x, y, top + 7), point(x, y, top + 23), '#315982', 1.5)
      const p = project(x, y, top + 23)
      ellipse(p.x, p.y, 1.8, 1.8, '#ff7352')
    } else if (b.style === 'garden' || b.style === 'terrace') {
      box(x, y, w - 6, w - 6, top, top + 1.5, ['#abdb7f', '#77ac68', '#5f9a59'])
      for (let i = -1; i <= 1; i++) {
        const p = project(x + i * 5, y, top + 5)
        ellipse(p.x, p.y, 4, 5 - i, gradient(p.x, p.y - 4, p.x + 2, p.y + 4, ...trees[i + 1]))
      }
    } else {
      box(x - 3, y - 3, 13, 12, top, top + 7, stone)
      for (const dx of [-5, 3]) box(x + dx, y + 8, 6, 5, top, top + 3, ['#ffffff', '#9dbad5', '#7096ad'])
    }
  }

  function atrium(x, y, r, h, colors) {
    const [light, mid, dark] = colors
    const p = project(x, y, h)
    const floor = project(x, y, 11)
    const glass = gradient(p.x - r, 0, p.x + r, 0, dark, mid, light, mid, dark, mid)
    ellipse(p.x, floor.y, r, r * TILT, dark)
    ctx.fillStyle = glass
    ctx.fillRect(p.x - r, p.y, 2 * r, h - 11)
    const shade = gradient(0, p.y, 0, floor.y, '#ffffff44', '#ffffff00', '#052e6852')
    ctx.fillStyle = shade
    ctx.fillRect(p.x - r, p.y, 2 * r, h - 11)
    for (let i = 1; i < 14; i++) {
      const a = Math.PI * i / 14
      const dx = r * Math.cos(a)
      const dy = r * TILT * Math.sin(a)
      path([point(p.x + dx, p.y + dy), point(p.x + dx, floor.y + dy)], null, '#ffffff60', 0.9)
    }
    for (let z = 12; z <= h; z += 7) {
      ctx.beginPath(); ctx.ellipse(p.x, p.y + h - z, r, r * TILT, 0, 0, Math.PI)
      ctx.lineWidth = z % 21 === 12 ? 2.6 : 1.1; ctx.strokeStyle = '#f5ffffcc'; ctx.stroke()
    }
    ellipse(p.x, p.y, r + 0.8, r * TILT + 1, '#f8fffe')
    ellipse(p.x, p.y, r - 3, (r - 3) * TILT, mid)
    ellipse(p.x, p.y - 3, r * 0.62, r * 0.62 * TILT, light)
    ellipse(p.x, p.y - 6, r * 0.43, r * 0.43 * TILT, '#ffffff')
  }

  function tower(b) {
    const x = b.wx * 100, y = b.wy * 100, h = b.displayH
    const w = 36 + (h - 31) / 10
    const levels = {
      spire: [[1, 0.64], [0.78, 0.85], [0.5, 1]],
      lantern: [[0.88, 0.64], [1, 0.83], [0.62, 1]],
      terrace: [[1, 0.47], [0.82, 0.76], [0.64, 1]],
      crown: [[1, 0.86], [0.75, 1]],
      garden: [[1, 0.59], [0.74, 1]],
    }[b.style]
    const base = project(x, y)
    const shadow = [point(-32, 0), point(-4, -18), point(30, -4), point(28, 10), point(0, 18)]
    const tip = h * 0.32
    path(shadow.map((v, i) => point(base.x + v.x + (i > 0 && i < 4 ? tip : 0), base.y + v.y + (i === 3 ? tip * 0.32 : 0))), '#31538130')
    add(x, y, () => {
      box(x, y, 53, 53, 0, 3, stone)
      if (b.style === 'atrium') {
        box(x, y, w, w, 3, 12, stone)
        atrium(x, y, w * 0.54, h, b.color)
        return
      }
      box(x, y, w + 1, w + 1, 3, 10, [b.color[0], '#497799', '#2d5076'])
      box(x, y, w + 5, w + 5, 10, 13, stone)
      let z = 13
      for (const [factor, ratio] of levels) {
        const size = w * factor, next = 13 + (h - 13) * ratio
        box(x, y, size, size, z, next, b.color, b.style, b.slotIndex)
        if (ratio < 1) box(x, y, size + 1, size + 1, next, next + 2.4, stone)
        z = next + 2.4
      }
      roof(x, y, w * levels.at(-1)[0], h, b)
    })
  }

  function block(x, y, i) {
    if (i % 3 === 0) {
      for (let j = 0; j < 7; j++) tree(x + 19 * Math.cos(j), y + 19 * Math.sin(j), 5 + j, j + i)
      return
    }
    for (const dir of [-1, 1]) {
      const px = x + dir * 12, h = 11 + (i + dir) % 4 * 3
      add(px, y, () => {
        box(px, y, 19, 32, 0, h, ['#ffffff', '#faf1d9', '#ccc2b7'])
        box(px, y, 20, 33, h, h + 3, i % 2 ? ['#ffb583', '#f28154', '#bd624e'] : stone)
        box(px + 3, y - 5, 7, 9, h + 3, h + 6, stone)
      })
      tree(px, y + 22, 6, i)
    }
  }

  function vehicle(route, pos, hits) {
    const x = pos.x * 100, y = pos.y * 100
    const len = route.share > 0.45 ? 19 : 12
    const paint = route.color === 'blue' ? ['#428aff', '#235aca', '#143c86'] : ['#ffcd2d', '#ff952c', '#c06521']
    const p = project(x, y, 3)
    add(x, y, () => {
      const car = (offset, length, width, z0, z1, colors) => box(x + offset * pos.dx, y + offset * pos.dy,
        pos.dx ? length : width, pos.dx ? width : length, z0, z1, colors)
      ellipse(p.x + 1, p.y + 3, 7, 3, '#263c5666')
      car(0, len, 6, 0, 3.6, paint)
      car(-0.5, len - 4, 5, 3.6, 5, ['#24465a', '#344558', '#1a3950'])
      car(-1, len - 7, 5, 5, 5.8, len > 12 ? stone : paint)
      hits.push({ id: route.id, ...p, w: 16, h: 12 })
    })
  }

  function draw(buildings, vehicles, time) {
    const hits = []
    island(time)
    greenery()
    lighthouse(-69, 301)
    sailboat(time)
    ferry((time / 45600 + 0.44) % 1, 1)
    ferry((time / 51200 + 0.18) % 1, -1)
    bridge(-BRIDGE * 100, false)
    bridge(BRIDGE * 100, true)
    const occupied = new Set(buildings.map(b => b.slotIndex * 2 + Number(b.wx > 0)))
    for (const side of [-1, 1]) LOTS.forEach((lot, i) => {
      const x = lot.x * side * 100, y = lot.y * 100
      if (!occupied.has(i * 2 + Number(side > 0))) block(x, y, i)
      if (Math.hypot(x + 27, y - 24) < 318) tree(x + 27, y - 24, 5.4, i + 1)
      if (Math.hypot(x - 25, y + 25) < 318) tree(x - 25, y + 25, 6.5, i + 2)
    })
    for (const b of buildings) {
      tower(b)
      const x = b.wx * 100, y = b.wy * 100
      const base = project(x, y)
      const top = project(x, y, roofHeight(b))
      add(x, y, () => hits.push({ id: b.id, x: base.x, y: (base.y + top.y) / 2, w: 54, h: base.y - top.y + 12 }))
    }
    const lane = []
    for (const v of vehicles) {
      const pos = streetPosition(v.route, v.phase, v.reverse)
      if (lane.some(p => Math.abs(pos.x - p.x) < 0.15 && Math.abs(pos.y - p.y) < 0.15)) continue
      lane.push(pos)
      vehicle(v.route, pos, hits)
    }
    queue.sort((a, b) => a.d - b.d)
    for (const item of queue) item.draw()
    return hits
  }
  return { draw, project }
}
