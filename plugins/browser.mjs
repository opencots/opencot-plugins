// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto'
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
async function resource(url,req,allowPost,signal){
  signal.throwIfAborted()
  if(!['GET','POST'].includes(req.method)||req.method==='POST'&&!allowPost)throw Error('method')
  const {address}=await lookup(url.hostname,{family:4})
  signal.throwIfAborted()
  if(!publicAddress(address))throw Error('address')
  const body=req.postData||''
  if(Buffer.byteLength(body)>(Buffer.isBuffer(body)?5400000:524288))throw Error('size')
  const headers={Accept:req.headers.Accept||'*/*'}
  if(req.headers['Content-Type'])headers['Content-Type']=req.headers['Content-Type']
  if(req.headers.Cookie)headers.Cookie=req.headers.Cookie
  // A local owner can opt into one GET to a reviewed login endpoint. Never
  // accept headers from the page, reuse this grant, or send it on redirects.
  if(req.sessionGrant)headers.Authorization='Bearer '+req.sessionGrant
  const res=await new Promise((ok,fail)=>{
    const r=request(url,{family:4,agent:false,lookup:(_name,_opts,done)=>done(null,address,4),
      method:req.method,signal:AbortSignal.any([signal,AbortSignal.timeout(9000)]),headers},ok)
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

// Runs only in a fresh isolated world. Never retain page handles or execute
// expressions supplied by the caller. Resolve the locator again on every step.
function locate({action,selector,role,name,value},origin){
  if(location.origin!==origin)throw Error('origin')
  const controls={button:'button,input[type=submit],input[type=button]',link:'a[href]',
    textbox:'textarea,input:not([type]),input[type=text],input[type=search],input[type=email],input[type=url],input[type=tel]',
    combobox:'select',checkbox:'input[type=checkbox]',heading:'h1,h2,h3,h4,h5,h6',status:'output'}
  const clean=s=>s?.replace(/\s+/g,' ').trim()
  const label=el=>clean(el.getAttribute('aria-label')||
    el.getAttribute('aria-labelledby')?.split(/\s+/).map(id=>document.getElementById(id)?.textContent).join(' ')||
    Array.from(el.labels||[],x=>x.innerText).join(' ')||
    (el.tagName==='INPUT'&&role==='button'?el.value:el.innerText)||el.getAttribute('placeholder'))
  const query=role?controls[role]+',[role="'+role+'"]':selector||'body'
  const matches=[...document.querySelectorAll(query)].filter(el=>{
    if(role&&(el.getAttribute('role')&&el.getAttribute('role')!==role||label(el)!==clean(name)))return false
    return !el.closest('[hidden],[inert],[aria-hidden=true]')&&el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
  })
  if(!matches.length)return null
  if(matches.length!==1)throw Error('ambiguous')
  const el=matches[0]
  if(action==='read')return (el.innerText??'').slice(0,5000)
  if(action==='receipt')return (el.innerText??'').trim().slice(0,120)
  if(action==='wait')return true
  if(el.matches(':disabled,[aria-disabled=true]'))return null
  const field=el.matches('textarea,input,select')
  if(field&&(['file','password','hidden'].includes(el.type)||
    /password|one-time-code|cc-|passwd|api[_-]?key|access[_-]?token|验证码|密码|密钥/i.test([el.autocomplete,el.id,el.name,label(el)].join(' '))))throw Error('sensitive')
  if(action==='verify')return (field?el.value:(el.innerText??'').trim())===value?true:null
  if(action==='click'){
    if(el.target&&el.target!=='_self'||el.href&&new URL(el.href,location.href).origin!==origin)throw Error('navigation')
    el.click()
  }
  if(action==='fill'){
    if(!field||el.readOnly)throw Error('field')
    el.focus()
    el.value=value
    for(const type of ['input','change'])el.dispatchEvent(new Event(type,{bubbles:true}))
  }
  return true
}

const receiptId=/^[A-Za-z0-9][A-Za-z0-9._-]{3,95}$/
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
function sensitive(text){
  return /bearer\s|sk-[\w-]{16,}|password|passwd|api[_-]?key|access[_-]?token|authorization/i.test(text)
}
function same(value,base){
  if(typeof value!=='string'||!value.trim()||value.length>2000)throw Error('URL')
  const url=new URL(value,base)
  if(url.protocol!=='https:'||url.origin!==base.origin||url.username||url.password||
    sensitive(url.searchParams.toString())||[...url.searchParams.keys()].some(sensitive))throw Error('origin')
  return url
}
function preflight(input,base){
  same(input.url,base)
  if(sensitive(JSON.stringify(input.steps)))throw Error('sensitive')
  const tabs=new Set(['main'])
  let posts=0,downloads=0
  for(const s of input.steps){
    const {action,role,name,selector,value='',tab,post,receipt}=s
    if(!['open','switch','read','wait','click','fill','verify','upload','download','screenshot'].includes(action)||
      typeof value!=='string'||value.length>2000)throw Error('step')
    if(role!==undefined&&(!['button','link','textbox','checkbox','combobox','heading','status'].includes(role)||
      selector!==undefined||typeof name!=='string'||!name.trim()||name.length>200))throw Error('role')
    if(selector!==undefined&&(typeof selector!=='string'||!selector.trim()||selector.length>512))throw Error('selector')
    if(['click','fill','verify'].includes(action)&&!selector&&!role)throw Error('locator')
    if(['open','upload','download'].includes(action))same(value,base)
    if(action==='open'){
      if(typeof tab!=='string'||!/^[A-Za-z][\w-]{0,23}$/.test(tab)||tabs.has(tab)||tabs.size>=4)throw Error('tab')
      tabs.add(tab)
    }
    if(action==='switch'&&!tabs.has(tab))throw Error('tab')
    if(['verify','fill'].includes(action)&&typeof s.value!=='string')throw Error('value')
    if(action==='download'&&(++downloads>1||s.sha256!==undefined&&(typeof s.sha256!=='string'||!/^[a-f0-9]{64}$/.test(s.sha256))))throw Error('download')
    if(post!==undefined||action==='upload'){
      if(++posts>1||input.allowPost!==true)throw Error('approval')
      if(action==='upload'){
        if(post!==undefined||!input.file||!/^[a-zA-Z0-9_.-]{1,80}$/.test(s.field||'file'))throw Error('upload')
      }else{
        if(action!=='click'||same(post,base).hash||typeof receipt?.selector!=='string'||
          !receipt.selector.trim()||receipt.selector.length>512||receipt.value!==undefined&&
          (typeof receipt.value!=='string'||!receiptId.test(receipt.value)))throw Error('receipt')
      }
    }
  }
  if(input.allowPost===true&&!posts)throw Error('missing POST destination')
}

export async function flow(input,transport=resource,audio,signal=AbortSignal.timeout(32000)){
  signal.throwIfAborted()
  const origin=new URL(input.url)
  if(origin.protocol!=='https:'||origin.port||origin.username||origin.password||isIP(origin.hostname)||!origin.hostname.includes('.')||
    origin.hostname.endsWith('.local')||!Array.isArray(input.steps)||input.steps.length>16)throw Error('flow')
  preflight(input,origin)
  let grant=input.sessionGrant
  if(grant!==undefined&&(typeof grant!=='string'||!/^[A-Za-z0-9._~-]{16,2048}$/.test(grant)||
    input.allowPost||audio||origin.hash||origin.search||input.steps.some(s=>!['wait','verify','open','switch'].includes(s.action))))throw Error('login scope')
  const exe=[...['ProgramFiles','ProgramFiles(x86)'].filter(k=>process.env[k])
    .flatMap(k=>[join(process.env[k],'Microsoft/Edge/Application/msedge.exe'),join(process.env[k],'Google/Chrome/Application/chrome.exe')]),
    '/usr/bin/chromium','/usr/bin/google-chrome'].find(existsSync)
  if(!exe)throw Error('browser')
  const root=resolve(tmpdir()),dir=await mkdtemp(join(root,'oca-flow-'))
  if(dirname(dir)!==root)throw Error('folder')
  let proc,ws
  const cancel=()=>{ws?.close();if(proc?.exitCode===null)proc.kill()}
  signal.addEventListener('abort',cancel,{once:true})
  try{
    signal.throwIfAborted()
    proc=spawn(exe,['--headless=new','--disable-background-networking','--no-first-run','--disable-extensions',
      '--disable-sync','--disable-gpu','--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
      '--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>','--host-resolver-rules=MAP * ~NOTFOUND',
      '--user-data-dir='+dir,'--remote-debugging-port=0','about:blank'],{stdio:'ignore',windowsHide:true,timeout:35000})
    proc.on('error',()=>{})
    let port
    for(let i=0;i<100&&!port;i++){
      signal.throwIfAborted()
      await delay(75)
      try{port=Number((await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0])}catch{}
    }
    if(!Number.isInteger(port)||port<1024||port>65535)throw Error('browser')
    const endpoint=(await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[1]?.trim()
    if(!/^\/devtools\/browser\/[a-f0-9-]+$/i.test(endpoint))throw Error('target')
    ws=new WebSocket('ws://127.0.0.1:'+port+endpoint)
    await once(ws,'open')
    let seq=0,count=0,active,armed,started=false,postResult,postError=false,closed=false
    const inflight=new Map(),tabs=new Map(),sessions=new Map()
    const send=(sessionId,method,params={})=>new Promise((resolve,reject)=>{
      if(signal.aborted||closed||ws.readyState!==1)return reject(Error('closed'))
      const id=++seq,timer=setTimeout(()=>{inflight.delete(id);reject(Error('timeout'))},11000)
      inflight.set(id,r=>{clearTimeout(timer);if(r.error)reject(Error('browser'));else resolve(r.result)})
      ws.send(JSON.stringify({id,method,params,sessionId}))
    })
    const call=(method,params)=>send(active.sessionId,method,params)
    const cookies=async(tab,url)=>{
      const {cookies}=await send(tab.sessionId,'Network.getCookies',{urls:[url.href]})
      return cookies.map(({name,value})=>name+'='+value).join('; ')
    }
    const accepted=r=>[200,201].includes(r.responseCode)
    ws.onclose=()=>{
      closed=true
      for(const resolve of inflight.values())resolve({error:true})
      inflight.clear()
    }
    ws.onmessage=async e=>{
      const r=JSON.parse(e.data)
      if(r.id){inflight.get(r.id)?.(r);inflight.delete(r.id);return}
      const tab=sessions.get(r.sessionId)
      if(!tab||closed)return
      if(r.method==='Page.loadEventFired')tab.loaded=true
      if(r.method!=='Fetch.requestPaused')return
      const {request:req,requestId,resourceType}=r.params
      const reply=(method,params)=>send(tab.sessionId,'Fetch.'+method,{requestId,...params})
      let submitting=false
      try{
        const url=same(req.url,origin)
        if(++count>60||resourceType==='Media'||!['GET','POST'].includes(req.method))throw Error('request')
        if(req.method==='POST'){
          if(armed?.tab!==tab||armed.url!==url.href||started)throw Error('POST not approved')
          if(req.hasPostData&&!req.postData||sensitive(req.postData||'')||Object.keys(req.headers).some(k=>/^authorization$/i.test(k)))throw Error('sensitive')
          // Consume before any async operation. Never grant a redirect, retry
          // or second request the same permission.
          armed=null
          submitting=true
          started=true
        }
        // Do not forward ambient browser authorization or caller-supplied
        // headers. Only same-site disposable cookies and content metadata.
        req.headers={Accept:req.headers.Accept,'Content-Type':req.headers['Content-Type'],Cookie:await cookies(tab,url)}
        if(closed)throw Error('closed')
        signal.throwIfAborted()
        if(grant){
          if(count!==1||tab.name!=='main'||resourceType!=='Document'||req.method!=='GET'||url.href!==origin.href)throw Error('login scope')
          req.sessionGrant=grant
          grant=null
        }
        const data=await transport(url,req,submitting,signal)
        if(req.sessionGrant&&!accepted(data))throw Error('login denied')
        if(submitting){
          if(!accepted(data))throw Error('submission')
          postResult=data
        }
        if(resourceType==='Document'&&data.responseCode>=400)tab.failed=true
        await reply('fulfillRequest',data)
      }catch{
        if(submitting)postError=true
        if(resourceType==='Document')tab.failed=true
        await reply('failRequest',{errorReason:'BlockedByClient'}).catch(()=>{})
      }
    }
    const open=async(name,url)=>{
      const {targetId}=await send(undefined,'Target.createTarget',{url:'about:blank'})
      const {sessionId}=await send(undefined,'Target.attachToTarget',{targetId,flatten:true})
      active={sessionId,targetId,name}
      sessions.set(sessionId,active)
      tabs.set(name,active)
      if(!url)return
      await call('Page.enable')
      await call('Network.setBypassServiceWorker',{bypass:true})
      await call('Network.setCacheDisabled',{cacheDisabled:true})
      await call('Fetch.enable',{patterns:[{urlPattern:'*'}]})
      const {errorText}=await call('Page.navigate',{url:url.href})
      for(let i=0;i<120&&!errorText&&!active.loaded&&!active.failed;i++)await delay(80)
      if(errorText||!active.loaded||active.failed)throw Error('load')
    }
    await send(undefined,'Browser.setDownloadBehavior',{behavior:'deny'})
    await open('main',audio?null:origin)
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
    const results=[],receipts=[]
    let image,download
    const pending=new Set()
    async function frame(){
      const {frameTree:{frame}}=await call('Page.getFrameTree')
      same(frame.url,origin)
      if(active.failed||postError)throw Error('navigation')
      return frame.id
    }
    async function locateOnce(step){
      const {executionContextId:contextId}=await call('Page.createIsolatedWorld',{frameId:await frame(),worldName:'opencot'})
      const {action,selector,role,name,value}=step
      const expression='('+locate.toString()+')('+JSON.stringify({action,selector,role,name,value})+','+JSON.stringify(origin.origin)+')'
      const r=await call('Runtime.evaluate',{contextId,expression,returnByValue:true})
      if(r.exceptionDetails)throw Error('step failed')
      return r.result.value
    }
    async function observe(step,match=v=>v!=null){
      for(let i=0;i<40;i++){
        const result=await locateOnce(step)
        if(match(result))return result
        await delay(100)
      }
      throw Error('postcondition or locator missing')
    }
    try{
      for(const [i,step] of input.steps.entries()){
        if(active.failed||postError)throw Error('navigation')
        const {action,value,post,receipt}=step
        if(action==='open'||action==='switch'){
          if(action==='open')await open(step.tab,same(value,origin))
          else {
            active=tabs.get(step.tab)
            await send(undefined,'Target.activateTarget',{targetId:active.targetId})
          }
          await frame()
          results.push({action,tab:active.name})
          continue
        }
        if(action==='download'||action==='upload'){
          const url=same(value,origin)
          const req={method:'GET',headers:{Cookie:await cookies(active,url)}}
          if(action==='upload'){
            const form=new FormData()
            form.append(step.field||'file',new Blob([Buffer.from(input.file.data,'base64')]),input.file.name)
            const body=new Response(form)
            req.method='POST'
            req.postData=Buffer.from(await body.arrayBuffer())
            req.headers['Content-Type']=body.headers.get('content-type')
            started=true
          }
          signal.throwIfAborted()
          const result=await transport(url,req,action==='upload',signal)
          if(!accepted(result))throw Error('transfer')
          const bytes=Buffer.from(result.body||'','base64')
          if(bytes.length>3000000)throw Error('transfer')
          const proof={action,step:i,tab:active.name,status:result.responseCode,sha256:sha(bytes),bytes:bytes.length}
          if(action==='download'){
            if(!bytes.length||result.responseCode!==200||step.sha256&&step.sha256!==proof.sha256)throw Error('download verification')
            download=bytes.toString('base64')
            proof.matched=!!step.sha256
          }else{
            // A direct upload gets a transport acknowledgement. It does not
            // attest to subsequent processing by the service.
            proof.scope='http'
          }
          receipts.push(proof)
          results.push(proof)
          continue
        }
        if(action==='screenshot'){
          await frame()
          image=(await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data
          if(image.length>4000000)throw Error('screenshot')
          continue
        }
        let before,probe
        if(post){
          await observe({...step,action:'wait'})
          probe={action:'receipt',selector:receipt.selector}
          before=await locateOnce(probe)
          armed={tab:active,url:same(post,origin).href}
        }
        const result=post?await locateOnce(step):await observe(step)
        if(result==null)throw Error('missing submit target')
        results.push(result)
        if(action==='fill'||action==='click')pending.add(active.name)
        if(action==='click')await delay(300)
        if(post){
          for(let j=0;j<50&&!postError&&!postResult;j++)await delay(100)
          if(!postResult||postError)throw Error('unconfirmed')
          const token=await observe(probe,v=>v!==before&&typeof v==='string'&&receiptId.test(v)&&(!receipt.value||v===receipt.value))
          const bytes=Buffer.from(postResult.body||'','base64')
          if(!bytes.toString().split(/[^a-zA-Z0-9._-]+/).includes(token))throw Error('response mismatch')
          receipts.push({action:'post',step:i,tab:active.name,id:token,status:postResult.responseCode,sha256:sha(bytes)})
          pending.delete(active.name)
        }
        if(action==='verify'){
          receipts.push({action,step:i,tab:active.name,sha256:sha(value)})
          pending.delete(active.name)
        }
      }
      await frame()
      if(grant)throw Error('unused grant')
      const verified=pending.size===0&&receipts.some(r=>r.scope!=='http')
      return {status:'completed',verified,results,image,download,receipts}
    }catch(e){
      if(!started&&!armed)throw e
      return {status:'uncertain',verified:false,results:[],receipts,retry:false}
    }finally{closed=true;armed=null}
  }finally{
    signal.removeEventListener('abort',cancel)
    ws?.close()
    if(proc?.exitCode===null){proc.kill();await Promise.race([once(proc,'close').catch(()=>{}),delay(600)])}
    if(dirname(dir)===root)await rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:250})
  }
}
export const pcm=audio=>flow({url:'https://offline.invalid',steps:[]},undefined,audio)
const sessions=new Map()
async function runFlow(input){
  // Older hosts can still read public pages without a cancellation token.
  if(!input.token)return flow(input)
  if(sessions.has(input.token))throw Error('busy')
  const control=new AbortController()
  sessions.set(input.token,control)
  try{return await flow(input,resource,undefined,AbortSignal.any([control.signal,AbortSignal.timeout(32000)]))}
  finally{sessions.delete(input.token)}
}
run(async()=>({pcm,flow:runFlow,cancelFlow:token=>{sessions.get(token)?.abort()},tool:async value=>{
  const [input,...rest]=value.trim().split(/\s+/)
  const {html,url}=await load(new URL(input))
  return extract(html,url,rest.join(' ')||'body')
}}))
