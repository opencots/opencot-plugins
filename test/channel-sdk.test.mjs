// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {randomBytes} from 'node:crypto'
import {inspect,manifest} from '../lib/plugin-bundle.mjs'
import {createChannel} from '../lib/channel-sdk.mjs'

const example=JSON.parse(await readFile(new URL('../examples/courier/opencot.plugin.json',import.meta.url),'utf8'))
test('standalone adapter manifest grants only scoped text DM round-trips and carries no executable material',()=>{
  const meta=inspect(example)
  assert.equal(meta.kind,'adapter')
  assert.equal(meta.author,'22c5a88d11cfbe3f247db32c977a6f99cc86300a3ee3a235d98b9ea08a370a44')
  for(const patch of [{steps:['run-script']},{steps:['opencot.channel/2']},{permissions:['owner-dm','model','reply','tools']},
    {url:'http://example.invalid'},{requires:{agent:'0.9.20',plugins:{}}},{requires:{agent:'0.9.23',plugins:{child:'1.1.1'}}}]){
    assert.throws(()=>manifest({...example.manifest,...patch}))
  }
})
test('SDK rejects non-local endpoints or unbound identity, never serializes the token',async()=>{
  const token=randomBytes(32).toString('hex')
  const endpoint=process.platform==='win32'?'\\\\.\\pipe\\opencot-channel-'+randomBytes(16).toString('hex'):
    '/tmp/ch-'+randomBytes(8).toString('hex')
  const config={id:'courier',protocol:'opencot.channel/1',owner:'one',conversation:'private',token,endpoint}
  for(const patch of [{endpoint:'https://example.invalid'},{endpoint:'/tmp/agent.sock'},{token:''},{protocol:'opencot.channel/1-draft'}]){
    assert.throws(()=>createChannel({...config,...patch}))
  }
  const api=createChannel(config)
  assert.equal(JSON.stringify(api),'{"id":"courier"}')
  await assert.rejects(api.inbound({senderId:'other',conversationId:'private',messageId:'m',text:'hi'}))
  await assert.rejects(api.inbound({senderId:'one',conversationId:'private',messageId:'m',text:'hi',session:'main'}))
  await assert.rejects(api.ack({},'unverified'))
})
