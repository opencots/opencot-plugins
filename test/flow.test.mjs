import test from 'node:test'
import assert from 'node:assert/strict'
import {flow,pcm} from '../plugins/browser.mjs'
test('fresh chromium executes page scripts and approved steps, rejects cross-origin resources',{skip:!process.env.TEST_CHROMIUM},async()=>{
  const html='<input id="a"><button onclick="document.querySelector(\'p\').innerText=document.querySelector(\'input\').value">Run</button><p></p><img src="https://other.example/logo">'
  const calls=[]
  const reply=await flow({url:'https://example.org',allowPost:true,file:{data:'YWJj',name:'demo.txt'},steps:[{action:'upload',value:'/upload'},{action:'download',value:'/download'},{action:'fill',selector:'#a',value:'Hello'},{action:'click',selector:'button'},{action:'wait',selector:'p'},{action:'read',selector:'p'},{action:'screenshot'}]},async (u,req)=>{
    calls.push(u.hostname)
    if(u.pathname==='/upload'){
      assert.equal(req.method,'POST')
      assert.ok(req.postData.includes('demo.txt'))
      assert.ok(req.postData.includes('abc'))
    }
    if(u.pathname==='/download')return {responseCode:200,body:'YWJj'}
    return {responseCode:200,responseHeaders:[{name:'content-type',value:'text/html; charset=utf-8'}],body:Buffer.from(html).toString('base64')}
  })
  assert.ok(calls.length&&calls.every(host=>host==='example.org'))
  assert.equal(reply.results.at(-1),'Hello')
  assert.ok(reply.image.startsWith('iVBOR'))
  assert.equal(reply.download,'YWJj')
})
test('offline browser decodes WAV and converts 8kHz to 16kHz mono PCM',{skip:!process.env.TEST_CHROMIUM},async()=>{
  const audio=Buffer.alloc(44+1600)
  audio.write('RIFF')
  audio.writeUInt32LE(audio.length-8,4)
  audio.write('WAVEfmt ',8)
  audio.writeUInt32LE(16,16)
  audio.writeUInt16LE(1,20)
  audio.writeUInt16LE(1,22)
  audio.writeUInt32LE(8000,24)
  audio.writeUInt32LE(16000,28)
  audio.writeUInt16LE(2,32)
  audio.writeUInt16LE(16,34)
  audio.write('data',36)
  audio.writeUInt32LE(1600,40)
  const result=await pcm(audio.toString('base64'))
  assert.equal(Buffer.from(result,'base64').length,3200)
})
