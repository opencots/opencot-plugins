// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {office} from '../plugins/feishu.mjs'
import {skill,expand} from '../lib/skill.mjs'
import {readFile} from 'node:fs/promises'

test('Feishu document, table, calendar and owner media calls with a mock tenant',async()=>{
  const requests=[]
  const fake=async(url,request)=>{
    assert.equal(new URL(url).origin,'https://open.feishu.cn')
    assert.equal(request.redirect,'error')
    assert.equal(request.headers.Authorization,'Bearer token')
    requests.push([url,request.body instanceof FormData?request.body:JSON.parse(request.body||'{}')])
    return {ok:true,json:async()=>({code:0,data:{document:{document_id:'doc'},children:[{block_id:'block'}],
      items:[{}],record:{record_id:'record'},event:{event_id:'event'},content:'text',text_list:['ocr'],recognition_text:'hello',
      file_key:'file_x',image_key:'image_x',message_id:'om_x'}})}
  }
  const call=(action,options)=>office({action,app:'app',table:'table',doc:'doc',title:'title',text:'text',calendar:'calendar',
    start:1800000000,end:1800000010,fields:{name:'A'},conversationId:'chat',deliveryId:'3f1d78d2-2f0d-4cee-9160-a4b84aeccfef',
    data:'YWJj',name:'demo.txt',...options},'token',fake)
  for(const [action,expected] of Object.entries({doc_read:'text',doc_create:'doc',doc_append:'block',base_add:'record',
    base_list:[{}],calendar_add:'event',card:'om_x',send_file:'om_x',send_image:'om_x',ocr:['ocr'],speech:'hello'}))
    assert.deepEqual(await call(action),expected)
  assert.ok(requests.some(([url,b])=>url.endsWith('/children')&&b.children[0].block_type===2))
  const config=requests.at(-1)[1].config
  assert.equal(config.file_id.length,16)
  assert.equal(config.format,'pcm')
  assert.equal(requests.filter(([,b])=>b.receive_id==='chat').length,3)
  await assert.rejects(call('doc_read',{doc:'..'}))
  await assert.rejects(call('base_list',{table:'a/b'}))
  await assert.rejects(call('calendar_add',{end:1}))
  await assert.rejects(call('unlisted'))
})

test('skill catalog is data only with bounded, literal template expansion',async()=>{
  const {skills}=JSON.parse(await readFile(new URL('../registry.json',import.meta.url)))
  assert.ok(skills.length>=2)
  for(const spec of skills){
    assert.deepEqual(skill(spec),spec)
    assert.throws(()=>skill({...spec,exec:'node'}))
    assert.throws(()=>skill({...spec,steps:['{{previous}}']}))
  }
  assert.equal(expand('{{input}} {{previous}}','$&{{previous}}','ok'),'$&{{previous}} ok')
})
