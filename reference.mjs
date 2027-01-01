// The draft carries the ID as plain text. No native context attachment or fork.
export function treeReferencePrompt(id, chinese) {
  if (!/^[\w.:-]+$/.test(id)) throw Error('Unsupported source ID')
  return chinese
    ? `[引用分叉 ${id}]\n仅在需要历史时，用来源 ID 调用 thread_tree 查关系、search_messages 搜关键词，按需用 read_message 读命中原文。不可用时用 t3_thread_read，先读 3 条，每条最多 800 字符。\n\n`
    : `[Reference fork ${id}]\nOnly if history is needed, use the source ID with thread_tree for links or search_messages for keywords, then read_message for specific hits. Fallback: t3_thread_read, 3 messages, 800 characters each.\n\n`
}

export function treeReferenceParent(text) {
  return /^\[(?:引用分叉|Reference fork) ([\w.:-]+)\]$/m.exec(text)?.[1]
}

export function treeReferenceMap(raw) {
  try {
    return new Map(JSON.parse(raw || '[]').filter(
      (pair) => Array.isArray(pair) && pair.length === 3 && pair.every((v) => typeof v === 'string'),
    ).map(([child, parent, project]) => [child, { parent, project }]))
  } catch {
    return new Map()
  }
}

export function treeReferenceData(raw, child, parent, project) {
  const links = treeReferenceMap(raw)
  links.set(child, { parent, project })
  return JSON.stringify(Array.from(links, ([id, link]) => [id, link.parent, link.project]))
}

// Leave the user's actual task as the title seed while sending the full draft.
export function treeReferenceTitle(message) {
  const id = treeReferenceParent(message.messageText)
  if (!id) return message
  for (const chinese of [true, false]) {
    const prefix = treeReferencePrompt(id, chinese).trim()
    const task = message.messageText.replace(prefix, '').trim()
    if (task && task !== message.messageText.trim()) return { ...message, messageText: task }
  }
  return message
}
