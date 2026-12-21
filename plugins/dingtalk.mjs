// SPDX-License-Identifier: MIT
import { event, post, run, socket } from './worker.mjs'

const topic='/v1.0/im/bot/messages/get'
export function decode(body){
  if(!['1','2'].includes(body.conversationType))return
  const text=body.text?.content||body.content?.recognition||
    (body.msgtype==='file'?'[文件] '+(body.content?.fileName||''):body.msgtype==='picture'?'[图片]':'')
  if(!text)return
  return event(body.msgId,body.conversationId,body.conversationType==='2',body.senderStaffId||body.senderId,text)
}
export function checkWebhook(value){
  const url=new URL(value)
  if(url.origin!=='https://oapi.dingtalk.com'||url.username||url.password||url.pathname!=='/robot/sendBySession')throw Error('webhook')
  return url
}
run(async ({clientId,clientSecret},receive)=>{
  const {endpoint,ticket}=await post('https://api.dingtalk.com/v1.0/gateway/connections/open',
    {clientId,clientSecret,ua:'opencot-agent/0.9.7',subscriptions:[{type:'CALLBACK',topic}]},{Accept:'application/json'})
  const url=new URL(endpoint)
  url.searchParams.set('ticket',ticket)
  await socket(url,['dingtalk.com'],async(ws,raw)=>{
    const {type,headers,data}=JSON.parse(raw)
    if(type==='CALLBACK'&&headers.topic===topic){
      const body=JSON.parse(data)
      const message=decode(body)
      if(message)await receive(message,{webhook:checkWebhook(body.sessionWebhook).href})
    }else if(type==='SYSTEM'&&headers.topic==='disconnect')throw Error('disconnect')
    else if(type!=='SYSTEM')return
    ws.send(JSON.stringify({code:200,headers:{contentType:'application/json',messageId:headers.messageId},
      message:'OK',data:type==='SYSTEM'?data:JSON.stringify({response:{}})}))
  },30000,()=>{})
  return {async send({message,deliveryId,route}){
    const result=await post(checkWebhook(route.webhook),{msgtype:'text',text:{content:message.text}})
    if(result.errcode!==0)throw Error('dingtalk')
    return deliveryId
  }}
})
