// ChatView draft bindings are remapped per desktop build by patch.mjs.
function TreeReferenceAction({ threadRef, projectId, current, close }) {
  const { environmentId, threadId } = threadRef
  const settings = di(environmentId)
  const project = ax(projectId ? fg(environmentId, projectId) : null)
  const navigate = CO()
  const busy = Z.useRef(false)
  if (!project || !current || !xe(environmentId, 'orchestration:operate')) return null
  async function openDraft() {
    if (busy.current) return
    busy.current = true
    try {
      const store = yc.getState()
      const draftId = lv()
      const prompt = treeReferencePrompt(threadId, treeText(true, false))
      store.setLogicalProjectDraftThreadId(
        gE(project, lC(settings)), fg(environmentId, projectId), draftId, {
          threadId: cy(),
          runtimeMode: tc(settings, projectId, project).settings.defaultRuntimeMode,
          interactionMode: ad,
          environmentSelection: 'manual',
          branch: current.branch ?? null,
          worktreePath: current.worktreePath ?? null,
        },
      )
      store.setPrompt(draftId, prompt)
      await navigate({ to: '/draft/$draftId', params: ae(draftId) })
      close()
    } catch {
      t4.add({ type: 'error', title: treeText('无法打开引用草稿', 'Could not open reference draft') })
    } finally {
      busy.current = false
    }
  }
  return Q.jsxs(gn, {
    size: 'sm', variant: 'outline', type: 'button', onClick: openDraft,
    'data-tree-reference': '',
    title: treeText('从当前会话新建草稿，只引用 ID，不复制历史', 'Start a draft with the current thread ID and no history'),
    children: [treeIcon(treeReferencePath), treeText('引用分叉', 'Reference fork')],
  })
}

// Restore the desktop cache when opening an existing reference thread.
// The MCP index independently resolves the first stored user message.
function useRestoreTreeLink(ref) {
  const projection = treeProjection(ref)?.projection
  const thread = projection?.thread
  const first = projection?.messages?.find(m => m.role === 'user')
  const marker = first?.text
  Z.useEffect(() => {
    if (!thread?.projectId || thread.id !== ref.threadId || thread.lineage?.parentThreadId ||
        thread.forkedFrom || first?.streaming || (first?.createdBy && first.createdBy !== 'user')) return
    treeRecordReference(ref.environmentId, thread.projectId, thread.id, marker, true)
  }, [ref.environmentId, ref.threadId, thread, first, marker])
}

function treeRecordReference(environmentId, projectId, child, text, restoring = false) {
  const parent = treeReferenceParent(text)
  if (!parent || parent === child) return
  try {
    const key = treeReferenceKey(environmentId)
    const raw = localStorage.getItem(key)
    if (restoring && treeReferenceMap(raw).has(child)) return
    localStorage.setItem(key, treeReferenceData(raw, child, parent, projectId))
    window.dispatchEvent(new Event('t3-tree-reference'))
  } catch {
    if (restoring) return
    t4.add({ type: 'warning', title: treeText('已发送，但无法在本机保存引用关系', 'Message sent, but the local reference could not be saved') })
  }
}
