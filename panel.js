// Same T3 React runtime, shell stores, controls and sheets as ChatView.
import { km as TreeThreads, Mm as TreeSettled } from './AttachmentImage-DPj0YGcV.js'

function treeText(zh, en) {
  return document.documentElement.lang.startsWith('zh') ? zh : en
}
function treeIcon(path) {
  return Q.jsx('svg', {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    children: Q.jsx('path', { d: path }),
  })
}
function treeButton(label, path, click, extra = {}) {
  return Q.jsx(Si, {
    label,
    render: Q.jsx(S9, {
      size: 'icon-xs',
      variant: 'ghost',
      part: 'icon',
      'aria-label': label,
      onClick: click,
      style: { WebkitAppRegion: 'no-drag' },
      ...extra,
    }),
    children: treeIcon(path),
  })
}
const treeDownloadPath = 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4'
const treeGraphPath = 'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3M15 6h-3v12h3'

const treeReferencePath = 'M10 13a5 5 0 0 0 7 .5l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.5l-4 4a5 5 0 0 0 7 7l2-2'

function treeReferenceKey(environmentId) {
  return 't3-thread-tree:references:v1:' + environmentId
}
function treeSubscribeReferences(update) {
  window.addEventListener('storage', update)
  window.addEventListener('t3-tree-reference', update)
  return () => {
    window.removeEventListener('storage', update)
    window.removeEventListener('t3-tree-reference', update)
  }
}
function useTreeReferences(environmentId) {
  const raw = Z.useSyncExternalStore(treeSubscribeReferences, () => {
    try {
      return localStorage.getItem(treeReferenceKey(environmentId))
    } catch {
      return null
    }
  })
  return Z.useMemo(() => treeReferenceMap(raw), [raw])
}

function useCompactForks(ref, enabled, nearby, current, hidden, titles) {
  const live = t_(TreeThreads.environmentThreadsAtom(ref.environmentId))
  const family = g3(
    enabled
      ? aD.threadFamily({ environmentId: ref.environmentId, input: { threadId: ref.threadId } })
      : null,
  )
  const references = useTreeReferences(ref.environmentId)
  if (!enabled) return []
  const missing = Object.entries(titles).map(([id, title]) => ({ id, title }))
  const tree = threadForest(
    [live, nearby, family.data?.threads, [current], missing],
    ref.threadId,
    null,
    hidden,
    true,
    references,
  )
  return tree.active?.rows || []
}

function CompactTreeTools({ threadRef, rows, enabled, toggle }) {
  return Q.jsxs(Q.Fragment, {
    children: [
      enabled &&
        treeButton(treeText('导出关系树 PNG', 'Export tree as PNG'), treeDownloadPath, (event) =>
          downloadThreadTree([rows[0]], event.currentTarget),
        ),
      treeButton(
        enabled
          ? treeText('显示关系列表', 'Show relationship list')
          : treeText('显示分叉树', 'Show fork tree'),
        enabled ? 'M4 6h.1M4 12h.1M4 18h.1M9 6h11M9 12h11M9 18h11' : 'M5 3v15q0 2 2 2h12M5 8h14',
        toggle,
        { 'aria-pressed': enabled },
      ),
      Q.jsx(ThreadMapLauncher, { threadRef }),
    ],
  })
}

