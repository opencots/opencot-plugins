// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {conversationSources} from '../lib/conversation-sources.mjs'
test('the conversation picker only receives installed channel status, no receipts or private destinations',()=>{
  const entry={name:'飞书',kind:'channel',installed:'1',state:'ready',binding:'private',pending:4,review:1,token:'private',messages:['private']}
  const rows=conversationSources([entry,{...entry,kind:'tool'},{...entry,installed:null},{...entry,state:'blocked'}],
    {verified:true,waiting:1,bot:'private',owner:'private'})
  assert.deepEqual(rows,[{label:'Telegram',state:'ready',pending:1,review:0},
    {label:'飞书',state:'ready',pending:4,review:1},{label:'飞书',state:'blocked',pending:0,review:0}])
})
