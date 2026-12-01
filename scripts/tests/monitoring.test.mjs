import test from 'node:test'
import assert from 'node:assert/strict'
globalThis.window = { d3: null }
const { projectActivity } = await import('../../Resources/charts/monitoring.js')

const edge = (from, to, local = false, sent = 100) => ({ id: `${from}-${to}`, from, to, local, sent, received: 20, connections: 2, ports: [local ? 5432 : 443], hosts: ['example.test'], protocols: ['TCP'] })
const sample = {
  nodes: [{ id: 'app', name: 'App', kind: 'program', pids: [1] }, { id: 'db', name: 'Database', kind: 'program', pids: [2] }, { id: 'web', name: 'Web', kind: 'remote', pids: [] }],
  links: [edge('app', 'db', true), edge('app', 'web'), edge('db', 'web')],
}

test('internal and external traffic share the same program node', () => {
  const graph = projectActivity(sample)
  assert.equal(graph.nodes.filter(n => n.id === 'app').length, 1)
  assert.equal(graph.links.length, 3)
  assert.equal(graph.connections, 6)
  assert.equal(graph.links.reduce((sum, l) => sum + l.sent + l.received, 0), 360)
})

test('host/port search and focus preserve matching connections', () => {
  assert.equal(projectActivity(sample, { query: '5432' }).links.length, 1)
  assert.equal(projectActivity(sample, { query: 'EXAMPLE.TEST' }).links.length, 3)
  assert.equal(projectActivity(sample, { focus: 'db' }).links.length, 2)
  assert.equal(projectActivity(sample, { query: 'not found' }).nodes.length, 0)
})

test('large maps group nodes without dropping traffic or connections', () => {
  const large = { nodes: [sample.nodes[2]], links: [] }
  for (let i = 0; i < 100; i++) {
    large.nodes.push({ id: `p${i}`, name: `Program ${i}`, kind: 'program', pids: [i] })
    large.links.push(edge(`p${i}`, 'web', false, i))
  }
  const graph = projectActivity(large)
  assert.equal(graph.nodes.length, 14)
  assert.equal(graph.connections, 200)
  assert.equal(graph.nodes.find(n => n.id === 'group:program').members.length, 88)
  assert.equal(graph.links.reduce((sum, l) => sum + l.sent, 0), 4950)
  const focused = projectActivity(large, { focus: 'p0' })
  assert.equal(focused.nodes.length, 2)
  assert.equal(focused.nodes.some(n => n.id === 'p0'), true)
})

const { layoutActivity } = await import('../../Resources/charts/monitoring.js')
test('external endpoints occupy opposite semicircles and internal links get their own inset', () => {
  const graph = projectActivity(sample)
  const layout = layoutActivity(graph, 958, 580)
  const app = layout.nodes.find(n => n.key === 'external:app')
  const remote = layout.nodes.find(n => n.key === 'external:web')
  const localApp = layout.nodes.find(n => n.key === 'local:app')
  assert(app.x < app.cx)
  assert(remote.x > remote.cx)
  assert(localApp.compact)
  assert(localApp.cx > remote.cx)
  assert(localApp.cy < remote.cy)
  assert.equal(layout.arcs.length, 2)
  assert.equal(layout.circles.length, 1)
  assert.equal(layout.nodes.filter(n => n.id === 'app').length, 2)
  for (const n of layout.nodes) {
    assert(n.x >= 0 && n.x <= 958)
    assert(n.y >= 0 && n.y <= 580)
  }
})

test('internal-only view expands the local circle without external semicircles', () => {
  const layout = layoutActivity(projectActivity(sample, { query: '5432' }), 655, 400)
  assert.equal(layout.arcs.length, 0)
  assert.equal(layout.circles.length, 1)
  assert(layout.nodes.every(n => !n.compact))
  assert(layout.circles[0].r > 100)
})

const { sphereNodes, sphereCurve, rotatePoint, projectPoint } = await import('../../Resources/charts/globe.js')
test('one sphere contains each program once, with a smaller local cap', () => {
  const graph = projectActivity(sample)
  const nodes = sphereNodes(graph.nodes)
  assert.equal(nodes.length, graph.nodes.length)
  assert.equal(nodes.filter(n => n.id === 'app').length, 1)
  for (const node of nodes) {
    assert(Math.abs(Math.hypot(...node.position) - 1) < 1e-10)
    if (node.kind === 'remote') assert(node.position[0] > -0.28)
    else assert(node.position[0] < -0.28)
  }
  assert.deepEqual(sphereNodes([...graph.nodes].reverse()), nodes)
})

