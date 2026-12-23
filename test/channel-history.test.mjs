// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {channelThread,directDispatch,manualReply,replyBody,historyText} from '../lib/channel-history.mjs'
import {randomUUID} from 'node:crypto'

test('owner thread IDs isolate binding, instance, channel, kind and topic',()=>{
  const source={id:'loopback',binding:randomUUID(),label:'回环',state:'ready',route:'secret'}
  const build=(scope='a',s=source,k='dm',id='chat',topic='')=>channelThread(scope,s,k,id,topic)
  const item=build()
  assert.equal(new Set([item,build('b'),build('a',{...source,binding:randomUUID()}),build('a',{...source,id:'b'}),
    build('a',source,'group'),build('a',source,'dm','x'),build('a',source,'dm','chat','分支')].map(v=>v.key)).size,7)
  assert.doesNotMatch(JSON.stringify(item),new RegExp('secret|'+source.binding))
  const request=randomUUID(),dispatch=directDispatch(item.key,request)
  assert.equal(directDispatch(item.key,request),dispatch)
  assert.ok(manualReply(dispatch))
  assert.ok(!manualReply('approval-'+request))
  assert.throws(()=>directDispatch(item.key,'fake'))
  assert.throws(()=>replyBody('  '))
  assert.throws(()=>replyBody('a'.repeat(3501)))
  assert.equal(replyBody(' line\n'),' line\n')
  assert.doesNotMatch(historyText('/approve '+request+'\n/deny '+request+'\n电脑批准 1 '+request),new RegExp(request))
})
