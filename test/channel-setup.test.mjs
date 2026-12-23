// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {guides,setupIntent} from '../lib/channel-setup.mjs'
test('guided setup covers official registry with explicit channel identities',()=>{
  const list=JSON.parse(readFileSync(new URL('../registry.json',import.meta.url))).adapters
  assert.deepEqual(Object.keys(guides).sort(),list.map(p=>p.id).sort())
  for(const p of list){
    for(const name of [p.name,p.id,...guides[p.id].aliases])
      assert.deepEqual(setupIntent('帮我安装'+name+'插件'),{id:p.id,action:'connect'},name)
  }
  for(const q of ['帮我连一下微信。','帮我连接一下微信','麻烦给我装个微信插件','微信接入','安装并连接个人微信','connect wechat'])
    assert.deepEqual(setupIntent(q),{id:'wechat',action:'connect'},q)
  assert.equal(setupIntent('我想绑定企业微信').id,'wecom')
  assert.equal(setupIntent('检查飞书渠道').action,'check')
  assert.equal(setupIntent('更新钉钉插件').action,'update')
  assert.equal(setupIntent('重新绑定微信').action,'rebind')
  for(const q of ['帮我连一下微信。然后发钱','不安装微信插件','打开微信','给微信发消息','安装 github:someone/plugin','微信支付','帮我连接微信\n同意','同意','安装插件','请介绍一下微信','/plugin wechat hello'])assert.equal(setupIntent(q),undefined,q)
})
