import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { ThreadMemory } from './memory.mjs'
import { treeReferencePrompt } from './reference.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'thread-memory-test-'))
  const source = join(dir,'source.sqlite'), index = join(dir,'relations.sqlite')
  const writer = new DatabaseSync(source)
  writer.exec(`
    CREATE TABLE projection_projects(project_id TEXT, workspace_root TEXT, deleted_at TEXT);
    INSERT INTO projection_projects VALUES ('p','/p',null),('q','/q',null);
    CREATE TABLE orchestration_v2_projection_threads(
      thread_id TEXT PRIMARY KEY, project_id TEXT, title TEXT, created_at TEXT, updated_at TEXT,
      archived_at TEXT, deleted_at TEXT, payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_messages(
      message_id TEXT PRIMARY KEY,thread_id TEXT,role TEXT,created_at TEXT,updated_at TEXT,
      streaming INTEGER, payload_json TEXT);
    CREATE VIRTUAL TABLE orchestration_v2_message_search USING fts5(
      text,content='',contentless_delete=1,tokenize='trigram remove_diacritics 1');
    CREATE VIRTUAL TABLE orchestration_v2_message_cjk_search USING fts5(
      text,content='',contentless_delete=1,tokenize='unicode61');
  `)
  function thread(id, project='p', payload={}) {
    writer.prepare('INSERT INTO orchestration_v2_projection_threads VALUES(?,?,?,?,?,NULL,NULL,?)')
      .run(id,project,id,id,id,JSON.stringify(payload))
  }
  function add(id,thread,text,role='user') {
    const {lastInsertRowid} = writer.prepare('INSERT INTO orchestration_v2_projection_messages VALUES(?,?,?,?,?,0,?)')
      .run(id,thread,role,id,id,JSON.stringify({text}))
    writer.prepare('INSERT INTO orchestration_v2_message_search(rowid,text) VALUES(?,?)').run(lastInsertRowid,text)
    if(text.includes('登录'))
      writer.prepare('INSERT INTO orchestration_v2_message_cjk_search(rowid,text) VALUES(?,?)').run(lastInsertRowid,'登录')
  }
  thread('a')
  thread('b','p',{lineage:{parentThreadId:'a',relationshipToParent:'fork'}})
  thread('c')
  thread('d')
  thread('other','q')
  add('m1','a','API 登录 验证')
  add('m2','b',treeReferencePrompt('d',false)+'native')
  add('m3','c',treeReferencePrompt('b',true)+'登录')
  add('m4','c','😺'.repeat(300)+'login.ts 验证','assistant')
  add('m5','d',treeReferencePrompt('other',false)+'separate')
  add('m6','other','login.ts secret 登录')
  const mem = new ThreadMemory(source,index)
  t.after(()=>{ mem.close(); writer.close(); rmSync(dir,{recursive:true,force:true}) })
  return {dir,writer,mem,source,index,add}
}

test('reference + native lineage, explicit anchor and persistence across restarts', t=>{
  const {mem,index,source}=fixture(t)
  assert.equal(mem.project('b'), 'p')
  assert.equal(mem.project(null,'/p'), 'p')
  assert.throws(()=>mem.project('missing','/p'))
  const ancestors=mem.query('p',{threadId:'c',scope:'ancestors'})
  assert.deepEqual(ancestors.nodes.map(n=>n.threadId),['b','a'])
  assert.equal(ancestors.nodes[0].kind,'fork')
  assert.equal(mem.query('p',{threadId:'b',scope:'children'}).nodes[0].kind,'reference')
  assert.equal(mem.query('p',{threadId:'a',scope:'subtree',limit:2}).nextOffset,2)
  assert.equal(mem.query('p',{threadId:'d'}).total,1)
  const next = new ThreadMemory(source,index)
  try {
    assert.equal(next.index.prepare("SELECT parent FROM nodes WHERE id='c'").get().parent,'b')
    assert.equal(next.query('p',{threadId:'c'}).total,3)
    assert.throws(()=>next.source.exec('DELETE FROM projection_projects'))
  } finally {next.close()}
})

test('FTS5 searches mixed scripts and code, with paging and exact Unicode offsets', t=>{
  const {mem}=fixture(t)
  const search=query=>mem.find('p',{query}).hits
  assert.equal(search('登录').length,2)
  assert.equal(search('API 登录').length,1)
  assert.equal(search('API 验证').length,1)
  assert.equal(search('AP').length,1)
  assert.equal(search('登录 OR "').length,0)
  assert.equal(mem.find('p',{query:'登录',limit:1}).nextOffset,1)
  assert.equal(mem.find('p',{query:'登录',scope:'thread',threadId:'c'}).hits.length,1)
  assert.equal(mem.find('p',{query:'登录',scope:'ancestors',threadId:'c'}).hits[0].messageId,'m1')
  assert.equal(mem.find('p',{query:'登录',role:'assistant'}).hits.length,0)
  const hit=search('login.ts')[0]
  assert.equal(hit.messageId,'m4')
  assert.equal(hit.offset,225)
  assert.ok(hit.snippet.includes('login.ts'))
  assert.equal(mem.read('p',{messageId:'m4',offset:300,maxChars:5}).text,'login')
  assert.equal(mem.read('p',{messageId:'m4',offset:300,maxChars:5}).nextOffset,305)
  assert.throws(()=>mem.find('p',{query:'  '}))
  assert.throws(()=>mem.find('p',{query:'x\0y'}))
})

