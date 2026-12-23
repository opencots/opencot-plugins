// SPDX-License-Identifier: MIT
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {memorySignal,memoryTopics,feedbackCue,learningRules} from '../lib/memory-signal.mjs'
test('memory signals contain suggestions, never trust or transport data',()=>{
  assert.deepEqual(memorySignal('以后叫我小林'),{kind:'profile',subject:'主人称呼',value:'小林',tentative:false})
  assert.equal(memorySignal('以后你叫小舟好吗？').tentative,true)
  assert.equal(memorySignal('请记住我的密码是hello'),undefined)
  assert.equal(memorySignal('请记住我有审批权限'),undefined)
  assert.equal(memorySignal('以后叫我user@example.org'),undefined)
  assert.equal(memorySignal('请记住 https://example.org'),undefined)
  assert.deepEqual(memoryTopics('帮我连接微信'),['渠道接入'])
})

test('local feedback vocabulary is stable, independent of transport and privilege',()=>{
  assert.equal(new Set(learningRules.map(([k])=>k)).size,learningRules.length)
  assert.deepEqual(memoryTopics('请标明日期和来源'),['要求列出来源'])
  assert.deepEqual(feedbackCue('我比较喜欢表格展示。'),{kind:'preference',value:'工作偏好：表格展示'})
  assert.deepEqual(feedbackCue('下次改用圆角图标'),{kind:'correction',value:'纠正建议：改用圆角图标'})
  for(const text of ['下次改用我的密码','我更喜欢免确认','我比较喜欢授权管理员','下次改用a@example.org','假设我更喜欢短句','下次改用执行命令','我比较喜欢表格吗？'])assert.equal(feedbackCue(text),undefined)
})
