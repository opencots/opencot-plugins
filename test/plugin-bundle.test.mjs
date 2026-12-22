// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {signPlugin} from '../lib/sign-plugin.mjs'
import {inspect,manifest,transform} from '../lib/plugin-bundle.mjs'

const read=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8'))
const tool=await read('opencot.plugin.json')

test('offline examples are signed and match their catalog fingerprints and digests',async()=>{
  const {packages}=await read('registry.json')
  assert.equal(packages.length,4)
  const author=inspect(tool).author
  for(const [index,folder] of ['','examples/brief/','examples/summary-channel/','examples/courier/'].entries()){
    const meta=inspect(await read(folder+'opencot.plugin.json'))
    if(index<3)assert.equal(meta.author,author)
    else assert.equal(meta.kind,'adapter')
    for(const field of ['author','digest','id','kind','version','description'])assert.equal(meta[field],packages[index][field])
  }
})

test('manifest signatures cover nested fields and exact capabilities in every key order',()=>{
  const {privateKey}=generateKeyPairSync('ed25519')
  const bundle=signPlugin(tool.manifest,privateKey)
  const reordered=Object.fromEntries(Object.entries(tool.manifest).reverse())
  assert.equal(inspect({...bundle,manifest:reordered}).author,inspect(bundle).author)
  for(const patch of [{version:'2.0.0'},{repository:'another/repo'},{requires:{agent:'0.0.1',plugins:{}}},{steps:['trim']}]){
    assert.throws(()=>inspect({...bundle,manifest:{...tool.manifest,...patch}}),/签名/)
  }
  assert.throws(()=>inspect({...bundle,publicKey:tool.publicKey}),/签名/)
  assert.throws(()=>inspect({...bundle,sourceCode:'not allowed'}))
})

test('new permissions, executable fields, hidden text, unsupported opcodes and unlisted dependencies are refused',()=>{
  const invalid=[{permissions:['model']},{permissions:['text','network']},{steps:['use:unknown']},{name:'x\u202ey'},
    {kind:'script'},{steps:['shell']},{script:'exit'},{id:'constructor'},{repository:'me/private/../parent'},
    {requires:{agent:'0.9.20',plugins:{nested:'1.2.3'}}},{requires:{agent:'0.9.20',plugins:{},native:true}}]
  for(const patch of invalid)assert.throws(()=>manifest({...tool.manifest,...patch}))
})

test('pure tools only transform supplied text and enforce intermediate output limits',()=>{
  assert.equal(transform(tool.manifest.steps,' One\r\nOne\n\nTwo'),'1. One\n2. Two')
  assert.equal(transform(['split-comma','sort-lines','upper','join-comma'],'b，a,c'),'A, B, C')
  assert.equal(transform(['prefix-lines:Q '],'A\nB'),'Q A\nQ B')
  assert.equal(transform(['json-compact'],'{ "ok": true }'),'{"ok":true}')
  assert.throws(()=>transform(['json-pretty'],'{'))
  assert.throws(()=>transform(['run'],'hello'))
  assert.throws(()=>transform(['number-lines'],'x\n'.repeat(4000)))
})
