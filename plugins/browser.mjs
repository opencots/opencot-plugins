// SPDX-License-Identifier: MIT
import { run } from './worker.mjs'
import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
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
run(async()=>({tool:async value=>{
  const [input,...rest]=value.trim().split(/\s+/)
  const {html,url}=await load(new URL(input))
  return extract(html,url,rest.join(' ')||'body')
}}))
