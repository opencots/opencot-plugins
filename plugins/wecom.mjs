// SPDX-License-Identifier: MIT
import { randomUUID } from 'node:crypto'
import { event, run, socket } from './worker.mjs'

export function decode(body){
  const uid=body.from?.userid
  const group=body.chattype==='group'
  const text=body.text?.content||body.voice?.content||
    (body.file?'[文件] '+(body.file.filename||''):body.image?'[图片]':'')
  if(!uid||!text||!['group','single'].includes(body.chattype))return
  return event(body.msgid,group?body.chatid:uid,group,uid,text)
}
run(async ({botId,secret},receive)=>{
  const pending=new Map()
  function write(ws,cmd,body,id=randomUUID()){
    ws.send(JSON.stringify({cmd,headers:{req_id:id},body}))
  }
  const ws=await socket('wss://openws.work.weixin.qq.com',['openws.work.weixin.qq.com'],async (ws,data)=>{
    const frame=JSON.parse(data)
    const id=frame.headers?.req_id
    if(pending.has(id))pending.get(id)(frame)
    else if(frame.cmd==='aibot_msg_callback'){
      const message=decode(frame.body)
      if(message)await receive(message)
    }else if(frame.errcode)throw Error('wecom')
  },25000,ws=>write(ws,'ping'))
  const command=(cmd,body)=>new Promise((resolve,reject)=>{
    const id=randomUUID()
    const timeout=setTimeout(()=>{pending.delete(id);reject(Error('timeout'))},15000)
    pending.set(id,ack=>{
      clearTimeout(timeout)
      pending.delete(id)
      if(ack.errcode===0)resolve(id)
      else reject(Error('wecom'))
    })
    write(ws,cmd,body,id)
  })
  await command('aibot_subscribe',{bot_id:botId,secret})
  return {send:({message})=>command('aibot_send_msg',{chatid:message.conversationId,msgtype:'markdown',
    markdown:{content:message.text}})}
})