function CompactTreeRows({ rows, navigate, related, nativeRow }) {
  const list = Z.useRef(null)
  const active = rows.find((r) => r.current)?.id
  Z.useLayoutEffect(() => {
    const box = list.current,
      row = box?.querySelector('[aria-current="page"]')
    if (!row) return
    const r = row.getBoundingClientRect(),
      b = box.getBoundingClientRect()
    if (r.top < b.top || r.bottom > b.bottom)
      box.scrollTop += r.top - b.top - box.clientHeight / 2 + r.height / 2
  }, [active, rows.length])
  const direct = new Map(related.filter((t) => t.edge.kind === 'fork').map((t) => [t.threadId, t]))
  function line(depth, key, extra = {}) {
    return Q.jsx(
      'span',
      {
        'aria-hidden': true,
        style: {
          position: 'absolute',
          insetInlineStart: depth * 16 + 1,
          top: 0,
          bottom: 0,
          borderInlineStart: '1px solid var(--border)',
          pointerEvents: 'none',
          ...extra,
        },
      },
      key,
    )
  }
  return Q.jsx('ul', {
    ref: list,
    'data-fork-tree': '',
    'aria-label': treeText('分叉树', 'Fork tree'),
    className: 'm-0 list-none p-0',
    style: { maxHeight: 'min(26rem,50dvh)', overflow: 'auto' },
    children: rows.map(({ id, depth, title, status, current, guides, last, kind }) => {
      const native = direct.has(id) && nativeRow(direct.get(id))
      const parts = guides.map((level) => line(level, level))
      if (depth)
        parts.push(
          line(depth, 'link', {
            height: '50%',
            width: 9,
            borderBottom: '1px solid var(--border)',
            borderEndStartRadius: last ? 5 : 0,
          }),
        )
      if (depth && !last) parts.push(line(depth, 'tail', { top: '50%' }))
      const body = native
        ? native.props.children
        : Q.jsx(S9, {
            size: 'sm',
            variant: 'ghost',
            part: 'row',
            title,
            'aria-current': current ? 'page' : undefined,
            onClick: () => {
              if (!current) navigate(id)
            },
            children: Q.jsxs(Q.Fragment, {
              children: [
                kind === 'reference'
                  ? Q.jsx('span', { title: treeText('引用分叉', 'Reference fork'), children: treeIcon(treeReferencePath) })
                  : Q.jsx(Zt, { fallbackIcon: depth ? SH : _J, status }),
                Q.jsx('span', {
                  className:
                    'min-w-0 flex-1 truncate text-left text-sm font-medium leading-4 text-foreground/85',
                  dir: sP(title),
                  children: title,
                }),
                current
                  ? Q.jsx('span', {
                      className: 'shrink-0 text-2xs text-muted-foreground',
                      children: treeText('当前', 'Current'),
                    })
                  : Q.jsx(fC, {
                      className:
                        'size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100',
                    }),
              ],
            }),
          })
      return Q.jsxs(
        'li',
        {
          className: 'group relative flex h-8 items-center rounded-lg',
          style: {
            paddingInlineStart: depth * 16,
            minWidth: depth * 16 + 130,
            background: current ? 'var(--accent)' : undefined,
          },
          children: [parts, body],
        },
        id,
      )
    }),
  })
}

function ThreadMapLauncher({ threadRef }) {
  useRestoreTreeLink(threadRef)
  const [open, setOpen] = Z.useState(false)
  return Q.jsxs(Q.Fragment, {
    children: [
      treeButton(
        treeText('查看完整会话树', 'View full thread tree'),
        treeGraphPath,
        () => setOpen(true),
        { 'data-thread-tree-open': '', 'aria-expanded': open },
      ),
      Q.jsx(aF, {
        open,
        onOpenChange: setOpen,
        children: Q.jsx(mz, {
          side: 'right',
          // The native close button is positioned against this sheet. Shift the
          // whole sheet below T3's controls, including in frameless Linux windows.
          style: {
            width: 'min(92vw,1200px)',
            maxWidth: '100vw',
            marginTop: 'var(--workspace-topbar-height, 52px)',
            height: 'calc(100% - var(--workspace-topbar-height, 52px))',
            maxHeight: 'calc(100% - var(--workspace-topbar-height, 52px))',
            overflow: 'hidden',
          },
          children: open
            ? Q.jsx(ThreadMapSource, { threadRef, close: () => setOpen(false) }, threadRef.threadId)
            : null,
        }),
      }),
    ],
  })
}

