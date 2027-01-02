import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Match the shape of the bundled components. @ consumes a minified name,
// # captures one. Repeated matches must agree on every captured binding.
function pick(text, pattern) {
  const id = '[a-zA-Z_$][\\w$]*'
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(escaped.replaceAll('@', id).replaceAll('#', '(' + id + ')'), 'g')
  const matches = [...text.matchAll(regex)].map(m => m.slice(1))
  if (!matches.length || matches.some(m => m.join() !== matches[0].join()))
    throw Error('Missing or ambiguous T3 binding: ' + pattern)
  return matches[0]
}

function around(text, label, before, after) {
  const i = text.indexOf(label)
  if (i < 0 || i !== text.lastIndexOf(label)) throw Error('Unexpected T3 marker: ' + label)
  return text.slice(Math.max(0, i - before), i + label.length + after)
}

function stores(assets, view) {
  const [, chunk] = view.match(/}from"\.\/AttachmentImage-([\w-]+)\.js"/) ?? []
  if (!chunk) throw Error('Missing thread stores')
  const code = readFileSync(join(assets, 'AttachmentImage-' + chunk + '.js'), 'utf8')
  const [live] = pick(code, 'threadsAtom:#.environmentThreadsAtom,')
  // The settled pages store follows the snapshot store and precedes the
  // command history store. Newer builds pass an extra tag filter.
  const section = around(code, '.commandHistoryAtom)', 400, 0)
  const match = section.match(/var ([\w$]+)=[\w$]+\(([\w$]+),([\w$]+)\.stateAtom\),([\w$]+)=[\w$]+\(\2,\3\.stateAtom(?:,\{[^{}]*\})?\),[\w$]+=[\w$]+\(\2,\1\.snapshotAtom,\3\.commandHistoryAtom\)$/)
  if (!match) throw Error('Unknown settled thread store')
  const exports = code.slice(code.lastIndexOf('export{'))
  function exported(name) {
    const [alias] = pick(exports.replace('export{', ','), ',' + name + ' as #')
    return alias
  }
  return { DPj0YGcV: chunk, km: exported(live), Mm: exported(match[4]) }
}

function draftBindings(text, projection, navigate) {
  const draft = around(text, 'No active project is available for this pull request.', 0, 1050)
  const [fg, gE] = pick(draft, 'let p=#(e.environmentId,e.id),m=#(e,n),h=r(m)')
  const [lv, cy] = pick(draft, 'let _=#(),v=#();return a(m,p,_,{threadId:v')
  const [tc, ad] = pick(draft, 'runtimeMode:#(d,e.id,e).settings.defaultRuntimeMode,interactionMode:#,...f')
  const [ae] = pick(draft, 'to:`/draft/$draftId`,params:#(_)')
  const clone = around(text, text.match(/projectCloneSendBlockReason:[\w$]+}=/)?.[0] ?? '', 22000, 680)
  const [di] = pick(clone, '===`user`&&@.add(e.id);let @=@,@=#(@),@=@(),@=@.timestampFormat')
  const [pr] = pick(clone, 'projectCloneSendBlockReason:@}=@(#),')
  const [ax] = pick(clone, 'let ' + pr + '=@,@=#(' + pr + '),')
  const [lC] = pick(clone, '=#(@),@=!@&&@?' + gE + '(@,@):void 0,')
  const [gn] = pick(text, 'Q.jsx(#,{type:`button`,variant:`outline`,size:`sm`,onClick:')
  const send = around(text, 'Could not open a fresh composer', 14500, 370)
  const [xe] = pick(send, 'if(!#(@,`orchestration:operate`)||@.fileBlockReason')
  const [yc] = pick(send, '===null?null:#.getState().getDraftSession(')
  const [t4] = pick(send, '#.add(@({type:`warning`,title:@(@(`Could not open a fresh composer')
  const [draftFlag] = pick(send, 'isLocalDraftThread:#,isGitRepo:@,branch:@}')
  const [project, seed] = pick(send, '...' + draftFlag + '?{createThread:{projectId:#.id,title:#,modelSelection:')
  const [titleFn, message, translator, modelVar, modelFn] = pick(send, 'let ' + seed + '=#(#,#),#=#(@.instanceId,')
  const title = 'let ' + seed + '=' + titleFn + '(' + message + ',' + translator + '),' + modelVar + '=' + modelFn + '('
  const [env, child] = pick(send, '({environmentId:#,input:{threadId:#,message:{messageId:@,role:`user`,attachments:@.value')
  const [prompt] = pick(send, 'trimmedPrompt:#,sendableTerminalContexts:')
  const [flag, fn, instance] = pick(send, ';else{#=!0;let e=#({prompt:' + prompt + ',environmentId:' + env + ',instanceId:#.instanceId,cwd:@.worktreePath??' + project + '.workspaceRoot')
  const success = flag + '=!0;let e=' + fn + '({prompt:' + prompt + ',environmentId:' + env + ',instanceId:' + instance + '.instanceId'
  return {
    bindings: { treeProjection: projection, di, ax, fg, CO: navigate, xe, yc, lv, gE, lC, cy, tc, ad, ae, t4, gn },
    title, message, draftFlag, success,
    record: draftFlag + '&&treeRecordReference(' + env + ',' + project + '.id,' + child + ',' + prompt + ');',
  }
}