test('all traffic curves, including self-connections, stay inside the sphere', () => {
  const nodes = sphereNodes(projectActivity(sample).nodes)
  for (const a of nodes) for (const b of nodes) for (const local of [false, true]) {
    assert.deepEqual(sphereCurve(a.position, b.position, 0, local), a.position)
    assert.deepEqual(sphereCurve(a.position, b.position, 1, local), b.position)
    for (let step = 0; step <= 100; step++) {
      const point = sphereCurve(a.position, b.position, step / 100, local)
      assert(point.every(Number.isFinite))
      assert(Math.hypot(...point) <= 1 + 1e-10)
    }
  }
})

test('rotation preserves the sphere and perspective distinguishes front from back', () => {
  const point = [0.4, 0.5, Math.sqrt(0.59)]
  for (const yaw of [0, 0.7, Math.PI, 5]) for (const pitch of [-Math.PI / 2, 0, 0.6, Math.PI / 2]) {
    assert(Math.abs(Math.hypot(...rotatePoint(point, yaw, pitch)) - 1) < 1e-10)
    const projected = projectPoint(point, { yaw, pitch, radius: 200 })
    assert(Object.values(projected).every(Number.isFinite))
  }
  assert(projectPoint([0.5, 0, 0.5]).scale > projectPoint([0.5, 0, -0.5]).scale)
})

test('new destinations do not displace existing nodes on the sphere', () => {
  const initial = sphereNodes(projectActivity(sample).nodes)
  const expanded = sphereNodes([...sample.nodes, { id: 'new', name: 'New destination', kind: 'remote', pids: [] }], initial)
  for (const node of initial) assert.deepEqual(expanded.find(n => n.id === node.id).position, node.position)
  const next = expanded.find(n => n.id === 'new')
  assert(next.position[0] > -0.28)
  assert(Math.abs(Math.hypot(...next.position) - 1) < 1e-10)
})

const { frontSurface, sphereLocalAt } = await import('../../Resources/charts/globe.js')
test('the smooth sphere material projects exactly onto the surface and its two regions', () => {
  for (const u of [-0.9, -0.4, 0, 0.4, 0.9]) for (const v of [-0.3, 0, 0.3]) {
    const point = frontSurface(u, v)
    assert(point)
    assert(Math.abs(Math.hypot(...point) - 1) < 1e-10)
    const screen = projectPoint(point)
    assert(Math.abs(screen.x - u) < 1e-10)
    assert(Math.abs(screen.y - v) < 1e-10)
  }
  assert.equal(frontSurface(2, 2), null)
  for (const point of [[-0.8, 0.6, 0], [0.6, 0, 0.8]]) {
    for (const yaw of [0, 0.7, 2]) for (const pitch of [-0.5, 0.3]) {
      assert.equal(sphereLocalAt(rotatePoint(point, yaw, pitch), yaw, pitch), point[0] < -0.28)
    }
  }
})

test('recently active nodes remain stable while displayed traffic uses the current counters', () => {
  const nodes = Array.from({ length: 16 }, (_, i) => ({ id: `p${i}`, name: `Program ${i}`, kind: 'program', pids: [i] }))
  nodes.push({ id: 'web', name: 'Web', kind: 'remote', pids: [] })
  const links = nodes.filter(n => n.id !== 'web').map(n => edge(n.id, 'web', false, n.id === 'p15' ? 10000 : 10))
  const first = projectActivity({ at: 1000, nodes, links })
  const next = projectActivity({ at: 2000, nodes, links: links.map(l => ({ ...l, sent: 0, received: 0 })) }, { previous: first.nodes })
  assert(next.nodes.some(n => n.id === 'p15'))
  assert.equal(next.links.reduce((sum, l) => sum + l.sent + l.received, 0), 0)
  assert.equal(next.connections, links.length * 2)
})