function ThreadMapSource({ threadRef, close }) {
  const { environmentId, threadId } = threadRef
  const live = t_(TreeThreads.environmentThreadsAtom(environmentId))
  const current = oC(threadRef)?.projection?.thread
  const family = g3(aD.threadFamily({ environmentId, input: { threadId } }))
  const archived = sF(Z.useMemo(() => [environmentId], [environmentId]))
  const archives = archived.snapshots.find((s) => s.environmentId === environmentId)?.snapshot.threads
  const projectId =
    current?.projectId ||
    live.find((t) => t.id === threadId)?.projectId ||
    family.data?.threads.find((t) => t.id === threadId)?.projectId ||
    archives?.find((t) => t.id === threadId)?.projectId
  const hidden = l7()
  const navigate = nC()
  const [pages, setPages] = Z.useState(1)
  const scope = { environmentId, projectIds: projectId ? [projectId] : null }
  const older = t_(TreeSettled.pagesAtom(scope, projectId ? pages : 0))
  Z.useEffect(() => {
    if (projectId && older.status === 'ready' && older.frontier && older.reads.length === pages)
      setPages((p) => p + 1)
  }, [projectId, older, pages])
  const references = useTreeReferences(environmentId)
  const forest = Z.useMemo(
    () =>
      threadForest(
        [live, family.data?.threads, archives, ...older.reads.map((p) => p.threads), [current]],
        threadId,
        projectId,
        (id) => hidden.has(o1({ environmentId, threadId: id })),
        false, references,
      ),
    [live, family.data, archives, older.reads, current, threadId, environmentId, projectId, hidden, references],
  )
  const go = (id) => {
    close()
    if (id !== threadId) navigate({ to: '/$environmentId/$threadId', params: a2(r1(environmentId, id)) })
  }
  const warning =
    older.status === 'failed' || (family.error && !current?.archivedAt) || archived.failures?.length > 0
  const loading =
    family.isPending || older.status === 'pending' || !!older.frontier || archived.isPending
  const referenceAction = Q.jsx(TreeReferenceAction, {
    threadRef, projectId, current: current ?? live.find((t) => t.id === threadId), close,
  })
  return Q.jsx(ThreadMapView, { forest, go, warning: !!warning, loading, referenceAction })
}

function threadCaption(row) {
  const types = {
    root: treeText('主会话', 'Root'),
    reference: treeText('引用分叉', 'Reference fork'),
    fork: treeText('分叉', 'Fork'),
    side: treeText('侧边聊天', 'Side chat'),
    agent: treeText('子代理', 'Subagent'),
  }
  const state = row.archive
    ? treeText('已归档', 'Archived')
    : row.status === 'running'
      ? treeText('运行中', 'Running')
      : row.settled
        ? treeText('已完成', 'Settled')
        : ''
  return [types[row.kind], state, row.created.slice(0, 10)].filter(Boolean).join(' · ')
}

