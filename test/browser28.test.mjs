// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {flow} from '../plugins/browser.mjs'

const chromium={skip:!process.env.TEST_CHROMIUM}
const url='https://fixture.invalid/'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const page=(html,headers=[])=>({responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/html; charset=utf-8'},...headers],body:Buffer.from(html).toString('base64')})

test('browser-pagination',chromium,async()=>{
  const seen=[]
  const input={url,steps:[
    {action:'click',role:'link',name:'下一页'},
    {action:'verify',selector:'h1',value:'第二页'},
    {action:'open',tab:'review',value:'/review'},
    {action:'read',selector:'p'},
    {action:'switch',tab:'main'},
    {action:'read',selector:'h1'}
  ]}
  const transport=async(u,req)=>{
    seen.push([u.pathname,req.headers.Cookie])
    assert.equal(u.origin,new URL(url).origin)
    if(u.pathname==='/')return page('<script>localStorage.demo="local"</script><a href="/second">下一页</a>',[{name:'Set-Cookie',value:'demo=test; Secure; HttpOnly; Path=/'}])
    if(u.pathname==='/second')return page('<h1>第二页</h1>')
    if(u.pathname==='/review')return page('<p></p><script>document.querySelector("p").textContent=localStorage.demo</script><img src="https://other.invalid/private">')
    return page('')
  }
  const result=await flow(input,transport)
  assert.equal(result.status,'completed')
  assert.equal(result.results[3],'local')
  assert.equal(result.results.at(-1),'第二页')
  assert.ok(seen.some(([path,cookie])=>path==='/review'&&cookie==='demo=test'))
  assert.ok(!seen.some(([path])=>path==='/private'))
  seen.length=0
  const clean=await flow({url:url+'review',steps:[{action:'read',selector:'p'}]},transport)
  assert.equal(clean.results[0],'')
  assert.deepEqual(seen[0],['/review',''])
})

test('browser-draft',chromium,async()=>{
  let posts=0
  const draft=await flow({url,steps:[
    {action:'fill',role:'textbox',name:'备注',value:'仅草稿'},
    {action:'verify',selector:'#notes',value:'仅草稿'},
    {action:'verify',selector:'#preview',value:'仅草稿'}
  ]},async(u,req)=>{
    if(req.method==='POST')posts++
    return page('<label for="notes">备注</label><textarea id="notes" oninput="document.querySelector(\'#preview\').textContent=this.value;fetch(\'/blocked\',{method:\'POST\'})"></textarea><output id="preview"></output>')
  })
  assert.equal(posts,0)
  assert.equal(draft.verified,true)
  assert.equal(draft.receipts.at(-1).sha256,sha('仅草稿'))
  await assert.rejects(flow({url,steps:[{action:'fill',selector:'input',value:'sample'}]},async()=>page('<input type="password">')))
})

test('browser-relocation',chromium,async()=>{
  const html='<button id="old" onclick="this.outerHTML=\'<button id=new>加一</button>\'">加一</button><output>0</output>'+
    '<script>document.addEventListener("click",e=>{if(e.target.id==="new")document.querySelector("output").textContent="1"})</script>'
  const click={action:'click',role:'button',name:'加一'}
  const result=await flow({url,steps:[click,click,{action:'verify',selector:'output',value:'1'}]},async()=>page(html))
  assert.equal(result.verified,true)
  await assert.rejects(flow({url,steps:[click]},async()=>page('<button>加一</button><button>加一</button>')),/step failed/)
})

test('browser-download',chromium,async()=>{
  const bytes=Buffer.from('id,amount\n1,12.05\n')
  const transport=async u=>u.pathname==='/report'?{responseCode:200,body:bytes.toString('base64')}:page('report')
  const download=sha256=>flow({url,steps:[{action:'download',value:'/report',sha256}]},transport)
  const result=await download(sha(bytes))
  assert.deepEqual(Buffer.from(result.download,'base64'),bytes)
  assert.deepEqual(result.receipts,[{action:'download',step:0,tab:'main',status:200,bytes:bytes.length,sha256:sha(bytes),matched:true}])
  await assert.rejects(download(sha('wrong')),/download verification/)
})

const submit={url,allowPost:true,steps:[{action:'click',role:'button',name:'提交',post:'/submit',receipt:{selector:'#receipt',value:'OK-0042'}}]}
const form='<button onclick="submitOnce()">提交</button><output id="receipt"></output>'+
  '<script>async function submitOnce(){const r=await fetch("/submit",{method:"POST",body:"amount=10"}); document.querySelector("output").textContent=await r.text()}</script>'
test('browser-uncertain',chromium,async()=>{
  const posts=[]
  const result=await flow(submit,async(u,req)=>{
    if(req.method!=='POST')return page(form)
    posts.push([u.pathname,req.postData])
    throw Error('lost response after commit')
  })
  assert.deepEqual(posts,[['/submit','amount=10']])
  assert.equal(result.status,'uncertain')
  assert.equal(result.verified,false)
  assert.equal(result.retry,false)
  assert.deepEqual(result.receipts,[])
})

test('a changed receipt must be present on the page and in the one permitted HTTP response',chromium,async()=>{
  const posts=[]
  const attempt=(html,body)=>flow(submit,async(u,req)=>{
    if(req.method!=='POST')return page(html)
    posts.push(u.pathname)
    return page(body)
  })
  const ok=await attempt(form.replace('submitOnce()">','submitOnce();submitOnce()">'),'OK-0042')
  assert.equal(ok.verified,true)
  assert.equal(ok.receipts[0].id,'OK-0042')
  assert.deepEqual(posts,['/submit'])
  const mismatch=await attempt(form.replace('await r.text()', '"OK-0042"'),'NOT-OK-0042')
  assert.equal(mismatch.status,'uncertain')
  assert.equal(mismatch.verified,false)
})

test('cross-origin tab, destination, port and ambiguous POST are rejected before the first request',async()=>{
  let calls=0
  for(const step of [
    {action:'open',tab:'tab',value:'//other.invalid'},
    {action:'download',value:'http://fixture.invalid'},
    {action:'download',value:'https://fixture.invalid:444/data'},
    {...submit.steps[0],post:'https://user@fixture.invalid/submit'},
    {...submit.steps[0],post:'https://different.invalid/submit'},
    {action:'click',selector:'button'},
  ])await assert.rejects(flow({url,allowPost:true,steps:[step]},async()=>{calls++;return page('')}))
  assert.equal(calls,0)
})

test('one-time login grant is confined to the approved initial GET and a fresh profile',chromium,async()=>{
  const sessionGrant='fixture-only-test-value'
  const steps=[{action:'open',tab:'other',value:'/review'},{action:'verify',selector:'h1',value:'Account'}]
  const seen=[]
  const request=async(u,req)=>{
    seen.push([u.pathname,req.sessionGrant,req.headers.Cookie])
    return page('<h1>Account</h1>',u.pathname==='/'&&req.sessionGrant?[{name:'Set-Cookie',value:'fixture=1; Secure; HttpOnly; Path=/'}]:[])
  }
  const result=await flow({url,steps,sessionGrant},request)
  assert.equal(result.verified,true)
  assert.equal(JSON.stringify(result).includes(sessionGrant),false)
  assert.equal(seen[0][1],sessionGrant)
  assert.equal(seen.filter(x=>x[1]).length,1)
  assert.ok(seen.some(([p,,c])=>p==='/review'&&c==='fixture=1'))
  seen.length=0
  await flow({url,steps},request)
  assert.ok(seen.every(([,g,c])=>!g&&!c))
  await assert.rejects(flow({url,steps:[{action:'read'}],sessionGrant},request))
  await assert.rejects(flow({url,steps,sessionGrant},async()=>({...page('redirect'),responseCode:302})))
})
