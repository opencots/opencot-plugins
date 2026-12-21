// SPDX-License-Identifier: MIT
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

export async function post(url,body,headers={},timeout=20000) {
  const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),
    headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
  if(!response.ok)throw Error('platform')
  return response.json()
}
export function socket(url,hosts,handle,interval,heartbeat) {
  const address=new URL(url)
  if(address.protocol!=='wss:'||address.username||address.password||
    !hosts.some(host=>address.hostname===host||address.hostname.endsWith('.'+host)))throw Error('endpoint')
  const ws=new WebSocket(address)
  ws.binaryType='arraybuffer'
  let chain=Promise.resolve(),last=Date.now()
  const timer=setInterval(()=>{
    if(Date.now()-last>Math.max(interval*3,90000))process.exit(1)
    if(ws.readyState===1)heartbeat(ws)
  },interval)
  ws.onmessage=({data})=>{
    last=Date.now()
    if((data.byteLength??data.length)>2097152)process.exit(1)
    chain=chain.then(()=>handle(ws,data)).catch(()=>process.exit(1))
  }
  ws.onclose=ws.onerror=()=>{clearInterval(timer);process.exit(1)}
  return new Promise(resolve=>{ws.onopen=()=>resolve(ws)})
}
export const outbound=(conversationId,text)=>({conversationId,text})
export const event=(messageId,conversationId,group,senderId,text,topic='')=>({
  messageId:String(messageId??''),conversationId:String(conversationId??''),conversationKind:group?'group':'dm',
  senderId:String(senderId??''),text,topic:topic||''
})
export function run(factory){
  if(!process.send)return
  let adapter
  const waiting=new Map()
  const emit=packet=>process.send(packet)
  async function receive(message,route={}){
    const id=randomUUID()
    if(waiting.size>=128)throw Error('busy')
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{waiting.delete(id);reject(Error('no_ack'))},30000)
      waiting.set(id,()=>{clearTimeout(timer);resolve()})
      emit({type:'inbound',id,message,route})
    })
  }
  process.on('disconnect',()=>process.exit())
  process.on('message',async frame=>{
    if(frame.type==='accepted'){
      waiting.get(frame.id)?.()
      waiting.delete(frame.id)
      return
    }
    try{
      if(frame.type==='start'&&!adapter){
        adapter=await factory(frame.config,receive,frame.cursor,async cursor=>emit({type:'cursor',cursor}))
        emit({type:'ready'})
        if(adapter.listen)adapter.listen().catch(async()=>{await sleep(500);process.exit(1)})
      }else{
        const result=await adapter[frame.type](frame.value)
        emit({id:frame.id,type:'result',result})
      }
    }catch{
      if(frame.type==='start')process.exit(1)
      emit({type:'failure',id:frame.id})
    }
  })
}