export function discover(assets) {
  const files = readdirSync(assets).filter(f => /^ChatView-[\w-]+\.js$/.test(f))
  if (files.length !== 1) throw Error('Expected one ChatView bundle')
  const chunk = files[0].slice(9, -3)
  const text = readFileSync(join(assets, files[0]), 'utf8')
  const header = around(text, 'activeThreadEnvironmentId:n,activeThreadId:r,activeThreadTitle:i,', 150, 15000)
  const [server] = pick(header, 'activeThreadLinkOrigin:@,isServerThread:#,activeProject:')
  const [share, ref] = pick(header, '=' + server + '?Q.jsx(#,{threadRef:#}):null')
  const line = around(text, 'headingId:`thread-details-lineage-heading`', 14800, 1850)
  const start = line.lastIndexOf('=Z.memo(function(e)', line.indexOf('e.showLineage&&'))
  if (start < 0) throw Error('No compatible React lineage component')
  const part = line.slice(start)
  const [r1] = pick(part, 'i=#(e.environmentId,e.threadId)')
  const [oC] = pick(part, 'let a=i,o=#(a)?.projection??null')
  const [t_, l7] = pick(part, 'let l=#(c),u=@(a),d=@(a),f=@(a),p=#(),')
  const [sF, current] = pick(part, 'let _=#(g).snapshots.find(t=>t.environmentId===e.environmentId)?.snapshot.threads,#=o?.thread')
  const [nC] = pick(part, '?.projection,@=#(),@=@(),')
  const [nearby] = pick(part, '=[...u,..._??[]],@=@({threads:#,projection:o})')
  const [o1] = pick(part, 'e.has(#({environmentId:t.environmentId,threadId:n}))')
  const [hidden] = pick(part, '];let #=@,@=t=>m&&@.nodes.get(t.threadId)?.missing')
  const [titles] = pick(part, '||Object.hasOwn(#,t)||(!@.isSuccess')
  const [g3, aD] = pick(part, '=#(e.showLineage&&(@(@)||@&&@(@))?#.threadFamily(')
  const [count, total, active, predicate] = pick(part, 'let #=#+#.filter(#).length+@.filter(@).length,@=@?.delegatedFrom')
  const [show, related] = pick(part, '#=e.showLineage&&(#.length>0')
  const [actions, stop] = pick(part, 'showHeading:#||' + count + '>0||#||' + related + '.length')
  const [Si, S9] = pick(part, '?Q.jsx(#,{render:Q.jsx(#,{size:`icon-xs`,variant:`ghost`,part:`icon`,"data-lineage-subagents"')
  const [navigate] = pick(part, 'return null;let #=t=>{let n=@(' + r1 + '(e.environmentId,t),')
  const [a2] = pick(part, 'to:`/$environmentId/$threadId`,params:#(n)')
  const [groups, group] = pick(part, '#.map(e=>Q.jsx(#,{...e,onExpandedChange:')
  const [nativeRow] = pick(part, '},e.remote.id):#(e))}')
  const [_J, gU, Sb, SH] = pick(part, 'f=u?#:c?#:o?.thread?.lineage.sideChat===!0?#:#,')
  const [Zt] = pick(part, 'Q.jsx(#,{driver:c&&!u?w:void 0,provider:C,providerEntries:re,fallbackIcon:f')
  const [sP, fC] = pick(part, 'dir:#(b),children:b})}),h?null:Q.jsx(#,{className:`size-3 shrink-0')
  const sheet = around(text, 'transitionDurationMs:e.animationDurationMs,side:`right`', 310, 650)
  const [yP] = pick(sheet, 'className:`sr-only`,children:Q.jsx(#,{children:Q.jsx(')
  const [mz] = pick(sheet, 'Q.jsxs(#,{transitionDurationMs:e.animationDurationMs')
  const [aF] = pick(sheet, 'Q.jsx(#,{open:e.open,onOpenChange:r,children:a})')
  return {
    chunk, header: [server, share, ref],
    hooks: ['let ' + count + '=' + total + '+' + active + '.filter(' + predicate + ')', [nearby,current,hidden,titles].join()],
    section: [show,related,actions,count,stop], list: [groups,group,navigate,nativeRow],
    bindings: { ...stores(assets, text), Si,S9,t_,g3,aD,Zt,SH,_J,sP,fC,aF,mz,oC,sF,l7,nC,o1,a2,r1,gU,Sb,yP },
    referenceFork: draftBindings(text, oC, nC),
  }
}
