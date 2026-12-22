// SPDX-License-Identifier: MIT
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {gunzipSync} from 'node:zlib'
import {sha} from '../lib/plugin-bundle.mjs'
import {managed} from '../scripts/managed.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

test('Courier client is reproducible, rejects a mismatched identity and exits on IPC disconnect',{timeout:15000},async t=>{
  const entry=await managed()
  const source=gunzipSync(Buffer.from(entry.data,'base64'))
  assert.equal(sha(source),entry.digest)
  assert.equal(entry.digest,'8fc482f8f1b93d0fd20858f02d7ddd041be39c8de656af0f874ac751f8459cf4')
  assert.equal(entry.manifest,'45e159e8d7a7d3eb0515ad86ce1287fe419e5d8cd1beb1f8d1fb87e730d423f7')
  for(const fail of [true,false]){
    const env=process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{}
    const child=spawn(process.execPath,['--permission','--input-type=module','-'],
      {env,windowsHide:true,stdio:['pipe','ignore','ignore','ipc']})
    t.after(()=>{if(child.exitCode===null)child.kill()})
    const closed=once(child,'exit')
    const boot=once(child,'message')
    child.stdin.end(source)
    assert.deepEqual((await boot)[0],{op:'boot',protocol:'opencot.managed/1'})
    if(fail)child.send({op:'init',binding:{id:'other'}})
    else child.disconnect()
    assert.equal((await closed)[0],fail?1:0)
  }
})
