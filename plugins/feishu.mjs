// SPDX-License-Identifier: MIT
import { event, post, run, socket } from './worker.mjs'

// Feishu's long connection uses protobuf varints and length-delimited fields.
// Keep opaque log and sequence numbers as BigInt when acknowledging frames.
function varint(value){
  let n=BigInt(value)
  if(n<0n||n>0xffffffffffffffffn)throw Error('range')
  const out=[]
  while(n>=128n){out.push(Number(n&127n)|128);n>>=7n}
  out.push(Number(n))
  return Buffer.from(out)
}
export function encode(fields){
  const chunks=[]
  for(const [id,data] of fields){
    if(typeof data==='number'||typeof data==='bigint')chunks.push(varint(id*8),varint(data))
    else{
      const b=Buffer.from(data)
      chunks.push(varint(id*8+2),varint(b.length),b)
    }
  }
  return Buffer.concat(chunks)
}
export function decodeFields(input){
  const b=Buffer.from(input),fields=[]
  let i=0
  function read(){
    let n=0n
    for(let j=0n;j<70n&&i<b.length;j+=7n){
      const byte=b[i++]
      n+=BigInt(byte&127)<<j
      if(byte<128)return n
    }
    throw Error('truncated')
  }
  while(i<b.length){
    const tag=Number(read()),id=tag>>3
    if(!id||fields.length>128)throw Error('frame')
    if((tag&7)===0)fields.push([id,read()])
    else if((tag&7)===2){
      const size=Number(read())
      if(size>b.length-i)throw Error('truncated')
      fields.push([id,b.subarray(i,i+size)])
      i+=size
    }else throw Error('wire type')
  }
  return fields
}

const host='https://open.feishu.cn'
export function decode(envelope){
  if(envelope.header?.event_type!=='im.message.receive_v1')return
  const {sender,message:m}=envelope.event
  if(sender.sender_type!=='user'||!['p2p','group'].includes(m.chat_type))return
  const content=JSON.parse(m.content)
  const text=m.message_type==='text'?content.text:m.message_type==='file'?'[文件] '+content.file_name:
    m.message_type==='image'?'[图片]':null
  if(!text)return
  return event(m.message_id,m.chat_id,m.chat_type==='group',sender.sender_id.open_id,text,m.thread_id||'')
}

run(async ({appId,appSecret},receive)=>{
  const token=async()=>{
    const result=await post(host+'/open-apis/auth/v3/tenant_access_token/internal',{app_id:appId,app_secret:appSecret})
    if(!result.tenant_access_token)throw Error('token')
    return result.tenant_access_token
  }
  const endpoint=await post(host+'/callback/ws/endpoint',{AppID:appId,AppSecret:appSecret})
  const url=new URL(endpoint.data.URL)
  const service=Number(url.searchParams.get('service_id'))
  const parts=new Map()
  const ping=encode([[1,0],[2,0],[3,service],[4,0],[5,encode([[1,'type'],[2,'ping']])]])
  await socket(url,['feishu.cn','larkoffice.com','feishu.com'],async(ws,raw)=>{
    const fields=decodeFields(raw)
    const value=n=>fields.find(([key])=>key===n)?.[1]
    if(value(4)!==1n)return
    const headers=Object.fromEntries(fields.filter(([id])=>id===5).map(([,entry])=>{
      const h=Object.fromEntries(decodeFields(entry))
      return [h[1].toString(),h[2].toString()]
    }))
    if(headers.type!=='event')return
    const sum=Number(headers.sum||1),seq=Number(headers.seq||0)
    if(!Number.isInteger(sum)||sum<1||sum>64||!Number.isInteger(seq)||seq<0||seq>=sum)throw Error('parts')
    let data=value(8)
    if(sum>1){
      const id=headers.message_id
      const slices=parts.get(id)||Array(sum).fill(null)
      if(parts.size>20||!id||slices.length!==sum)throw Error('parts')
      slices[seq]=data
      parts.set(id,slices)
      if(slices.includes(null))return
      parts.delete(id)
      data=Buffer.concat(slices)
    }
    const envelope=JSON.parse(data.toString())
    if(envelope.header?.app_id===appId){
      const message=decode(envelope)
      if(message){
        const m=envelope.event.message
        const attachment=['file','image'].includes(m.message_type)?JSON.parse(m.content):null
        const resource=attachment?.image_key||attachment?.file_key
        await receive(message,{replyTo:message.messageId,...(resource?{resource,type:m.message_type}:{})})
      }
    }
    ws.send(encode([...fields.filter(([n])=>n!==8),[8,JSON.stringify({code:200})]]))
  },Math.max(10000,(endpoint.data.ClientConfig?.PingInterval||90)*1000),ws=>ws.send(ping))
  return {
    async download({resource,type,replyTo}){
      if(!['image','file'].includes(type)||![resource,replyTo].every(v=>/^[A-Za-z0-9_-]{1,256}$/.test(v)))throw Error('file')
      const url=host+'/open-apis/im/v1/messages/'+replyTo+'/resources/'+resource+'?type='+type
      const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(25000),
        headers:{Authorization:'Bearer '+await token()}})
      if(!response.ok||/application\/json/i.test(response.headers.get('content-type')||''))throw Error('file')
      const parts=[]
      let bytes=0
      for await(const part of response.body){
        if((bytes+=part.length)>8*1024*1024)throw Error('too large')
        parts.push(part)
      }
      if(!bytes)throw Error('empty')
      return Buffer.concat(parts).toString('base64')
    },
    async send({message,deliveryId,route}){
    const uri=route.replyTo?'/'+encodeURIComponent(route.replyTo)+'/reply':'?receive_id_type=chat_id'
    const result=await post(host+'/open-apis/im/v1/messages'+uri,
      {msg_type:'text',content:JSON.stringify({text:message.text}),uuid:deliveryId,
        ...(route.replyTo?{}:{receive_id:message.conversationId})},{Authorization:'Bearer '+await token()})
    if(result.code!==0||!result.data?.message_id)throw Error('feishu')
    return result.data.message_id
  }}
})
