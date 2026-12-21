// SPDX-License-Identifier: MIT
import { run } from './worker.mjs'
import { lookup } from 'node:dns/promises'
import { get,request } from 'node:https'
import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { isIP } from 'node:net'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { once } from 'node:events'

export function publicAddress(ip) {
  if(isIP(ip)!==4)return false
  const [a,b,c]=ip.split('.').map(Number)
  return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||
    a===192&&[0,168].includes(b)||a===192&&b===88&&c===99||a===100&&b>=64&&b<=127||
    a===198&&[18,19,51].includes(b)||a===203&&b===0&&c===113)
}
async function load(url,redirects=0) {
  if(url.protocol!=='https:'||url.username||url.password||url.port||redirects>3||
    !url.hostname.includes('.')||isIP(url.hostname)||url.hostname.endsWith('.local'))throw Error('URL')
  const {address}=await lookup(url.hostname,{family:4})
  if(!publicAddress(address))throw Error('address')
  const response=await new Promise((resolve,reject)=>{
    get(url,{family:4,agent:false,lookup:(_name,_opts,done)=>done(null,address,4),
      signal:AbortSignal.timeout(8000),headers:{Accept:'text/html','User-Agent':'OpenCoT-Reader/1.0'}},resolve).on('error',reject)
  })
  if(response.statusCode>=300&&response.statusCode<400&&response.headers.location){
    response.destroy()
    return load(new URL(response.headers.location,url),redirects+1)
  }
  if(response.statusCode!==200||!/^text\/html\b/i.test(response.headers['content-type']||'')){
    response.destroy()
    throw Error('html')
  }
  let size=0
  const blocks=[]
  for await(const b of response){
    if((size+=b.length)>2000000)throw Error('size')
    blocks.push(b)
  }
  return {html:Buffer.concat(blocks).toString(),url:url.href}
}

// Render a local extraction harness. Page bytes are inert data, never script.
// No browser profile, cookies, debugger port, or form actions are shared.
export async function extract(html,url,selector='body'){
  const exe=[...['ProgramFiles','ProgramFiles(x86)'].filter(k=>process.env[k])
    .flatMap(k=>[join(process.env[k],'Microsoft/Edge/Application/msedge.exe'),join(process.env[k],'Google/Chrome/Application/chrome.exe')]),
    '/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
  if(!exe)throw Error('browser')
  const root=resolve(tmpdir()),dir=await mkdtemp(join(root,'oca-reader-'))
  if(dirname(dir)!==root)throw Error('profile')
  try{
    const payload=Buffer.from(JSON.stringify({html,url,selector})).toString('base64')
    const page=join(dir,'extract.html')
    const script=`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'">
<pre id="result"></pre><script>
const input=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('${payload}'),c=>c.charCodeAt(0))))
const doc=new DOMParser().parseFromString(input.html,'text/html')
doc.querySelectorAll('script,noscript,style,iframe,object,template').forEach(x=>x.remove())
const selected=doc.querySelector(input.selector)
if(selected){
 const links=Array.from(selected.querySelectorAll('a[href]')).slice(0,12).map(a=>{
   try { const u=new URL(a.getAttribute('href'),input.url); if(u.protocol==='https:')return u.href.slice(0,256) }catch{}
 }).filter(Boolean)
 const result=[doc.title,input.url,selected.textContent.replace(/\\s+/g,' ').trim().slice(0,6000),...links].join('\\n')
 document.querySelector('#result').textContent=btoa(String.fromCharCode(...new TextEncoder().encode(result.slice(0,10000))))
}
document.currentScript.remove()
</script>`
    await writeFile(page,script,{mode:0o600})
    const proc=spawn(exe,['--headless=new','--disable-background-networking','--no-first-run','--disable-extensions',
      '--disable-sync','--disable-gpu','--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(page).href],
      {stdio:['ignore','pipe','ignore'],windowsHide:true,timeout:18000})
    let output=''
    proc.stdout.setEncoding('utf8').on('data',s=>{if(output.length<5000000)output+=s})
    const [code]=await once(proc,'close')
    const data=output.match(/<pre id="result">([a-zA-Z0-9+/=]+)<\/pre>/)?.[1]
    if(code!==0||!data)throw Error('selector')
    return Buffer.from(data,'base64').toString()
  }finally{
    if(dirname(dir)===root)await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:300})
  }
}
// Redirect Chromium through Fetch interception. Only an approved origin is
// routed by the Node transport; the browser itself has a dead outbound proxy.
async function resource(url,req,allowPost){
  if(!['GET','POST'].includes(req.method)||req.method==='POST'&&!allowPost)throw Error('method')
  const {address}=await lookup(url.hostname,{family:4})
  if(!publicAddress(address))throw Error('address')
  const body=req.postData||''
  if(Buffer.byteLength(body)>(Buffer.isBuffer(body)?5400000:524288))throw Error('size')
  const headers={Accept:req.headers.Accept||'*/*'}
  if(req.headers['Content-Type'])headers['Content-Type']=req.headers['Content-Type']
  if(req.headers.Cookie)headers.Cookie=req.headers.Cookie
  const res=await new Promise((ok,fail)=>{
    const r=request(url,{family:4,agent:false,lookup:(_name,_opts,done)=>done(null,address,4),
      method:req.method,signal:AbortSignal.timeout(9000),headers},ok)
    r.on('error',fail)
    r.end(body)
  })
  const chunks=[]
  let bytes=0
  for await(const chunk of res){
    if((bytes+=chunk.length)>3000000)throw Error('response too large')
    chunks.push(chunk)
  }
  const responseHeaders=[]
  for(const name of ['content-type','location','content-security-policy','set-cookie','content-encoding']){
    for(const value of [res.headers[name]].flat())if(value)responseHeaders.push({name,value})
  }
  return {responseCode:res.statusCode,responseHeaders,body:Buffer.concat(chunks).toString('base64')}
}

