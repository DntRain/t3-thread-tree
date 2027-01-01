import { DatabaseSync } from 'node:sqlite'
import { threadForest } from './tree.mjs'
import { treeReferenceParent } from './reference.mjs'

const threads = 'orchestration_v2_projection_threads'
const messages = 'orchestration_v2_projection_messages'
const search = 'orchestration_v2_message_search'
const cjk = 'orchestration_v2_message_cjk_search'

// All source queries run against a read-only snapshot. The second database
// contains IDs, relationships and change stamps only, never message bodies.
export class ThreadMemory {
  constructor(sourceFile, indexFile) {
    this.source = new DatabaseSync(sourceFile, { readOnly: true, timeout: 3000 })
    this.source.exec('PRAGMA query_only=ON')
    this.index = new DatabaseSync(indexFile, { timeout: 5000 })
    this.index.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS nodes (
        project TEXT NOT NULL, id TEXT NOT NULL, parent TEXT, kind TEXT NOT NULL,
        first_id TEXT, first_updated TEXT, reference TEXT,
        PRIMARY KEY(project,id)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS by_parent ON nodes(project,parent);
    `)
  }

  close() {
    this.source.close()
    this.index.close()
  }

  // T3 can share a stdio worker between sessions in one project. Use the
  // launcher thread to establish the project, never as an implicit query anchor.
  project(threadId, cwd) {
    const rows = threadId
      ? this.source.prepare(`SELECT p.project_id FROM ${threads} t
          JOIN projection_projects p USING(project_id)
          WHERE t.thread_id=? AND p.deleted_at IS NULL AND t.deleted_at IS NULL`).all(threadId)
      : this.source.prepare(`SELECT project_id FROM projection_projects
          WHERE workspace_root=? AND deleted_at IS NULL`).all(cwd)
    if (rows.length !== 1) throw Error('Cannot determine the T3 project. Reopen the T3 session.')
    return rows[0].project_id
  }

  snapshot(project, action) {
    try {
      this.source.exec('BEGIN')
      const version = this.source.prepare('PRAGMA data_version').get().data_version
      if (this.cache?.project === project && this.cache.version === version)
        return action(this.cache.forest)
      this.index.exec('BEGIN IMMEDIATE')
      const forest = this.sync(project)
      this.index.exec('COMMIT')
      this.cache = { project, version, forest }
      return action(forest)
    } finally {
      if (this.source.isTransaction) this.source.exec('ROLLBACK')
      if (this.index.isTransaction) this.index.exec('ROLLBACK')
    }
  }

  sync(project) {
    const rows = this.source.prepare(`
      SELECT t.thread_id AS id, t.project_id AS projectId, t.title,
        t.created_at AS createdAt, t.updated_at AS updatedAt, t.archived_at AS archivedAt,
        json_extract(t.payload_json,'$.lineage') AS lineage,
        json_extract(t.payload_json,'$.forkedFrom') AS forkedFrom,
        m.message_id AS firstId, m.updated_at AS firstUpdated
      FROM ${threads} t JOIN projection_projects p USING(project_id)
      LEFT JOIN ${messages} m ON m.rowid=(
        SELECT rowid FROM ${messages}
        WHERE thread_id=t.thread_id AND role='user' AND streaming=0
        ORDER BY created_at,message_id LIMIT 1
      )
      WHERE t.project_id=? AND t.deleted_at IS NULL AND p.deleted_at IS NULL
        AND json_extract(t.payload_json,'$.handoff.state') IS NOT 'departed'
      ORDER BY t.created_at,t.thread_id`).all(project)
    const old = new Map(this.index.prepare('SELECT * FROM nodes WHERE project=?')
      .all(project).map(r => [r.id, r]))
    const readFirst = this.source.prepare(`SELECT json_extract(payload_json,'$.text') AS text
      FROM ${messages} WHERE message_id=? AND thread_id=?
        AND coalesce(json_extract(payload_json,'$.createdBy'),'user')='user'`)
    const refs = new Map()
    for (const row of rows) {
      row.lineage = JSON.parse(row.lineage)
      row.forkedFrom = JSON.parse(row.forkedFrom)
      if (!row.firstId || row.lineage?.parentThreadId || row.forkedFrom?.type === 'run') continue
      const prior = old.get(row.id)
      const parent = prior?.first_id === row.firstId && prior.first_updated === row.firstUpdated
        ? prior.reference : treeReferenceParent(readFirst.get(row.firstId, row.id)?.text || '')
      if (parent) refs.set(row.id, { project, parent })
    }
    const forest = threadForest([rows], null, project, undefined, false, refs)
    const save = this.index.prepare('INSERT OR REPLACE INTO nodes VALUES (?,?,?,?,?,?,?)')
    for (const row of rows) {
      const n = forest.nodes.get(row.id)
      const prev = old.get(n.id)
      if (!forest.nodes.has(n.parent)) n.parent = null
      const ref = refs.get(n.id)?.parent ?? null
      if (!prev || prev.parent !== n.parent || prev.kind !== n.kind ||
          prev.first_id !== row.firstId || prev.first_updated !== row.firstUpdated ||
          prev.reference !== ref)
        save.run(project, n.id, n.parent, n.kind, row.firstId, row.firstUpdated, ref)
      old.delete(n.id)
    }
    const remove = this.index.prepare('DELETE FROM nodes WHERE project=? AND id=?')
    for (const id of old.keys()) remove.run(project, id)
    return forest
  }

  query(project, args) {
    return this.snapshot(project, forest => {
      const { limit = 12, offset = 0 } = args
      const list = selectNodes(forest, args)
      return { total: list.length, nodes: list.slice(offset, offset + limit).map(describe),
        nextOffset: offset + limit < list.length ? offset + limit : null }
    })
  }

  find(project, args) {
    return this.snapshot(project, forest => {
      const { query, limit = 5, offset = 0, role } = args
      const ids = selectNodes(forest, args).filter(n => !n.archive).map(n => n.id)
      const { terms, table, match } = planSearch(query)
      const scope = 'm.thread_id IN (SELECT value FROM json_each(?))'
      const where = ["m.streaming=0 AND m.role IN ('user','assistant')"]
      const values = [JSON.stringify(ids)]
      // Short literal searches have no rank. Sort the covering index first,
      // then visit bodies in order until we fill the page. LIMIT -1 prevents
      // flattening, and CROSS JOIN keeps the ordered cursor outermost.
      const from = match
        ? `${table} JOIN ${messages} m ON m.rowid=${table}.rowid`
        : `(SELECT m.rowid AS rid, m.created_at, m.message_id FROM ${messages} m
              WHERE ${scope} ORDER BY m.created_at DESC,m.message_id LIMIT -1) AS ordered
           CROSS JOIN ${messages} m ON m.rowid=ordered.rid
           CROSS JOIN ${table} ON ${table}.rowid=m.rowid`
      const order = match ? `${table}.rank,m.created_at DESC,m.message_id`
        : 'ordered.created_at DESC,ordered.message_id'
      if (match) {
        where.push(scope, table + ' MATCH ?')
        values.push(match)
      }
      if (role) {
        where.push('m.role=?')
        values.push(role)
      }
      // Trigram FTS cannot index one or two Latin characters. Filter these
      // literally on the scoped hits. CJK pairs have a dedicated FTS index.
      for (const t of terms) {
        if ([...t].length < 3 && !(table === cjk && isPair(t))) {
          where.push("instr(lower(json_extract(m.payload_json,'$.text')),lower(?))>0")
          values.push(t)
        }
      }
      const hits = this.source.prepare(`
        SELECT m.message_id AS messageId,m.thread_id AS threadId,m.role,m.created_at AS createdAt,
          json_extract(m.payload_json,'$.text') AS body
        FROM ${from}
        WHERE ${where.join(' AND ')}
        ORDER BY ${order}
        LIMIT ? OFFSET ?`).all(...values, limit + 1, offset)
      return {
        hits: hits.slice(0, limit).map(({ body, ...hit }) => ({
          ...hit, title: forest.nodes.get(hit.threadId).title.slice(0, 120), ...excerpt(body, terms),
        })),
        nextOffset: hits.length > limit ? offset + limit : null,
      }
    })
  }

  read(project, { messageId, offset = 0, maxChars = 800 }) {
    const result = this.source.prepare(`
      SELECT m.message_id AS messageId,m.thread_id AS threadId,m.role,m.created_at AS createdAt,
        substr(json_extract(m.payload_json,'$.text'), ?, ?) AS text
      FROM ${messages} m JOIN ${threads} t USING(thread_id)
      JOIN projection_projects p USING(project_id)
      JOIN ${search} s ON s.rowid=m.rowid
      WHERE t.project_id=? AND m.message_id=? AND t.deleted_at IS NULL
        AND t.archived_at IS NULL AND p.deleted_at IS NULL AND m.streaming=0
        AND m.role IN ('assistant','user')`).get(offset + 1, maxChars + 1, project, messageId)
    if (!result) throw Error('Message unavailable in this project.')
    const chars = [...result.text]
    result.text = chars.slice(0,maxChars).join('')
    result.nextOffset = chars.length > maxChars ? offset + maxChars : null
    return result
  }
}

function describe(n) {
  return { threadId: n.id, parentId: n.parent ?? null, rootId: n.rootId, kind: n.kind,
    title: n.title.slice(0, 120), depth: n.depth, children: n.children.length, archived: n.archive }
}

export function selectNodes(forest, {threadId, scope = threadId ? 'tree' : 'project'}) {
  const {nodes, roots} = forest
  const node = nodes.get(threadId)
  if (threadId && !node) throw Error('Thread unavailable in this project.')
  if (scope === 'project') return roots.flatMap(root => root.rows)
  if (!node) throw Error('This scope requires threadId.')
  const parent = nodes.get(node.parent)
  switch (scope) {
    case 'thread': return [node]
    case 'tree': return nodes.get(node.rootId).rows
    case 'children': return node.children
    case 'siblings': return parent?.children.filter(n => n !== node) ?? []
    case 'neighbors': return [node, ...(parent ? [parent] : []), ...node.children]
    case 'ancestors': {
      const result = []
      for (let n = parent; n; n = nodes.get(n.parent)) result.push(n)
      return result
    }
    case 'subtree': {
      const result = [node]
      for (const n of result) result.push(...n.children)
      return result
    }
    default: throw Error('Unknown tree scope.')
  }
}

const isPair = t => /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]{2}$/u.test(t)
function planSearch(query) {
  const terms = [...new Set(query.trim().split(/\s+/u))]
  if (!terms[0] || query.includes('\0') || terms.length > 8)
    throw Error('Provide one to eight literal keywords.')
  const long = terms.filter(t => [...t].length >= 3)
  const indexed = long.length ? long : terms.filter(isPair)
  const match = indexed.map(t => '"' + t.replace(/[‘’]/g, "'").replaceAll('"','""') + '"').join(' AND ')
  return { terms, match, table: long.length || !indexed.length ? search : cjk }
}

function excerpt(body, terms) {
  // Locate the first literal hit in original UTF-16 coordinates. Lowercasing
  // the whole message can change its length and shift the read offset.
  const escaped = terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const match = new RegExp(escaped.join('|'), 'iu').exec(body)
  const position = match?.index ?? 0
  // Step back up to 75 Unicode code points, keeping room for long keywords.
  const lead = Math.min(75, 240 - [...(match?.[0] ?? '')].length)
  let start = position
  for (let i = 0; i < lead && start; i++) {
    start--
    if (start && body.codePointAt(start - 1) > 0xffff) start--
  }
  // Native search handles the common BMP-only prefix without an array.
  let offset = start
  const pair = /[\uD800-\uDBFF][\uDC00-\uDFFF]/g
  const before = body.slice(0, start)
  while (pair.test(before)) offset--
  const snippet = [...body.slice(start, start + 480)].slice(0, 240).join('')
  return { offset, snippet, truncated: start > 0 || start + snippet.length < body.length }
}