function ThreadMapView({ forest, go, loading, warning, referenceAction }) {
  const [scope, setScope] = Z.useState('auto')
  const [query, setQuery] = Z.useState('')
  const [index, setIndex] = Z.useState(0)
  const [zoom, setZoom] = Z.useState(1)
  const box = Z.useRef(null),
    drag = Z.useRef(null)
  const one =
    !!forest.active && (scope === 'family' || (scope === 'auto' && forest.active.rows.length > 1))
  const roots = Z.useMemo(() => (one ? [forest.active] : forest.roots), [forest, one])
  const rows = Z.useMemo(() => roots.flatMap((r) => r.rows), [roots])
  const layout = Z.useMemo(() => threadLayout(roots), [roots])
  const term = query.trim().toLowerCase()
  const matches = term ? rows.filter((r) => r.title.toLowerCase().includes(term)) : []
  const selected = matches.length ? matches[index % matches.length].id : undefined
  const current = rows.find((r) => r.current)?.id
  const focus = (id) => {
    const el = box.current,
      p = layout.positions.get(id)
    if (!el || !p) return
    el.scrollLeft = (p.x + layout.width / 2) * zoom - el.clientWidth / 2
    el.scrollTop = (p.y + layout.height / 2) * zoom - el.clientHeight / 2
  }
  const target = selected || current
  const targetY = layout.positions.get(target)?.y
  Z.useLayoutEffect(() => {
    focus(target)
  }, [target, zoom, one, targetY])
  const step = (delta) => {
    if (matches.length) setIndex((i) => (i + delta + matches.length) % matches.length)
  }
  const adjust = (next) => setZoom(Math.min(2, Math.max(0.05, next)))
  const fit = () =>
    adjust(Math.min(1, box.current.clientWidth / layout.w, box.current.clientHeight / layout.h))
  const item = (label, active, action) =>
    Q.jsx('button', {
      type: 'button',
      onClick: action,
      'aria-pressed': active,
      className: 'rounded-lg px-3 py-1 text-sm font-medium hover:bg-accent',
      style: {
        cursor: 'pointer',
        background: active ? 'var(--accent)' : undefined,
        color: active ? 'var(--foreground)' : 'var(--muted-foreground)',
      },
      children: label,
    })
  const nodes = rows.map((row) => {
    const pos = layout.positions.get(row.id)
    const hit = term && row.title.toLowerCase().includes(term)
    return Q.jsxs(
      'button',
      {
        type: 'button',
        title: row.title,
        'data-tree-node': row.id,
        'aria-current': row.current ? 'page' : undefined,
        onClick: () => go(row.id),
        className:
          'group absolute flex flex-col justify-center rounded-xl border px-3 text-left text-sm shadow-sm hover:border-foreground/50',
        style: {
          cursor: 'pointer',
          left: pos.x,
          top: pos.y,
          width: layout.width,
          height: layout.height,
          background: row.current ? 'var(--accent)' : 'var(--background)',
          borderColor: row.current ? 'var(--ring)' : undefined,
          outline: row.id === selected ? '2px solid var(--ring)' : undefined,
          opacity: term && !hit ? 0.52 : 1,
        },
        children: [
          Q.jsxs('span', {
            className: 'flex w-full min-w-0 items-center gap-2',
            children: [
              Q.jsx(Zt, {
                fallbackIcon: row.kind === 'agent' ? gU : row.kind === 'side' ? Sb : row.depth ? SH : _J,
                status: row.status,
              }),
              Q.jsx('span', {
                className: 'min-w-0 flex-1 truncate font-medium',
                dir: sP(row.title),
                children: row.title,
              }),
              row.current &&
                Q.jsx('span', {
                  className: 'text-2xs text-muted-foreground',
                  children: treeText('当前', 'Current'),
                }),
            ],
          }),
          Q.jsx('span', {
            className: 'mt-1 block max-w-full truncate text-xs text-muted-foreground',
            children: threadCaption(row),
          }),
        ],
      },
      row.id,
    )
  })
  const edgePath = (reference) => layout.edges
    .filter((edge) => edge.reference === reference)
    .map(
      ({ x, y, endX, endY }) =>
        'M' +
        x +
        ' ' +
        y +
        ' C' +
        (x + 26) +
        ' ' +
        y +
        ' ' +
        (endX - 26) +
        ' ' +
        endY +
        ' ' +
        endX +
        ' ' +
        endY,
    )
    .join(' ')
  return Q.jsxs(Q.Fragment, {
    children: [
      Q.jsxs('div', {
        className: 'flex items-center gap-3 border-b px-4',
        style: { height: 54, paddingRight: 54, flexShrink: 0 },
        children: [
          Q.jsx(yP, {
            className: 'shrink-0 text-sm font-medium',
            children: treeText('会话树', 'Thread tree'),
          }),
          Q.jsx('span', {
            className: 'min-w-0 truncate text-xs text-muted-foreground',
            children: rows.length + treeText(' 个会话', ' threads'),
          }),
          Q.jsx('div', { className: 'flex-1' }),
          treeButton(
            treeText('导出 PNG', 'Export PNG'),
            treeDownloadPath,
            (event) => downloadThreadTree(roots, event.currentTarget),
            { disabled: !rows.length },
          ),
        ],
      }),
      Q.jsxs('div', {
        className: 'flex flex-wrap items-center gap-2 border-b px-4 py-2',
        children: [
          item(treeText('当前会话树', 'This tree'), one, () => {
            setScope('family')
            setIndex(0)
          }),
          item(treeText('整个项目', 'Entire project'), !one, () => {
            setScope('project')
            setIndex(0)
          }),
          referenceAction,
          Q.jsx('div', { className: 'flex-1' }),
          Q.jsx('input', {
            type: 'search',
            value: query,
            placeholder: treeText('搜索会话', 'Find a thread'),
            'aria-label': treeText('搜索会话', 'Find a thread'),
            className: 'rounded-lg border bg-background px-3 py-1 text-sm',
            style: { width: 176 },
            onChange: (e) => {
              setQuery(e.target.value)
              setIndex(0)
            },
            onKeyDown: (e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                step(e.shiftKey ? -1 : 1)
              }
            },
          }),
          term &&
            Q.jsxs(Q.Fragment, {
              children: [
                Q.jsx('span', {
                  className: 'text-xs tabular-nums text-muted-foreground',
                  children: matches.length ? (index % matches.length) + 1 + ' / ' + matches.length : '0',
                }),
                treeButton(treeText('上一个', 'Previous'), 'M6 15l6-6 6 6', () => step(-1)),
                treeButton(treeText('下一个', 'Next'), 'M6 9l6 6 6-6', () => step(1)),
              ],
            }),
        ],
      }),
      Q.jsx('div', {
        ref: box,
        'data-tree-viewport': '',
        className: 'min-h-0 flex-1 overflow-auto',
        style: { background: 'var(--background)', cursor: 'grab', touchAction: 'pan-x pan-y' },
        onPointerDown: (e) => {
          if (e.button !== 0 || e.pointerType === 'touch' || e.target.closest('button')) return
          const el = e.currentTarget
          el.setPointerCapture(e.pointerId)
          drag.current = [e.clientX + el.scrollLeft, e.clientY + el.scrollTop]
          el.style.cursor = 'grabbing'
        },
        onPointerMove: (e) => {
          if (!drag.current) return
          e.currentTarget.scrollLeft = drag.current[0] - e.clientX
          e.currentTarget.scrollTop = drag.current[1] - e.clientY
        },
        onLostPointerCapture: (e) => {
          drag.current = null
          e.currentTarget.style.cursor = 'grab'
        },
        children: rows.length
          ? Q.jsx('div', {
              style: {
                width: layout.w * zoom,
                height: layout.h * zoom,
                overflow: 'hidden',
                margin: 'auto',
                position: 'relative',
                top: 'max(0px, calc(50% - ' + (layout.h * zoom) / 2 + 'px))',
              },
              children: Q.jsxs('div', {
                style: {
                  width: layout.w,
                  height: layout.h,
                  position: 'relative',
                  transformOrigin: 'top left',
                  transform: 'scale(' + zoom + ')',
                },
                children: [
                  Q.jsx('svg', {
                    'aria-hidden': true,
                    width: layout.w,
                    height: layout.h,
                    style: { position: 'absolute', inset: 0, pointerEvents: 'none' },
                    children: [false, true].map((reference) => Q.jsx('path', {
                      d: edgePath(reference),
                      strokeDasharray: reference ? '5 4' : undefined,
                      stroke: 'var(--muted-foreground)',
                      strokeWidth: 1.3,
                      opacity: 0.55,
                      fill: 'none',
                    }, String(reference))),
                  }),
                  nodes,
                ],
              }),
            })
          : Q.jsx('div', {
              className: 'p-4 text-sm text-muted-foreground',
              children: loading ? treeText('加载中…', 'Loading…') : treeText('暂无会话', 'No threads'),
            }),
      }),
      Q.jsxs('div', {
        className: 'flex flex-wrap items-center gap-2 border-t px-4 py-2',
        children: [
          Q.jsx('span', {
            className: 'min-w-0 flex-1 text-xs text-muted-foreground',
            children: warning
              ? treeText('部分会话加载失败', 'Some threads could not be loaded')
              : loading
                ? treeText('正在读取会话…', 'Loading threads…')
                : treeText('拖动画布 · 点击节点打开会话', 'Drag to pan · Click a thread to open'),
          }),
          treeButton(
            treeText('定位当前会话', 'Locate current thread'),
            'M12 2v4m0 12v4M2 12h4m12 0h4M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
            () => {
              setQuery('')
              focus(current)
            },
          ),
          treeButton(treeText('缩小', 'Zoom out'), 'M5 12h14', () => adjust(zoom / 1.25)),
          Q.jsx('button', {
            type: 'button',
            className: 'text-xs tabular-nums text-muted-foreground',
            style: { width: 45, cursor: 'pointer' },
            onClick: () => adjust(1),
            children: Math.round(zoom * 100) + '%',
          }),
          treeButton(treeText('放大', 'Zoom in'), 'M5 12h14M12 5v14', () => adjust(zoom * 1.25)),
          treeButton(treeText('适应画布', 'Fit to view'), 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6', fit),
        ],
      }),
    ],
  })
}