const { flowPhase } = await import('../../Resources/charts/flow-style.js')
test('flow motion is desynchronized, directional and bounded', () => {
  const phase = flowPhase(1000, 2000, 'first')
  assert(phase >= 0 && phase <= 1)
  assert.notEqual(phase, flowPhase(1000, 2000, 'second'))
  assert.notEqual(phase, flowPhase(1100, 2000, 'first'))
})

const { SPHERE_RIM } = await import('../../Resources/charts/globe.js')
test('material rays remain finite at every angle along the projected silhouette', () => {
  for (let step = 0; step < 1000; step++) {
    const angle = step / 1000 * Math.PI * 2
    const point = frontSurface(Math.cos(angle) * SPHERE_RIM * 0.999999, Math.sin(angle) * SPHERE_RIM * 0.999999)
    assert(point && point.every(Number.isFinite))
    assert.equal(frontSurface(Math.cos(angle) * SPHERE_RIM * 1.0001, Math.sin(angle) * SPHERE_RIM * 1.0001), null)
  }
})

const { programRows, orderSemicircles } = await import('../../Resources/charts/monitoring.js')
test('programRows credits both ends of local connections and omits remote destinations', () => {
  const graph = projectActivity(sample)
  const rows = programRows(graph)
  assert.equal(rows.some(r => r.id === 'web'), false)
  const app = rows.find(r => r.id === 'app')
  const db = rows.find(r => r.id === 'db')
  assert.equal(app.local, 120)
  assert.equal(db.local, 120)
  assert.equal(app.external, 120)
  assert.equal(db.external, 120)
})

test('orderSemicircles untangles crossed external links', () => {
  const left = [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }]
  const right = [{ id: 'x', name: 'Xray' }, { id: 'y', name: 'Yankee' }]
  const links = [edge('a', 'y', false, 500), edge('b', 'x', false, 500)]
  const ordered = orderSemicircles(left, right, links)
  assert.deepEqual(ordered.left.map(n => n.id), ['a', 'b'])
  assert.deepEqual(ordered.right.map(n => n.id), ['y', 'x'])
})

test('local ring keeps all node labels visible', () => {
  const nodes = [
    ...Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: `Program ${i}`, kind: 'program', pids: [i + 1] })),
    { id: 'web', name: 'Web', kind: 'remote', pids: [] },
  ]
  const links = [
    edge('p0', 'web', false, 50),
    ...Array.from({ length: 9 }, (_, i) => edge(`p${i}`, `p${i + 1}`, true, (i + 1) * 100)),
  ]
  const layout = layoutActivity(projectActivity({ nodes, links }), 958, 580)
  const localNodes = layout.nodes.filter(n => n.key.startsWith('local:'))
  assert.equal(localNodes.filter(n => !n.quiet).length, 10)
  assert.equal(localNodes.filter(n => n.quiet).length, 0)
})

test('traffic changes do not move existing 2D nodes or swap visible programs', () => {
  const nodes = [
    ...Array.from({ length: 16 }, (_, i) => ({ id: `p${i}`, name: `Program ${i}`, kind: 'program', pids: [i + 1] })),
    ...Array.from({ length: 4 }, (_, i) => ({ id: `r${i}`, name: `Remote ${i}`, kind: 'remote', pids: [] })),
  ]
  const links = nodes.filter(n => n.kind === 'program').flatMap((n, i) => [
    edge(n.id, `r${i % 4}`, false, 100 + i * 100),
    edge(n.id, `r${(i + 1) % 4}`, false, 10),
    edge(n.id, `p${(i + 1) % 16}`, true, 20),
  ])
  let graph = projectActivity({ at: 1000, nodes, links })
  let layout = layoutActivity(graph, 958, 580)
  const expected = new Map(layout.nodes.map(n => [n.key, [n.x, n.y]]))
  const visible = graph.nodes.map(n => n.id).sort()
  for (let step = 0; step < 20; step++) {
    const changed = links.map((l, i) => ({ ...l, sent: (i + step) % 3 === 0 ? 900_000 : 0, received: i % 2 ? 1 : 200_000 }))
    graph = projectActivity({ at: 2000 + step * 1000, nodes: [...nodes].reverse(), links: changed.reverse() }, { previous: graph.nodes })
    layout = layoutActivity(graph, 958, 580, layout.nodes)
    assert.deepEqual(graph.nodes.map(n => n.id).sort(), visible)
    for (const n of layout.nodes) assert.deepEqual([n.x, n.y], expected.get(n.key))
  }
})