export async function flow(input,transport=resource,audio){
  const origin=new URL(input.url)
  if(origin.protocol!=='https:'||origin.port||origin.username||origin.password||isIP(origin.hostname)||!origin.hostname.includes('.')||
    !Array.isArray(input.steps)||input.steps.length>16)throw Error('flow')
  const exe=[...['ProgramFiles','ProgramFiles(x86)'].filter(k=>process.env[k])
    .flatMap(k=>[join(process.env[k],'Microsoft/Edge/Application/msedge.exe'),join(process.env[k],'Google/Chrome/Application/chrome.exe')]),
    '/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
  if(!exe)throw Error('browser')
  const root=resolve(tmpdir()),dir=await mkdtemp(join(root,'oca-flow-'))
  if(dirname(dir)!==root)throw Error('folder')
  let proc,ws
  try{
    proc=spawn(exe,['--headless=new','--disable-background-networking','--no-first-run','--disable-extensions',
      '--disable-sync','--disable-gpu','--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
      '--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>','--host-resolver-rules=MAP * ~NOTFOUND',
      '--user-data-dir='+dir,'--remote-debugging-port=0','about:blank'],{stdio:'ignore',windowsHide:true,timeout:35000})
    proc.on('error',()=>{})
    let port
    for(let i=0;i<100&&!port;i++){
      await delay(75)
      try{port=Number((await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0])}catch{}
    }
    if(!Number.isInteger(port)||port<1024||port>65535)throw Error('browser')
    const list=await (await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(2500)})).json()
    const page=list.find(v=>v.type==='page'&&v.url==='about:blank')
    if(!page||!/^[a-f0-9]+$/i.test(page.id))throw Error('target')
    ws=new WebSocket('ws://127.0.0.1:'+port+'/devtools/page/'+page.id)
    await once(ws,'open')
    let seq=0,count=0,loaded=false,failed=false
    const inflight=new Map()
    const call=(method,params={})=>new Promise((resolve,reject)=>{
      const id=++seq,timer=setTimeout(()=>{inflight.delete(id);reject(Error('timeout'))},11000)
      inflight.set(id,r=>{clearTimeout(timer);if(r.error)reject(Error('browser'));else resolve(r.result)})
      ws.send(JSON.stringify({id,method,params}))
    })
    ws.onmessage=async e=>{
      const r=JSON.parse(e.data)
      if(r.id){inflight.get(r.id)?.(r);inflight.delete(r.id);return}
      if(r.method==='Page.loadEventFired')loaded=true
      if(r.method!=='Fetch.requestPaused')return
      const {request:req,requestId,resourceType}=r.params
      try{
        const url=new URL(req.url)
        if(url.origin!==origin.origin||url.username||url.password||++count>60||resourceType==='Media')throw Error('origin')
        const data=await transport(url,req,input.allowPost===true)
        if(resourceType==='Document'&&data.responseCode>=400)failed=true
        await call('Fetch.fulfillRequest',{requestId,...data})
      }catch{
        if(resourceType==='Document')failed=true
        await call('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'}).catch(()=>{})
      }
    }
    if(audio){
      if(typeof audio!=='string'||audio.length>11500000||!/^[A-Za-z0-9+/=]+$/.test(audio))throw Error('audio')
      // A blank, disposable page does the media decoding. No navigation or origin requests.
      const expr='('+async function decode(b64){
        const source=Uint8Array.from(atob(b64),c=>c.charCodeAt(0))
        const ctx=new OfflineAudioContext(1,1,16000)
        const buffer=await ctx.decodeAudioData(source.buffer)
        if(!buffer.length||buffer.duration>60||buffer.sampleRate!==16000)throw Error('duration')
        const out=new DataView(new ArrayBuffer(buffer.length*2))
        const channel=buffer.getChannelData(0)
        for(let i=0;i<channel.length;i++)out.setInt16(i*2,Math.max(-32768,Math.min(32767,channel[i]*32768)),true)
        let bytes=''
        const data=new Uint8Array(out.buffer)
        for(let i=0;i<data.length;i+=8192)bytes+=String.fromCharCode(...data.subarray(i,i+8192))
        return btoa(bytes)
      }.toString()+')('+JSON.stringify(audio)+')'
      const r=await call('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true})
      if(r.exceptionDetails||!r.result?.value)throw Error('decode')
      return r.result.value
    }
    await call('Page.enable')
    await call('Network.setBypassServiceWorker',{bypass:true})
    await call('Fetch.enable',{patterns:[{urlPattern:'*'}]})
    await call('Page.navigate',{url:origin.href})
    for(let i=0;i<120&&!loaded&&!failed;i++)await delay(80)
    if(!loaded||failed)throw Error('load')
    const results=[]
    let image,download
    for(const step of input.steps){
      if(failed)throw Error('navigation')
      const {action,selector='body',value=''}=step
      if(action==='download'||action==='upload'){
        const url=new URL(value,origin)
        if(url.origin!==origin.origin||url.username||url.password||!value)throw Error('transfer')
        const request={method:'GET',headers:{}}
        if(action==='upload'){
          if(!input.allowPost||!input.file||!/^[a-zA-Z0-9_.-]{1,80}$/.test(step.field||'file'))throw Error('upload')
          const form=new FormData()
          form.append(step.field||'file',new Blob([Buffer.from(input.file.data,'base64')]),input.file.name)
          const body=new Response(form)
          request.method='POST'
          request.postData=Buffer.from(await body.arrayBuffer())
          request.headers['Content-Type']=body.headers.get('content-type')
        }
        const result=await transport(url,request,input.allowPost===true)
        if(result.responseCode<200||result.responseCode>=300)throw Error('transfer')
        if(action==='download')download=result.body
        results.push({action,status:result.responseCode})
        continue
      }
      if(action==='screenshot'){
        image=(await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data
        if(image.length>4000000)throw Error('screenshot')
        continue
      }
      if(!['read','click','fill','wait'].includes(action)||typeof selector!=='string'||typeof value!=='string'||value.length>2000)throw Error('step')
      const expr='('+function act({action,selector,value,origin}){
        if(location.origin!==origin)throw Error('origin')
        const el=document.querySelector(selector)
        if(!el)return null
        if(action==='read')return el.innerText.slice(0,5000)
        if(action==='click')el.click()
        if(action==='fill'){
          if(!['TEXTAREA','INPUT','SELECT'].includes(el.tagName)||['file','password','hidden'].includes(el.type))throw Error('field')
          el.focus()
          el.value=value
          for(const name of ['input','change'])el.dispatchEvent(new Event(name,{bubbles:true}))
        }
        return true
      }.toString()+')('+JSON.stringify({action,selector,value,origin:origin.origin})+')'
      let result
      for(let i=0;i<40;i++){
        const evalResult=await call('Runtime.evaluate',{expression:expr,returnByValue:true})
        if(evalResult.exceptionDetails)throw Error('step failed')
        result=evalResult.result.value
        if(result!=null)break
        await delay(100)
      }
      if(result==null)throw Error('missing selector')
      results.push(result)
      if(action==='click')await delay(300)
    }
    if(failed)throw Error('navigation')
    return {results,image,download}
  }finally{
    ws?.close()
    if(proc?.exitCode===null){proc.kill();await Promise.race([once(proc,'close').catch(()=>{}),delay(600)])}
    if(dirname(dir)===root)await rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:250})
  }
}
export const pcm=audio=>flow({url:'https://offline.invalid',steps:[]},undefined,audio)
run(async()=>({pcm,flow:input=>flow(input),tool:async value=>{
  const [input,...rest]=value.trim().split(/\s+/)
  const {html,url}=await load(new URL(input))
  return extract(html,url,rest.join(' ')||'body')
}}))
