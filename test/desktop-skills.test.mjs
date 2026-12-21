// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
test('starter desktop recipes match their digests, carry no local grants and contain no actions',async()=>{
  const {desktopSkills}=JSON.parse(await readFile(new URL('../registry.json',import.meta.url)))
  const folder=new URL('../desktop-skills/',import.meta.url)
  assert.deepEqual((await readdir(folder)).sort(),desktopSkills.map(({spec})=>spec.id+'.json'))
  assert.equal(new Set(desktopSkills.map(({spec})=>spec.kind)).size,3)
  for(const item of desktopSkills){
    const {spec,hash}=item
    assert.deepEqual(item,JSON.parse(await readFile(new URL(spec.id+'.json',folder))))
    assert.equal(hash,createHash('sha256').update(JSON.stringify(spec)).digest('hex'))
    assert.equal(spec.format,'opencot.desktop/1')
    assert.deepEqual(spec.steps,[])
    assert.deepEqual(Object.keys(spec),['format','id','name','kind','goal','steps',...spec.kind==='browser'?['url']:[]])
    if(spec.kind==='browser')assert.equal(new URL(spec.url).origin,'https://example.com')
  }
})