function downloadThreadTree(roots, button) {
  const doc = button.ownerDocument,
    win = doc.defaultView
  const layout = threadLayout(roots),
    { width, height, w, h } = layout
  const canvas = doc.createElement('canvas')
  const scale = Math.min(2, 30000 / h, 30000 / w, Math.sqrt(28e6 / (w * h)))
  canvas.width = Math.ceil(scale * w)
  canvas.height = Math.ceil(scale * h)
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  const font = win.getComputedStyle(button).fontFamily
  function color(name) {
    const probe = doc.createElement('span')
    probe.style.color = 'var(--' + name + ',currentColor)'
    button.append(probe)
    const value = win.getComputedStyle(probe).color
    probe.remove()
    return value
  }
  const bg = color('background'),
    fg = color('foreground'),
    muted = color('muted-foreground'),
    accent = color('accent'),
    border = color('border'),
    ring = color('ring')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = muted
  for (const { x, y, endX, endY, reference } of layout.edges) {
    ctx.beginPath()
    ctx.setLineDash(reference ? [5, 4] : [])
    ctx.moveTo(x, y)
    ctx.bezierCurveTo(x + 26, y, endX - 26, endY, endX, endY)
    ctx.stroke()
  }
  ctx.setLineDash([])
  for (const root of roots)
    for (const row of root.rows) {
      const { x, y } = layout.positions.get(row.id)
      ctx.fillStyle = row.current ? accent : bg
      ctx.strokeStyle = row.current ? ring : border
      ctx.beginPath()
      ctx.roundRect(x, y, width, height, 12)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = fg
      ctx.font = '500 14px ' + font
      let text = ''
      for (const char of row.title) {
        if (ctx.measureText(text + char).width > width - 46) {
          text += '…'
          break
        }
        text += char
      }
      ctx.fillText(text, x + 15, y + 29)
      ctx.fillStyle = muted
      ctx.font = '12px ' + font
      ctx.fillText(threadCaption(row), x + 15, y + 49, width - 30)
    }
  canvas.toBlob((blob) => {
    if (!blob) return
    const link = doc.createElement('a')
    link.download = 't3-thread-tree.png'
    link.href = win.URL.createObjectURL(blob)
    link.click()
    win.setTimeout(() => win.URL.revokeObjectURL(link.href), 30000)
  }, 'image/png')
}
