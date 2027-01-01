// Budget the actual JSON string sent as MCP text. Keep control-token-looking
// content literal, as it can occur in code or old messages.
const options = { disallowedSpecial: new Set() }

export const defaultBudget = Number(process.env.THREAD_TREE_TOKEN_BUDGET ?? 1200)
if (!Number.isInteger(defaultBudget) || defaultBudget < 256 || defaultBudget > 8192)
  throw Error('THREAD_TREE_TOKEN_BUDGET must be an integer between 256 and 8192.')

export async function serializePage(
  page,
  { tokenBudget = defaultBudget, offset = 0, query = '' } = {},
) {
  const full = JSON.stringify(page)
  // Byte-level BPE can only merge bytes. Small replies need no tokenizer.
  if (Buffer.byteLength(full) <= tokenBudget) return full
  const { isWithinTokenLimit } = await import('gpt-tokenizer/encoding/o200k_base')
  const fits = (text) => isWithinTokenLimit(text, tokenBudget, options) !== false
  if (fits(full)) return full

  // Only return a tested prefix. Token counts can fluctuate near a merge
  // boundary, so a smaller fitting prefix is preferable to a guessed length.
  function prefix(length, makePage) {
    let lo = 1,
      hi = length,
      best
    while (lo <= hi) {
      const n = Math.floor((lo + hi) / 2)
      const text = JSON.stringify(makePage(n))
      if (fits(text)) {
        best = text
        lo = n + 1
      } else hi = n - 1
    }
    return best
  }

  if ('text' in page) {
    const chars = [...page.text]
    const result = prefix(chars.length - 1, (n) => ({
      ...page,
      text: chars.slice(0, n).join(''),
      nextOffset: offset + n,
    }))
    if (result) return result
  } else {
    const key = page.hits ? 'hits' : 'nodes'
    const items = page[key]
    const result = prefix(items.length - 1, (n) => ({
      ...page,
      [key]: items.slice(0, n),
      nextOffset: offset + n,
    }))
    if (result) return result
    // A single long title or code-heavy snippet may exceed a small budget.
    // Preserve the identifiers and a usable read offset even in that case.
    if (items.length) {
      const { title, snippet, ...identity } = items[0]
      const one = (item) => ({
        ...page,
        [key]: [item],
        nextOffset: items.length > 1 ? offset + 1 : page.nextOffset,
      })
      if (snippet !== undefined) {
        const hit = JSON.stringify(one({ ...identity, snippet }))
        if (fits(hit)) return hit
        identity.truncated = true
        const chars = [...snippet]
        // Preserve the first keyword when possible. The snippet can start
        // at the beginning of the message or in the middle of a long reply.
        const lower = snippet.toLowerCase()
        const positions = query
          .trim()
          .toLowerCase()
          .split(/\s+/u)
          .map((term) => lower.indexOf(term))
          .filter((i) => i >= 0)
        const anchor = positions.length ? [...snippet.slice(0, Math.min(...positions))].length : 0
        const short = prefix(chars.length - 1, (n) => {
          const start = Math.max(0, Math.min(chars.length - n, anchor - Math.floor(n / 3)))
          return one({
            ...identity,
            offset: identity.offset + start,
            snippet: chars.slice(start, start + n).join(''),
          })
        })
        if (short) return short
      } else {
        const chars = [...title]
        const short = prefix(chars.length - 1, (n) =>
          one({ ...identity, title: chars.slice(0, n).join('') + '…' }),
        )
        if (short) return short
      }
      const minimal = JSON.stringify(one(identity))
      if (fits(minimal)) return minimal
    }
  }
  throw Error('Budget too small for the identifiers. Increase tokenBudget.')
}
