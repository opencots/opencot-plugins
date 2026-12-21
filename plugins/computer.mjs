// SPDX-License-Identifier: MIT
// NOCA 0.0.1 computer service only. The host owns user consent and credentials.
// No address, URL, bearer, window selection or state ID comes from a model.
import {request} from 'node:https'
import {createHash} from 'node:crypto'
import {run} from './worker.mjs'

const check=v=>{if(!v)throw Error('Unexpected computer response')}
const safe=s=>typeof s==='string'&&!!s&&s.length<=512&&!/[\x00-\x1f]/.test(s)
const caption=s=>typeof s==='string'?s.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/gu,' ').slice(0,160):''
const hash=b=>createHash('sha256').update(b).digest('hex')

function transport({port,ca,token}){
  check(Number.isInteger(port)&&port>=1024&&port<=65535&&ca?.includes('BEGIN CERTIFICATE')&&safe(token))
  return (path,body,raw=false)=>new Promise((resolve,reject)=>{
    const data=body?Buffer.from(JSON.stringify(body)):null
    const req=request({host:'127.0.0.1',port,ca,path,agent:false,rejectUnauthorized:true,
      signal:AbortSignal.timeout(12500),method:data?'POST':'GET',
      headers:{Authorization:'Bearer '+token,...(data?{'Content-Type':'application/json','Content-Length':data.length}:{})}},res=>{
      const chunks=[]
      let length=0
      res.on('error',reject)
      res.on('data',chunk=>{
        if((length+=chunk.length)>6400000)res.destroy(Error('Oversized response'))
        else chunks.push(chunk)
      })
      res.on('end',()=>{
        try{
          check(res.statusCode===200||path==='/health/ready'&&res.statusCode===503)
          const bytes=Buffer.concat(chunks)
          if(raw)return resolve(bytes)
          const envelope=JSON.parse(bytes.toString())
          check(envelope.ok===true&&envelope.data)
          if(res.statusCode===503)check(envelope.data.ready===false)
          resolve(envelope.data)
        }catch(e){reject(e)}
      })
    })
    req.on('error',reject)
    req.end(data)
  })
}
export async function observe(call,root,lane){
  check(safe(root))
  const visual=lane==='visual'
  check(visual||lane==='semantic')
  const {state:s}=visual?await call('/screenshot/?root_id='+encodeURIComponent(root)):
    await call('/accessibility/snapshot',{scope:{type:'root',root_id:root},view:'actionable',retain:true,max_nodes:180,max_depth:16})
  check(s.header.root_id===root&&safe(s.header.state_id)&&s.header.lane===lane)
  const common={state:s.header.state_id,root,lane}
  if(!visual){
    const value=f=>f?.status==='present'?caption(String(f.value??'')):''
    const visible=s.outline.filter(n=>n.protected===false&&n.visible!==false&&safe(n.ref))
    const controls=visible.map(n=>({
      ref:n.ref,role:n.role,name:value(n.name),value:value(n.value)||value(n.text),focused:n.focused===true,
      actions:n.actions.filter(a=>['press','invoke','focus','set_text','select','expand','collapse'].includes(a))
    }))
    // State-local refs change between observations. Compare whole accessible
    // values before truncation so changes beyond the preview also invalidate consent.
    const snapshot=visible.map(({role,name,value,text,focused,actions,bounds})=>({role,name,value,text,focused,actions,bounds}))
    return {...common,controls,sha256:hash(JSON.stringify(snapshot))}
  }
  const i=s.image
  check(i.media_type==='image/png'&&i.decoded_bytes<=4194304)
  const bytes=i.disposition==='inline'?Buffer.from(i.base64,'base64'):
    i.disposition==='artifact'&&safe(i.artifact_id)&&!/[\\/.?#%]/.test(i.artifact_id)?
      await call('/artifacts/'+encodeURIComponent(i.artifact_id),null,true):null
  check(bytes&&bytes.length===i.decoded_bytes&&hash(bytes)===i.sha256&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a')
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20)
  check(width===s.geometry.image_width_px&&height===s.geometry.image_height_px&&width*height<=34000000)
  return {...common,width,height,sha256:i.sha256,png:bytes.toString('base64')}
}
export function outcome(data){
  const r=data?.results?.length===1&&data.results[0]
  if(!r||!['not_needed','completed'].includes(r.cleanup?.status))return 'uncertain'
  if(r.dispatched===false&&['refused','not_dispatched','not_run'].includes(r.execution?.status)&&
    r.execution.native_call_started===false)return 'refused'
  return r.dispatched===true&&r.execution?.status==='dispatched'&&r.execution.provider_accepted!==false&&
    r.execution.native_call_returned!==false?'dispatched':'uncertain'
}

export async function computer({connection,op,root,lane,pid,action,state,key}){
  const call=transport(connection)
  if(op==='health')return {ready:(await call('/health/ready')).ready===true}
  if(op==='windows'){
    const query=Number.isSafeInteger(pid)&&pid>0?'?pid='+pid:''
    const {roots}=await call('/accessibility/windows'+query)
    const screen=await call('/screenshot/screen')
    return {windows:roots.filter(r=>safe(r.root_id)&&(!pid||pid===r.pid)).map(r=>({
      id:r.root_id,app:caption(r.app_name),title:caption(r.title),pid:r.pid,focused:!!r.focused,
      lanes:['semantic','visual'].filter(l=>r.capabilities.includes(l+'_observe'))
    })),displays:screen.displays.map(d=>({id:d.display_id,primary:d.primary,bounds:d.bounds_desktop_px,scale:d.scale}))}
  }
  if(op==='observe')return observe(call,root,lane)
  if(op==='act'){
    check(safe(key)&&safe(state)&&['click','drag','scroll','type_text','hotkey','key_press',
      'invoke','press','focus','set_text','select','expand','collapse'].includes(action?.action))
    return {status:outcome(await call('/actions',{state_id:state,idempotency_key:key,deadline_ms:6000,actions:[action]}))}
  }
  throw Error('Unknown operation')
}
run(async()=>({computer}))
