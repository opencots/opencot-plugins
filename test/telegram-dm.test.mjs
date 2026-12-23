// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import test from 'node:test'
import {bot,decode} from '../plugins/adapter-telegram.mjs'

const msg={update_id:33,message:{message_id:4,date:1234,chat:{id:5,type:'private'},from:{id:5,is_bot:false},text:'Hello'}}
const config={botToken:'42:'+'X'.repeat(24),since:1000}
test('Telegram text DM ignores old, group, mismatched and bot messages',()=>{
  assert.equal(decode(msg,1000).senderId,'5')
  assert.equal(decode(msg,1235),undefined)
  for(const patch of [{chat:{id:5,type:'group'}},{chat:{id:7,type:'private'}},{from:{id:5,is_bot:true}},{text:''}])
    assert.equal(decode({...msg,message:{...msg.message,...patch}},1000),undefined)
})
test('Telegram validates identity and webhook, waits for receipt before advancing',async()=>{
  const log=[]
  const get=(id=42,url='')=>async(path,body)=>{
    const op=path.split('/').at(-1)
    log.push(op)
    if(op==='getUpdates'&&body.offset===34)throw Error('end')
    return {ok:true,result:{getMe:{id,is_bot:true},getWebhookInfo:{url},getUpdates:[msg],sendMessage:{message_id:876}}[op]}
  }
  await assert.rejects(bot(config,null,null,null,get(45)),/wrong bot/)
  await assert.rejects(bot(config,null,null,null,get(42,'busy')),/webhook/)
  const worker=await bot(config,async m=>log.push(m.text),'',async offset=>log.push(offset),get())
  await assert.rejects(worker.listen(),/end/)
  assert.deepEqual(log.slice(-4),['getUpdates','Hello','34','getUpdates'])
  assert.equal(await worker.send({message:{conversationId:'5',text:'ok'}}),'876')
  await assert.rejects(worker.send({message:{conversationId:'-5',text:'no'}}))
})
