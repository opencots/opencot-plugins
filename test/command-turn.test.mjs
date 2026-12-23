// SPDX-License-Identifier: MIT
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {commandLabels,commandTurn,commandMessages} from '../lib/command-turn.mjs'

test('all command families project just the two display strings, never setup capabilities',()=>{
  for(const control of Object.keys(commandLabels)){
    const input=commandTurn('昨天我们聊了什么？',{control,reply:'两个话题\n第二行',proof:'test-proof',card:{qr:'test-qr'},draft:'do not share'})
    const rows=[...commandMessages({...input,id:'one',at:42},s=>s)].reverse()
    assert.deepEqual(rows.map(x=>[x.role,x.text]),[['user','昨天我们聊了什么？'],['assistant','两个话题\n第二行']])
    assert.notEqual(rows[0].id,rows[1].id)
    assert.ok(rows.every(x=>x.at===42&&x.label===commandLabels[control]))
    assert.doesNotMatch(JSON.stringify([input,rows]),/test-proof|test-qr|do not share/)
  }
  assert.throws(()=>commandTurn(' ',{control:'plugin',reply:'ok'}))
  assert.throws(()=>commandTurn('hi',{control:'plugin',reply:{secret:true}}))
})