test('2D additions and removals use free space without moving surviving nodes', () => {
  const first = layoutActivity(projectActivity(sample), 958, 580)
  const nodes = [...sample.nodes,
    { id: 'worker', name: 'A new worker', kind: 'program', pids: [4] },
    { id: 'remote', name: 'A new remote', kind: 'remote', pids: [] },
  ]
  const links = [...sample.links, edge('worker', 'app', true), edge('worker', 'remote')]
  const expanded = layoutActivity(projectActivity({ nodes, links }), 958, 580, first.nodes)
  for (const n of first.nodes) {
    const next = expanded.nodes.find(p => p.key === n.key)
    assert.deepEqual([next.x, next.y], [n.x, n.y])
  }
  for (const area of ['local:', 'external:']) for (const remote of [false, true]) {
    const side = expanded.nodes.filter(n => n.key.startsWith(area) && (area === 'local:' || (n.kind === 'remote') === remote))
    assert.equal(new Set(side.map(n => n.slot)).size, side.length)
  }
  const remaining = layoutActivity(projectActivity({ nodes: nodes.filter(n => n.id !== 'db'), links: links.filter(l => l.from !== 'db' && l.to !== 'db') }), 958, 580, expanded.nodes)
  for (const n of remaining.nodes) {
    const before = expanded.nodes.find(p => p.key === n.key)
    assert.deepEqual([n.x, n.y], [before.x, before.y])
  }
  const resized = layoutActivity(projectActivity({ nodes, links }), 1100, 700, expanded.nodes)
  assert(resized.nodes.some(n => n.x !== expanded.nodes.find(p => p.key === n.key).x))
  for (const n of resized.nodes) assert.equal(n.slot, expanded.nodes.find(p => p.key === n.key).slot)
})

test('city layout separates local and external buildings across the river with stable slots and styles', async () => {
  const { layoutCity, riverWestX, riverEastX, DISK_RADIUS, CITY_REFRESH_MS, buildingAppearance } = await import('../../Resources/charts/city.js')
  assert.equal(CITY_REFRESH_MS, 5000)
  const slotMemory = { west: new Map(), east: new Map() }
  const graph = projectActivity(sample)
  const first = layoutCity(graph, [], { slotMemory, now: 1000 })
  const localBuildings = first.buildings.filter(b => b.district === 'mac')
  const cloudBuildings = first.buildings.filter(b => b.district === 'cloud')
  assert.equal(localBuildings.length, 2)
  assert.equal(cloudBuildings.length, 1)
  for (const b of first.buildings) assert(Math.hypot(b.wx, b.wy) < DISK_RADIUS)
  for (const b of localBuildings) assert(b.wx < riverWestX(b.wy))
  for (const b of cloudBuildings) assert(b.wx > riverEastX(b.wy))

  const localRoute = first.routes.find(r => r.local)
  const extRoute = first.routes.find(r => !r.local)
  assert.equal(localRoute.color, 'blue')
  assert.equal(extRoute.color, 'yellow')
  assert(extRoute.pts.length >= 6)

  // Stable building slots and deterministic styles even if a service briefly disappears and returns
  const withoutDb = projectActivity({
    nodes: sample.nodes.filter(n => n.id !== 'db'),
    links: [edge('app', 'web', false, 5000)],
  })
  layoutCity(withoutDb, first.buildings, { slotMemory, now: 6000 })
  const returned = layoutCity(projectActivity({
    nodes: sample.nodes,
    links: [edge('app', 'db', true, 5000), edge('app', 'web', false, 10), edge('db', 'web', false, 9000)],
  }), first.buildings, { slotMemory, now: 11000 })
  for (const b of returned.buildings) {
    const prev = first.buildings.find(p => p.id === b.id)
    assert.equal(b.slotIndex, prev.slotIndex)
    assert.equal(b.style, prev.style)
    assert.deepEqual(b.color, prev.color)
    assert.deepEqual(buildingAppearance(b.id, b.district), { style: b.style, color: b.color })
  }
})
