import { test } from 'node:test'
import assert from 'node:assert/strict'
import { threadForest, threadLayout } from './tree.mjs'

const sample = [
  ['a'],
  ['b', 'a'],
  ['c', 'a'],
  ['d', 'b'],
  ['e', 'b'],
  ['f', 'b', 'subagent'],
  ['g', 'a', 'side'],
  ['h'],
  ['i', 'h'],
].map(([id, parentThreadId, type]) => ({
  id,
  title: id,
  projectId: 'p',
  lineage: { parentThreadId, sideChat: type === 'side', relationshipToParent: type },
}))

test('the compact view includes siblings, ancestors and descendants without agents', () => {
  const { active } = threadForest([sample], 'd', 'p', () => false, true)
  assert.deepEqual(
    active.rows.map((r) => [r.id, r.depth, r.guides]),
    [
      ['a', 0, []],
      ['b', 1, []],
      ['d', 2, [1]],
      ['e', 2, [1]],
      ['c', 1, []],
    ],
  )
})
test('full project includes other roots, side chats and agents and respects project and hidden filters', () => {
  const { nodes, roots } = threadForest(
    [sample, [{ id: 'other', projectId: 'other' }]],
    'd',
    'p',
    (id) => id === 'e',
  )
  assert.equal(roots.length, 2)
  assert.equal(nodes.size, 8)
  assert.equal(nodes.get('g').kind, 'side')
  assert.equal(nodes.get('f').kind, 'agent')
})
test('live, family, older and archived records reconcile by ID, preferring live titles', () => {
  const { active, nodes } = threadForest(
    [
      [sample[0], sample[1]],
      [{ ...sample[1], title: 'stale' }, sample[3]],
      [{ ...sample[2], settledAt: 'date' }],
      [{ ...sample[4], archivedAt: 'date' }],
    ],
    'e',
    'p',
  )
  assert.equal(active.rows.length, 5)
  assert.equal(nodes.get('b').title, 'b')
  assert.equal(nodes.get('c').settled, true)
  assert.equal(nodes.get('e').archive, true)
})
test('run source overrides lineage and incomplete or cyclic history cannot hang the panel', () => {
  const { roots, nodes } = threadForest(
    [
      [
        { id: 'a', lineage: { parentThreadId: 'b' } },
        { id: 'b', lineage: { parentThreadId: 'a' } },
        { id: 'c', lineage: { parentThreadId: 'missing' } },
        { id: 'd', lineage: { parentThreadId: 'a' }, forkedFrom: { type: 'run', threadId: 'c' } },
      ],
    ],
    'b',
  )
  assert.equal(roots.length, 2)
  assert.equal(nodes.get('d').rootId, 'c')
})
test('layout fits all nodes without overlap and links exactly once per child', () => {
  const { roots, nodes } = threadForest([sample], 'd', 'p')
  const { positions, width, height, w, h, edges } = threadLayout(roots)
  assert.equal(edges.length, nodes.size - roots.length)
  for (const [id, a] of positions) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + width <= w && a.y + height <= h)
    for (const [other, b] of positions)
      if (id !== other) assert.ok(Math.abs(a.x - b.x) >= width || Math.abs(a.y - b.y) >= height)
  }
})

import { treeReferencePrompt, treeReferenceParent, treeReferenceMap, treeReferenceData, treeReferenceTitle } from './reference.mjs'

test('editable reference drafts have a bounded read hint and preserve the task as title seed', () => {
  for (const chinese of [true, false]) {
    const prefix = treeReferencePrompt('source-123', chinese)
    const message = { messageText: prefix + 'Fix scrolling' }
    assert.equal(treeReferenceParent(message.messageText), 'source-123')
    assert.equal(treeReferenceTitle(message).messageText, 'Fix scrolling')
    assert.ok(message.messageText.includes('t3_thread_read'))
    assert.equal(treeReferenceParent('Fix scrolling'), undefined)
    assert.equal(treeReferenceParent('Copied [Reference fork source-123]'), undefined)
  }
  assert.throws(() => treeReferencePrompt('malformed]\ntext', true))
})

test('references form mixed trees and cannot supersede native lineage', () => {
  const raw = treeReferenceData(treeReferenceData(null, 'h', 'b', 'p'), 'b', 'h', 'p')
  const links = treeReferenceMap(raw)
  for (const compact of [true, false]) {
    const { active, nodes } = threadForest([sample], 'i', 'p', undefined, compact, links)
    assert.equal(active.id, 'a')
    assert.equal(nodes.get('h').kind, 'reference')
    assert.equal(nodes.get('b').kind, 'fork')
    assert.equal(nodes.get('i').depth, 3)
    assert.equal(threadLayout([active]).edges.filter(e => e.reference).length, 1)
  }
})

test('missing, hidden, invalid and cross-project links do not create nodes', () => {
  for (const raw of ['broken', '[null]', '[[1,2]]', '[["h","a","other"]]', '[["h","d","p"]]']) {
    const { active } = threadForest([sample], 'h', null, id => id === 'd', false, treeReferenceMap(raw))
    assert.equal(active.kind, 'root')
    assert.equal(active.rows.length, 2)
  }
})

test('a reference cycle is cut without detaching a native fork', () => {
  const { active, nodes } = threadForest([sample], 'b', null, undefined, false, treeReferenceMap('[["a","b","p"]]'))
  assert.equal(active.id, 'a')
  assert.equal(nodes.get('b').parent, 'a')
})
