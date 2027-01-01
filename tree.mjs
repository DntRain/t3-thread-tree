// Prefer the live thread shell over older snapshots of the same thread.
export function threadForest(sources, current, projectId, hidden = () => false, forksOnly = false, references = new Map()) {
  const nodes = new Map()
  for (const group of sources)
    for (const item of group || []) {
      if (!item?.id || nodes.has(item.id) || item.deletedAt || hidden(item.id)) continue
      if (projectId && item.projectId !== projectId) continue
      const lineage = item.lineage || {}
      const parent = item.forkedFrom?.type === 'run' ? item.forkedFrom.threadId : lineage.parentThreadId
      const kind = lineage.sideChat
        ? 'side'
        : lineage.relationshipToParent === 'subagent'
          ? 'agent'
          : parent
            ? 'fork'
            : 'root'
      if (forksOnly && (kind === 'side' || kind === 'agent')) continue
      nodes.set(item.id, {
        id: item.id,
        projectId: item.projectId,
        title: item.title || item.id,
        current: item.id === current,
        parent,
        kind,
        archive: !!item.archivedAt,
        settled: !!item.settledAt,
        status: item.activityRunStatus ?? item.status,
        created: String(item.createdAt || ''),
        updated: String(item.updatedAt || ''),
        children: [],
      })
    }
  for (const [child, { parent, project }] of references) {
    const node = nodes.get(child)
    if (node?.kind !== 'root' || child === parent || !project) continue
    if (node.projectId !== project || nodes.get(parent)?.projectId !== project) continue
    node.parent = parent
    node.kind = 'reference'
  }
  // Break malformed cycles before constructing the forest.
  const visited = new Set()
  for (const node of nodes.values()) {
    let p = node
    const path = new Set()
    while (p && !visited.has(p.id)) {
      if (path.has(p.id)) {
        const cut = Array.from(path, (id) => nodes.get(id)).slice([...path].indexOf(p.id))
          .find((n) => n.kind === 'reference') || p
        cut.parent = null
        cut.kind = 'root'
        break
      }
      path.add(p.id)
      p = nodes.get(p.parent)
    }
    for (const id of path) visited.add(id)
  }
  const roots = []
  for (const node of nodes.values()) {
    const parent = nodes.get(node.parent)
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  for (const root of roots) {
    const stack = [{ node: root, depth: 0, last: true, guides: [] }]
    root.rows = []
    root.latest = ''
    while (stack.length) {
      const { node, depth, last, guides } = stack.pop()
      Object.assign(node, { depth, last, guides, rootId: root.id })
      root.rows.push(node)
      if (node.updated > root.latest) root.latest = node.updated
      node.children.sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id))
      const lines = depth && !last ? [...guides, depth] : guides
      for (let i = node.children.length - 1; i >= 0; i--)
        stack.push({
          node: node.children[i],
          depth: depth + 1,
          last: i === node.children.length - 1,
          guides: lines,
        })
    }
  }
  const active = nodes.get(nodes.get(current)?.rootId)
  roots.sort((a, b) => (a === active ? -1 : b === active ? 1 : b.latest.localeCompare(a.latest)))
  return { roots, nodes, active }
}

export function threadLayout(roots) {
  const width = 228,
    height = 68,
    gutter = 48,
    gap = 18,
    pad = 28
  let top = pad,
    right = pad
  const positions = new Map(),
    edges = []
  for (const root of roots) {
    for (const row of root.rows) {
      if (row.children.length) continue
      positions.set(row.id, { y: top })
      top += height + gap
    }
    for (let i = root.rows.length - 1; i >= 0; i--) {
      const row = root.rows[i],
        kids = row.children
      const x = pad + row.depth * (width + gutter)
      const y = kids.length
        ? (positions.get(kids[0].id).y + positions.get(kids.at(-1).id).y) / 2
        : positions.get(row.id).y
      positions.set(row.id, { x, y })
      right = Math.max(right, x + width)
      for (const kid of kids)
        edges.push({
          reference: kid.kind === 'reference',
          x: x + width,
          y: y + height / 2,
          endX: x + width + gutter,
          endY: positions.get(kid.id).y + height / 2,
        })
    }
    top += gap
  }
  return {
    width,
    height,
    positions,
    edges,
    w: right + pad,
    h: Math.max(height + 2 * pad, top - 2 * gap + pad),
  }
}
