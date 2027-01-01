import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as reference from './reference.mjs'
import { threadForest, threadLayout } from './tree.mjs'

// Minified bindings are specific to each supported desktop build.
const builds = {
  '0.1.19-nightly.20270101.7111': {
    commit: 'fbe592ace0a7',
    chunk: 'BpkDF48H',
    header: ['o', 'oL', 'A'],
    hooks: ['let nn=tn+pt.filter(Zv)', 'me,v,_e,rt'],
    section: ['an', 'ft', 'bn', 'nn', 'st'],
    list: ['en', 'Av', 'cn', 'yn'],
    bindings: {
      DPj0YGcV: 'PpcakLw-', km: 'Mm', Mm: 'Im',
      Si: '_m', S9: 'bC', t_: 'n1', g3: 'c7', aD: 'g9', Zt: 'Ln',
      SH: 'cH', _J: 'eY', sP: 'xN', fC: 'pO', aF: 'cI', mz: 'cP',
      oC: 'iT', sF: 'wR', l7: 'bE', nC: 'xO', o1: 'tt', a2: 'ot',
      r1: 'ay', gU: 'wU', Sb: 'hD', yP: 'CR',
    },
    referenceFork: {
      bindings: {
        treeProjection: 'iT', di: 'ia', ax: 'b7', fg: 'pm', CO: 'xO', xe: 'so', yc: 'hv', lv: 'e4',
        gE: 'vD', lC: 'rT', cy: 'h2', tc: 'm2', ad: 'ws', ae: 'tl', t4: 'pc', gn: 'cv',
      },
      title: 'let da=_5(Cr,l),fa=me(',
      message: 'Cr',
      success: 'va=!0;let e=Sa({prompt:hr,environmentId:p,instanceId:cr.instanceId',
      record: 'B&&treeRecordReference(p,G.id,Sr,hr);',
    },
  },
  '0.1.19-nightly.20261229.6965': {
    commit: '946f06c6b57d',
    chunk: 'DOehG7zv',
    header: ['o', 'bF', 'j'],
    hooks: ['let rn=nn+dt.filter(Nv)', 'ge,y,J,nt'],
    section: ['on', 'ut', 'xn', 'rn', 'at'],
    list: ['tn', 'z0', 'ln', 'bn'],
  },
  '0.1.19-nightly.20261230.7019': {
    commit: '1f9a4589f41f',
    chunk: 'BiXqD432',
    referenceFork: {
      bindings: { treeProjection: 'tO' },
      title: 'let ca=SC(br,l),la=u1(',
      message: 'br',
      success: 'ma=!0;let e=nv({prompt:fr,environmentId:p,instanceId:or.instanceId',
      record: 'B&&treeRecordReference(p,G.id,yr,fr);',
    },
    header: ['s', 'TF', 'M'],
    hooks: ['let sn=an+ht.filter(Iv)', '_e,v,be,at'],
    section: ['ln', 'mt', 'Tn', 'sn', 'ct'],
    list: ['rn', 'H0', 'fn', 'wn'],
    bindings: {
      DPj0YGcV: 'Cvpg9gHq',
      km: 'Fh',
      Mm: 'Rh',
      Si: 'S4',
      S9: 'tD',
      t_: 'es',
      g3: 'yb',
      aD: 'Sw',
      Zt: 'Dn',
      SH: 'TH',
      sP: 'dP',
      fC: 'xx',
      aF: 'pL',
      mz: 'lF',
      oC: 'tO',
      sF: 'bI',
      l7: 'i7',
      nC: 'CO',
      o1: 'n0',
      a2: 'v2',
      r1: 'S',
      gU: 'yU',
      Sb: 'o3',
      yP: 'yI',
    },
  },
}
const root = process.argv[2]
const meta = JSON.parse(readFileSync(join(root, 'package.json')))
const build = builds[meta.version]
if (!build || meta.t3codeCommitHash !== build.commit)
  throw Error('Incompatible T3 build. No changes made.')
const file = join(root, 'apps/server/dist/client/assets/ChatView-' + build.chunk + '.js')
let source = readFileSync(file, 'utf8')
function replace(needle, replacement) {
  if (source.split(needle).length !== 2) throw Error('Unexpected T3 component: ' + needle)
  source = source.replace(needle, () => replacement)
}
const [server, share, ref] = build.header
const original = `Q.jsx(${share},{threadRef:${ref}})`
replace(
  `${server}?${original}:null`,
  `${server}?Q.jsxs(Q.Fragment,{children:[Q.jsx(ThreadMapLauncher,{threadRef:${ref}}),${original}]}):null`,
)
const [marker, inputs] = build.hooks
replace(
  marker,
  `
  const [treeEnabled,setTreeEnabled]=Z.useState(true)
  const forkRows=useCompactForks(a,e.showLineage,${inputs})
  const hasForkTree=forkRows.length>1
  const showForkTree=hasForkTree&&treeEnabled
  ${marker}`,
)
const [show, related, hasActions, count, canStop] = build.section
const condition = `${show}=e.showLineage&&(`
replace(condition + related + '.length>0', condition + 'hasForkTree||' + related + '.length>0')
const heading = `${hasActions}||${count}>0`
replace('showHeading:' + heading, 'showHeading:hasForkTree||' + heading)
const actions = `${hasActions}||${canStop}?Q.jsxs(\`div\`,{className:\`flex items-center gap-0.5\`,children:[`
replace(
  'actions:' + actions + hasActions + '?',
  'actions:hasForkTree||' +
    actions +
    'hasForkTree?Q.jsx(CompactTreeTools,{threadRef:a,rows:forkRows,enabled:treeEnabled,toggle:()=>setTreeEnabled(v=>!v)}):null,' +
    hasActions +
    '?',
)
const [groups, group, navigate, nativeRow] = build.list
const map = `${groups}.map(e=>Q.jsx(${group},{...e,`
replace(
  map + 'onExpandedChange:',
  `showForkTree?Q.jsx(CompactTreeRows,{rows:forkRows,navigate:${navigate},related:${related},nativeRow:${nativeRow}}):null,
   ${map}rows:showForkTree&&e.id==='related'?e.rows.filter(r=>r.edge.kind!=='fork'||!forkRows.some(row=>row.id===r.threadId)):e.rows,onExpandedChange:`,
)
function component(fileName, bindings) {
  const code = readFileSync(new URL(fileName, import.meta.url), 'utf8')
  if (!bindings) return code
  const aliases = new RegExp('\\b(' + Object.keys(bindings).join('|') + ')\\b', 'g')
  return code.replace(aliases, (key) => bindings[key])
}
const panel = component('panel.js', build.bindings)
source += '\n' + threadForest.toString() + '\n' + threadLayout.toString() + '\n' + panel
source += '\n' + Object.values(reference).map((fn) => fn.toString()).join('\n')
if (build.referenceFork) {
  const { title, message, success, record, bindings } = build.referenceFork
  replace(title, title.replace(message, 'B?treeReferenceTitle(' + message + '):' + message))
  replace(success, record + success)
  source += '\n' + component('reference.js', bindings)
} else {
  source += '\nfunction useRestoreTreeLink(){} function TreeReferenceAction(){return null}\n'
}
writeFileSync(file, source)
