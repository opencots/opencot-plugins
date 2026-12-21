// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { decode as feishu,encode,decodeFields } from '../plugins/feishu.mjs'
import { decode as dingtalk,checkWebhook } from '../plugins/dingtalk.mjs'
import { decode as wechat } from '../plugins/wechat.mjs'
import { decode as wecom } from '../plugins/wecom.mjs'
import { publicAddress,extract } from '../plugins/browser.mjs'
import { search } from '../plugins/search.mjs'
import { utility } from '../plugins/tools.mjs'

test('Feishu protobuf round trip preserves uint64 and rejects truncated data',()=>{
  const fields=[[1,9007199254740993n],[2,0n],[8,Buffer.from('中文')]]
  assert.deepEqual(decodeFields(encode(fields)),fields)
  assert.throws(()=>decodeFields(Buffer.from([66,5,1])))
})

test('Feishu identities, group topics and attachments',()=>{
  const event={sender:{sender_type:'user',sender_id:{open_id:'ou_a'}},
    message:{chat_type:'group',chat_id:'oc_a',message_id:'om_a',thread_id:'t1',message_type:'file',content:'{"file_name":"文档.pdf"}'}}
  const envelope={event,header:{event_type:'im.message.receive_v1'}}
  assert.deepEqual(feishu(envelope),{senderId:'ou_a',conversationId:'oc_a',conversationKind:'group',messageId:'om_a',topic:'t1',text:'[文件] 文档.pdf'})
  event.sender.sender_type='app'
  assert.equal(feishu(envelope),undefined)
})
test('WeCom, WeChat and DingTalk normalize private and group addresses',()=>{
  assert.equal(wecom({chattype:'single',from:{userid:'u'},text:{content:'hi'},msgid:'1'}).conversationId,'u')
  assert.equal(wecom({chattype:'group',chatid:'room',from:{userid:'u'},text:{content:'hi'},msgid:'1'}).conversationId,'room')
  const m={message_type:1,from_user_id:'abc',message_id:5,item_list:[{text_item:{text:'你好'}}],context_token:'mock'}
  assert.equal(wechat(m).text,'你好')
  assert.equal(wechat({...m,message_type:2}),undefined)
  assert.equal(dingtalk({conversationType:'2',conversationId:'g',msgId:'1',senderStaffId:'u',text:{content:'hi'}}).senderId,'u')
  assert.throws(()=>checkWebhook('https://example.org/robot/sendBySession'))
  assert.equal(checkWebhook('https://oapi.dingtalk.com/robot/sendBySession?session=x').hostname,'oapi.dingtalk.com')
})
test('catalog entries match shipped sources',async()=>{
  const {adapters}=JSON.parse(await readFile(new URL('../registry.json',import.meta.url)))
  assert.equal(adapters.length,8)
  for(const meta of adapters)for(const [file,expected] of [[meta.id,meta.sha256],['worker',meta.worker]]){
    const bytes=await readFile(new URL('../plugins/'+file+'.mjs',import.meta.url))
    assert.equal(createHash('sha256').update(bytes).digest('hex'),expected)
  }
})
test('private IPs denied, search handles unavailable provider, local utilities',async()=>{
  for(const ip of ['localhost','::1','127.0.0.1','0.0.0.0','192.168.1.5','10.0.0.1','169.254.169.254','172.22.0.1','100.64.3.2'])assert.equal(publicAddress(ip),false)
  const response=await search('test',async url=>url.includes('wikipedia')?{ok:true,json:async()=>['test',['match'],[],['https://example.org']]}:{ok:false})
  assert.match(response,/match https:/)
  assert.equal(utility('json [1]'),'[\n  1\n]')
})
test('real isolated Chromium extraction with a local fixture',{skip:!process.env.TEST_CHROMIUM},async()=>{
  const result=await extract('<title>样例</title><script>throw Error("bad")</script><h2>not this</h2><main>订单<a href="/next">下一页</a></main>','https://example.org','main')
  assert.match(result,/订单/)
  assert.match(result,/example.org\/next/)
  assert.doesNotMatch(result,/not this|throw Error/)
})
