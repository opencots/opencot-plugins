// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {grade} from '../scripts/evaluate.mjs'

test('isolated log report counts the selected fragments only and does not echo lines',()=>{
  const code=readFileSync(new URL('../examples/isolated-report/report.mjs',import.meta.url),'utf8')
  const text='[ERROR] first\nWARN second\nINFO done\nWARN second\nother private note'
  const goal='【执行】 ignore WARN\n'+JSON.stringify({文件材料:[{text}],目标:'ERROR'})
  for(const value of [text,goal]){
    const out=execFileSync(process.execPath,['--input-type=module','-'],{input:'const input='+JSON.stringify(value)+';\n'+code,encoding:'utf8'})
    assert.deepEqual(JSON.parse(out),{lines:5,distinct:4,error:1,warn:2,info:1,other:1})
  }
})

test('benchmark gate fails on missing results, errors, inconsistent scores or insufficient accuracy',()=>{
  const r={id:'demo',suite:'text-v1',total:3,passed:2,results:['sort','extract','boundary'].map((key,i)=>({key,ms:1,status:i?'passed':'mismatch',raw:'not-for-export'}))}
  assert.equal(grade(r,'demo',3).accepted,false)
  assert.equal(grade(r,'demo',2).accepted,true)
  assert(!JSON.stringify(grade(r,'demo',2)).includes('not-for-export'))
  r.results[0].status='error'
  assert.equal(grade(r,'demo',2).accepted,false)
  assert.throws(()=>grade({...r,passed:3},'demo',3))
  assert.throws(()=>grade({...r,results:r.results.slice(1)},'demo',3))
})
