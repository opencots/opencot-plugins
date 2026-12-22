// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {question} from '../lib/chat-question.mjs'
test('question cards have no capabilities and reject unknown fields and ambiguous input',()=>{
  const wrap=o=>'正文\n```opencot-question\n'+JSON.stringify(o)+'\n```'
  const sample={question:'选哪种格式？',choices:['表格','段落']}
  assert.deepEqual(question(wrap(sample)),{body:'正文',title:sample.question,choices:sample.choices})
  for(const bad of [{action:'approve'},{choices:['重复','重复']},{choices:['x',{}]},{choices:['1','2\n']},{question:'a'.repeat(300)}])
    assert.equal(question(wrap({...sample,...bad})),undefined)
  assert.equal(question(wrap(sample)+'\nnext'),undefined)
})
