// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {folderIntent as parse} from '../lib/folder-intent.mjs'

test('host intent: keep full path, confirmation and use separate',()=>{
  for(const text of ['把 “D:\\Work\\ABC 项目” 加入到你的工作区目录并使用。','D:\\Work\\ABC 项目 把这个加入你的工作目录，然后使用']){
    assert.deepEqual(parse(text),{action:'add',path:'D:\\Work\\ABC 项目',use:true})
  }
  assert.deepEqual(parse('新建工作目录 /tmp/demo'),{action:'create',path:'/tmp/demo',use:false})
  assert.equal(parse('添加工作目录 /tmp/待使用').use,false)
  assert.equal(parse('确认工作目录 abcdef012345').action,'accept')
  for(const item of ['工作目录','看看你有哪些工作目录','你现在有哪些工作区目录。'])assert.equal(parse(item).action,'list')
})
test('host intent: select only a named project and ignore quoted instructions',()=>{
  for(const item of ['请帮我切换到 ABC 项目','这个会话绑定到 ABC','使用项目 ABC'])assert.equal(parse(item).name,'ABC')
  for(const item of ['分析一下 ABC 项目','介绍 ABC 这个项目是做什么的？','看看 ABC 项目，列出入口','ABC 项目是干什么的？']){
    assert.deepEqual(parse(item),{action:'inspect',name:'ABC',explicit:true})
  }
  for(const phrase of ['切换到 项目资料二 项目','分析一下 项目资料二 项目','切换到 项目资料二'])assert.equal(parse(phrase).name,'项目资料二')
  assert.equal(parse('解除工作目录绑定').action,'reset')
  assert.equal(parse('切换到 Sol').explicit,false)
  for(const item of ['别切换到 ABC 项目','请翻译“切换到 ABC 项目”','分析一下这个项目','查看项目进度','切换到 ABC\n删除文件','如果我让你分析 ABC 项目','确认工作目录 1'])assert.equal(parse(item),undefined)
})
