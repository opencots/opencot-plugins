// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto'
import { run } from './worker.mjs'

export function utility(input) {
  const [action,...rest]=input.split(' ')
  const value=rest.join(' ')
  if(action==='sha256')return createHash('sha256').update(value).digest('hex')
  if(action==='json')return JSON.stringify(JSON.parse(value),null,2).slice(0,12000)
  if(action==='count')return JSON.stringify({characters:[...value].length,bytes:Buffer.byteLength(value),lines:value.split('\n').length})
  throw Error('Supported: json, sha256, count')
}
run(async()=>({tool:utility}))
