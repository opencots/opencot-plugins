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
    m.message_type==='image'?'[图片]':m.message_type==='audio'?'[语音]':null
  if(!text)return
  return event(m.message_id,m.chat_id,m.chat_type==='group',sender.sender_id.open_id,text,m.thread_id||'')
}

export async function office(input,token,transport=fetch){
  const {action,doc,app,table,fields,calendar,start,end,title,text,conversationId,deliveryId}=input
  function id(v){
    if(typeof v!=='string'||!/^[a-zA-Z0-9_@.+-]{1,256}$/.test(v)||v==='.'||v==='..')throw Error('id')
    return encodeURIComponent(v)
  }
  const string=(s,n=5000)=>{
    if(typeof s!=='string'||!s.trim()||s.length>n)throw Error('content')
    return s
  }
  const call=async(path,body)=>{
    const form=body instanceof FormData
    const res=await transport(host+'/open-apis/'+path,{
      method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(18000),
      headers:{Authorization:'Bearer '+token,...(!form&&body?{'Content-Type':'application/json'}:{})},
      body:form?body:JSON.stringify(body)})
    if(!res.ok)throw Error('http')
    const result=await res.json()
    if(result.code!==0||!result.data)throw Error('office')
    return result.data
  }
  const bytes=()=>{
    const data=Buffer.from(string(input.data,11500000),'base64')
    if(!data.length||data.length>8*1024*1024)throw Error('media')
    return data
  }
  switch(action){
    case 'doc_read':return (await call('docx/v1/documents/'+id(doc)+'/raw_content')).content?.slice(0,10000)
    case 'doc_create':return (await call('docx/v1/documents',{title:string(title,200)})).document?.document_id
    case 'doc_append':return (await call('docx/v1/documents/'+id(doc)+'/blocks/'+id(doc)+'/children',{
      children:[{block_type:2,text:{elements:[{text_run:{content:string(text)}}]}}]})).children?.[0]?.block_id
    case 'base_list':return (await call('bitable/v1/apps/'+id(app)+'/tables/'+id(table)+'/records?page_size=20')).items
    case 'base_add':
      if(!fields||typeof fields!=='object'||Array.isArray(fields)||JSON.stringify(fields).length>8000)throw Error('fields')
      return (await call('bitable/v1/apps/'+id(app)+'/tables/'+id(table)+'/records',{fields})).record?.record_id
    case 'calendar_add':
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<=start)throw Error('dates')
      return (await call('calendar/v4/calendars/'+id(calendar)+'/events',{summary:string(title,200),
        start_time:{timestamp:String(start)},end_time:{timestamp:String(end)}})).event?.event_id
    case 'ocr':
      bytes()
      return (await call('optical_char_recognition/v1/image/basic_recognize',{image:input.data})).text_list
    case 'speech':
      bytes()
      return (await call('speech_to_text/v1/speech/file_recognize',{speech:{speech:input.data},
        config:{file_id:id(deliveryId).replace(/[^a-z0-9_]/gi,'').slice(0,16),format:'pcm',engine_type:'16k_auto'}})).recognition_text
    case 'send_image':case 'send_file':case 'card':{
      id(conversationId)
      const image=action==='send_image'
      const type=action==='card'?'interactive':image?'image':'file'
      let content
      if(type==='interactive'){
        const plain=content=>({tag:'plain_text',content})
        content={header:{title:plain(string(title,100))},elements:[{tag:'div',text:plain(string(text))}]}
      }else{
        const form=new FormData()
        form.set(type+'_type',image?'message':'stream')
        if(!image)form.set('file_name',string(input.name,255))
        form.set(type,new Blob([bytes()]),input.name)
        const key=type+'_key'
        content={[key]:id((await call('im/v1/'+type+'s',form))[key])}
      }
      return (await call('im/v1/messages?receive_id_type=chat_id',{msg_type:type,content:JSON.stringify(content),
        receive_id:conversationId,uuid:id(deliveryId)})).message_id
    }
    default:throw Error('unsupported')
  }
}

// Only the credential exchange is known to precede every message request.
// A rejected/timed-out POST below must never be reported as safe to replay.
export async function deliverText({message,deliveryId,route},token,send=post){
  const uri=route.replyTo?'/'+encodeURIComponent(route.replyTo)+'/reply':'?receive_id_type=chat_id'
  let credential
  try{credential=await token()}catch{return {undelivered:'authorization'}}
  const result=await send(host+'/open-apis/im/v1/messages'+uri,
    {msg_type:'text',content:JSON.stringify({text:message.text}),uuid:deliveryId,
      ...(route.replyTo?{}:{receive_id:message.conversationId})},{Authorization:'Bearer '+credential})
  if(result.code!==0||typeof result.data?.message_id!=='string'||!result.data.message_id.trim())throw Error('feishu')
  return result.data.message_id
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
        const attachment=['file','image','audio'].includes(m.message_type)?JSON.parse(m.content):null
        const resource=attachment?.image_key||attachment?.file_key
        // Only a native direct reply can refer to a delivered approval.
        const quoted=m.chat_type==='p2p'&&m.message_type==='text'&&typeof m.parent_id==='string'&&/^[A-Za-z0-9_-]{1,256}$/.test(m.parent_id)?m.parent_id:undefined
        await receive(message,{replyTo:message.messageId,...(quoted?{quoted}:{}),...(resource?{resource,type:m.message_type}:{})})
      }
    }
    ws.send(encode([...fields.filter(([n])=>n!==8),[8,JSON.stringify({code:200})]]))
  },Math.max(10000,(endpoint.data.ClientConfig?.PingInterval||90)*1000),ws=>ws.send(ping))
  return {
    async office(input){return office(input,await token())},
    async download({resource,type,replyTo}){
      if(type==='audio')type='file'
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
    send:input=>deliverText(input,token)
  }
})
