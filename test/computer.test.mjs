// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {observe,outcome,computer} from '../plugins/computer.mjs'
const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
const sha256=createHash('sha256').update(bytes).digest('hex')

test('inline and artifact screenshots require correct window, digest and pixel geometry',async()=>{
  const image={disposition:'artifact',media_type:'image/png',artifact_id:'artifact-1',decoded_bytes:bytes.length,sha256}
  const state={header:{lane:'visual',root_id:'w1',state_id:'s1'},image,geometry:{image_width_px:1,image_height_px:1}}
  const call=async(path)=>path==='/artifacts/artifact-1'?bytes:{state}
  assert.equal((await observe(call,'w1','visual')).sha256,sha256)
  await assert.rejects(observe(call,'w2','visual'))
  image.artifact_id='../not-allowed'
  await assert.rejects(observe(call,'w1','visual'))
  image.disposition='inline'
  image.base64=bytes.toString('base64')
  assert.equal((await observe(call,'w1','visual')).width,1)
  image.sha256='a'.repeat(64)
  await assert.rejects(observe(call,'w1','visual'))
})

test('new state refs are allowed but changes outside the displayed text invalidate the snapshot',async()=>{
  const node={role:'edit',ref:'item1',value:{status:'present',value:'a'.repeat(180)},protected:false,actions:['set_text']}
  const state={header:{root_id:'window',lane:'semantic',state_id:'s'},outline:[node]}
  const capture=()=>observe(async()=>({state}),'window','semantic')
  const before=await capture()
  node.ref='item2'
  assert.equal((await capture()).sha256,before.sha256)
  node.value.value+='b'
  const after=await capture()
  assert.equal(after.controls[0].value,before.controls[0].value)
  assert.notEqual(after.sha256,before.sha256)
})

test('no general-purpose network or command API and ambiguous native effects are never success',async()=>{
  await assert.rejects(computer({op:'act',connection:{port:8000,ca:'BEGIN CERTIFICATE',token:'local'},
    key:'k',state:'s',action:{action:'command'}}))
  const result={dispatched:true,execution:{status:'dispatched'},cleanup:{status:'not_needed'}}
  assert.equal(outcome({results:[result]}),'dispatched')
  assert.equal(outcome({results:[{...result,cleanup:{status:'partial'}}]}),'uncertain')
  assert.equal(outcome({results:[{...result,execution:{status:'unknown'}}]}),'uncertain')
  assert.equal(outcome({results:[{...result,dispatched:false,execution:{status:'refused'}}]}),'uncertain')
  assert.equal(outcome({results:[{...result,dispatched:false,execution:{status:'refused',native_call_started:false}}]}),'refused')
  assert.equal(outcome({results:[]}),'uncertain')
})
