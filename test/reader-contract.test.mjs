// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {toolEvidence} from '../lib/reader-contract.mjs'
test('project evidence contains only verified relative references and display labels',()=>{
  const step={tool:'work_text',status:'completed',source:'docs/说明.md',args:'secret',result:'secret'}
  assert.deepEqual(toolEvidence([step],true),[{name:'读取项目',result:'完成',path:step.source}])
  assert.equal(toolEvidence([step])[0].path,undefined)
  for(const source of ['../secret.md','D:\\example.md','/home/a','<img>','.env','a/../b','a\\.git\\config']){
    assert.equal(toolEvidence([{...step,source}],true)[0].path,undefined)
  }
  assert.equal(toolEvidence([{...step,status:'failed'}],true)[0].path,undefined)
  assert.equal(toolEvidence(Array(50).fill(step)).length,24)
  assert.doesNotMatch(JSON.stringify(toolEvidence([{...step,tool:'secret',status:'secret'}],true)),/secret/)
})
