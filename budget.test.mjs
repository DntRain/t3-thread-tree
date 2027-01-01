import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countTokens } from 'gpt-tokenizer/encoding/o200k_base'
import { serializePage } from './budget.mjs'

async function budgeted(page, args) {
  const json = await serializePage(page, args)
  assert.ok(countTokens(json, { disallowedSpecial: new Set() }) <= args.tokenBudget)
  return JSON.parse(json)
}

test('tree and ranked search pages preserve order, even with a nonzero starting offset', async () => {
  for (const key of ['nodes', 'hits']) {
    const rows = Array.from({ length: 21 }, (_, i) => ({
      threadId: String(i),
      title: '会话标题😺'.repeat(12),
      ...(key === 'hits' ? { messageId: 'm' + i, snippet: 'test '.repeat(20), offset: 0 } : {}),
    }))
    let offset = 3
    const collected = []
    do {
      const page = await budgeted(
        {
          [key]: rows.slice(offset, offset + 10),
          nextOffset: offset + 10 < rows.length ? offset + 10 : null,
        },
        { tokenBudget: 256, offset },
      )
      assert.ok(page[key].length > 0)
      collected.push(...page[key])
      if (page.nextOffset !== null) assert.equal(page.nextOffset, offset + page[key].length)
      offset = page.nextOffset
    } while (offset !== null)
    assert.deepEqual(collected, rows.slice(3))
  }
})

test('bounded reads reconstruct Unicode, JSON escapes, and literal special tokens', async () => {
  const text = '图🌊"\n\\<|endoftext|>👩‍💻'.repeat(110)
  const chars = [...text]
  let offset = 0,
    result = ''
  do {
    const page = await budgeted(
      {
        messageId: 'abc',
        threadId: 't',
        text: chars.slice(offset, offset + 500).join(''),
        nextOffset: offset + 500 < chars.length ? offset + 500 : null,
      },
      { tokenBudget: 256, offset },
    )
    assert.ok(page.text.length)
    result += page.text
    if (page.nextOffset !== null) assert.equal(page.nextOffset, [...result].length)
    offset = page.nextOffset
  } while (offset !== null)
  assert.equal(result, text)
})

test('oversized first hit keeps its keyword and correct source offset', async () => {
  for (const pos of [0, 75]) {
    const snippet = '😄'.repeat(pos) + 'needle' + '😺'.repeat(159)
    const hit = { title: '😺'.repeat(80), snippet, messageId: 'msg', threadId: 't', offset: 540 }
    const page = await budgeted(
      { hits: [hit, hit], nextOffset: 8 },
      { tokenBudget: 256, offset: 6, query: 'NEEDLE' },
    )
    assert.equal(page.nextOffset, 7)
    const reduced = page.hits[0]
    assert.equal(reduced.messageId, 'msg')
    assert.equal(reduced.truncated, true)
    assert.ok(reduced.snippet.includes('needle'))
    assert.ok(
      [...snippet]
        .slice(reduced.offset - hit.offset)
        .join('')
        .startsWith(reduced.snippet),
    )
  }
})

test('empty pages, final single nodes and impossible identifier sizes', async () => {
  const empty = { hits: [], nextOffset: null }
  assert.deepEqual(await budgeted(empty, { tokenBudget: 256 }), empty)
  const result = await budgeted(
    { nodes: [{ threadId: 't', title: '😸'.repeat(240) }], total: 1, nextOffset: null },
    { tokenBudget: 256 },
  )
  assert.equal(result.total, 1)
  assert.equal(result.nextOffset, null)
  assert.ok(result.nodes[0].title.endsWith('…'))
  await assert.rejects(
    serializePage(
      { messageId: '😿'.repeat(300), text: 'x', nextOffset: null },
      { tokenBudget: 256 },
    ),
    /Increase tokenBudget/,
  )
})
