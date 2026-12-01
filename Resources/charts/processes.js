// The Processes tab: a tree from launchd down to each listening program.

import { RISK_LABEL, cut, d3, esc, portsOf, svg } from './util.js'

// ---- who started what --------------------------------------------------

// A branch whose listeners are all quiet app helpers starts folded, so the
// servers you started are what the tree shows first.
function quiet(node) {
  return node.leaves().every(leaf => leaf.data.risk === 'info' || leaf.data.risk == null)
}

// `view.folded` maps a pid to what the reader chose for it; anything they
// have not touched follows the rule above.
export function treeSvg(tree, programs, width, view) {
  if (!tree || tree.length < 2) return null
  const root = d3.stratify().id(d => d.pid).parentId(d => (d.ppid === 0 ? null : d.ppid))(tree)
  root.sort((a, b) => (b.height - a.height) || d3.ascending(a.data.name.toLowerCase(), b.data.name.toLowerCase()))
  const byPid = new Map(programs.map(s => [s.pid, s]))
  const isFolded = node =>
    node.children !== undefined && node.depth > 0 && (view.folded.get(node.data.pid) ?? quiet(node))

  // what is on screen: a folded node keeps its children out of the layout
  const shown = d3.hierarchy(root, node => (isFolded(node) ? null : node.children))
  // A dendrogram: every program at the end of a branch lines up on the right, one per row, so no two
  // names share a line. A process with branches is named to its left, clear of them.
  const rowH = 17
  const left = 58
  const labelRoom = 132
  const depthW = Math.max(36, Math.min(130, (width - left - labelRoom) / Math.max(1, shown.height)))
  d3.cluster().nodeSize([rowH, depthW]).separation(() => 1)(shown)
  let min = Infinity
  let max = -Infinity
  shown.each(n => {
    min = Math.min(min, n.x)
    max = Math.max(max, n.x)
  })
  const height = max - min + rowH + 8
  const yOf = n => n.x - min + rowH / 2 + 4
  const xOf = n => left + n.y
  const link = d3.linkHorizontal().x(n => xOf(n)).y(n => yOf(n))
  const parts = []

  for (const l of shown.links()) parts.push(`<path class="branch" d="${link(l)}" fill="none" stroke-width="1"/>`)
  shown.each(n => {
    const node = n.data
    const d = node.data
    const program = byPid.get(d.pid)
    const folded = isFolded(node)
    const hidden = folded ? node.descendants().length - 1 : 0
    const x = xOf(n)
    const y = yOf(n)
    const branching = n.children !== undefined
    const ports = d.ports.length > 0 ? `  ${d.ports.slice(0, 2).join(', ')}${d.ports.length > 2 ? ` +${d.ports.length - 2}` : ''}` : ''
    // the name is cut to the room it has: the gap to the parent, or the column kept for the leaves
    const room = branching
      ? Math.floor(((n.depth === 0 ? left : depthW) - 12) / 5.6)
      : Math.floor((labelRoom - 14) / 5.9) - ports.length - (folded ? String(hidden).length + 2 : 0)
    const label = cut(d.name, Math.max(4, room)) + ports
    const span = label.length * 5.8 + (folded ? 34 : 16)
    const about = program
      ? `${program.name} · ${portsOf(program)}\n${RISK_LABEL[program.risk]} risk: ${program.reasons.join('; ')}\npid ${d.pid}`
      : `${d.name}\npid ${d.pid}` + (node.children ? `\n${folded ? `${hidden} below — click to open` : 'Click to fold'}` : '')
    const attrs = program ? `data-pid="${d.pid}"` : node.children && node.depth > 0 ? `data-fold="${d.pid}"` : ''
    parts.push(
      `<g class="${program ? 'mark' : node.children && node.depth > 0 ? 'fold' : ''}" ${attrs} data-tip="${esc(about)}">` +
        `<rect class="hit" x="${branching ? x - span + 7 : x - 7}" y="${y - rowH / 2}" width="${span}" height="${rowH}" rx="3"/>` +
        (program
          ? `<circle class="r-${d.risk} halo" cx="${x}" cy="${y}" r="4.5" stroke-width="1"/>`
          : `<circle class="${folded ? 'knot folded' : 'knot'}" cx="${x}" cy="${y}" r="3.5" stroke-width="1.2"/>`) +
        `<text class="${program ? 'ink' : 'muted'}" x="${branching ? x - 8 : x + 8}" y="${y + 3.5}"` +
        `${branching ? ' text-anchor="end"' : ''}${program ? ' font-weight="600"' : ''}>${esc(label)}` +
        (folded ? `<tspan class="muted" dx="5" font-weight="400">+${hidden}</tspan>` : '') +
        `</text></g>`,
    )
  })

  const listeners = tree.filter(d => d.ports.length > 0).length
  const starters = root.children?.length ?? 0
  const alt = `Process tree: ${listeners} listening programs under ${starters} processes started by launchd.`
  return { svg: svg(width, height, parts.join(''), alt), alt, listeners }
}