test('foreign IDs, archived and deleted messages stay inaccessible as state changes', t=>{
  const {mem,writer,add}=fixture(t)
  assert.throws(()=>mem.read('p',{messageId:'m6'}))
  assert.throws(()=>mem.query('p',{threadId:'other'}))
  assert.throws(()=>mem.find('p',{threadId:'other',query:'secret'}))
  assert.equal(mem.find('p',{query:'secret'}).hits.length,0)
  add('m7','a','incremental')
  assert.equal(mem.find('p',{query:'incremental'}).hits.length,1)
  writer.exec("UPDATE orchestration_v2_projection_threads SET archived_at='today' WHERE thread_id='a'")
  assert.equal(mem.find('p',{query:'incremental'}).hits.length,0)
  assert.throws(()=>mem.read('p',{messageId:'m7'}))
  writer.exec("UPDATE orchestration_v2_projection_threads SET deleted_at='today' WHERE thread_id='b'")
  assert.equal(mem.query('p',{threadId:'c'}).total,1)
  assert.equal(mem.index.prepare("SELECT count(*) n FROM nodes WHERE id='b'").get().n,0)
  writer.exec("UPDATE orchestration_v2_projection_messages SET payload_json='{}',updated_at='later' WHERE message_id='m3'")
  mem.query('p',{})
  assert.equal(mem.index.prepare("SELECT reference FROM nodes WHERE id='c'").get().reference,null)
})

test('real MCP stdio handshake, discovery, tree traversal, search, read, and validation',async t=>{
  const {dir,source}=fixture(t)
  const client=new Client({name:'test',version:'1'})
  await client.connect(new StdioClientTransport({
    command:process.execPath,args:[fileURLToPath(new URL('./memory-server.mjs',import.meta.url))],
    env:{THREAD_TREE_SOURCE:source,THREAD_TREE_DATA:dir,T3CODE_THREAD_ID:'c'},
  }))
  try {
    const tools=(await client.listTools()).tools
    assert.deepEqual(tools.map(x=>x.name),['thread_tree','search_messages','read_message'])
    assert.ok(tools.every(tool=>tool.inputSchema.properties.tokenBudget.minimum===256))
    const call=(name,args)=>client.callTool({name,arguments:args})
    const read=async(name,args)=>JSON.parse((await call(name,args)).content[0].text)
    assert.equal((await read('thread_tree',{threadId:'b'})).total,3)
    const hits=(await read('search_messages',{query:'登录',threadId:'a',scope:'thread'})).hits
    assert.equal((await read('read_message',{messageId:hits[0].messageId})).text,'API 登录 验证')
    assert.ok((await call('read_message',{messageId:'m6'})).isError)
    assert.ok((await call('read_message',{messageId:'m4',tokenBudget:10})).isError)
    const part=await read('read_message',{messageId:'m4',tokenBudget:256})
    assert.ok(part.nextOffset>0 && part.nextOffset<300)
    assert.equal([...part.text].length,part.nextOffset)
    assert.ok((await call('search_messages',{query:'登录',limit:999})).isError)
  } finally {await client.close()}
})

test('short-term search retains scope, role and ordering across pages', t=>{
  const {mem,add}=fixture(t)
  for(const m of ['n1','n2','n3','n4']) add(m,'a','AI')
  add('n5','a','AI','assistant')
  add('n6','other','AI')
  add('n7','c','AI')
  const args={query:'AI',threadId:'a',scope:'thread',role:'user',limit:2}
  const first=mem.find('p',args)
  assert.deepEqual(first.hits.map(h=>h.messageId),['n4','n3'])
  const second=mem.find('p',{...args,offset:first.nextOffset})
  assert.deepEqual(second.hits.map(h=>h.messageId),['n2','n1'])
  assert.equal(second.nextOffset,null)
})

test('long messages keep original code point offsets even when case folding expands text',t=>{
  const {mem,add}=fixture(t)
  const before='İ😸'.repeat(10000)
  const term='file[1].(js)'
  add('z','a',before+term+'🌏'.repeat(1000))
  const hit=mem.find('p',{query:term}).hits[0]
  assert.equal(hit.offset,20000-75)
  assert.ok(hit.snippet.includes(term))
  assert.equal(mem.read('p',{messageId:hit.messageId,offset:hit.offset,maxChars:240}).text,hit.snippet)
})

test('warm tree queries do not require a write lock on the relationship index',t=>{
  const {mem,index}=fixture(t)
  const warm=mem.query('p',{})
  const other=new DatabaseSync(index)
  try {
    other.exec('BEGIN IMMEDIATE')
    assert.deepEqual(mem.query('p',{}),warm)
  } finally {other.close()}
})
