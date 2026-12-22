#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Independent local DM adapter. It uses only stdin/stdout and the scoped
// channel pipe. No agent imports, user profile access or network endpoints.
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {createChannel} from '../../lib/channel-sdk.mjs'

async function main(){
  if(process.stdin.isTTY)throw Error()
  const reader=createInterface({input:process.stdin,terminal:false,crlfDelay:Infinity})
  try{
    const lines=reader[Symbol.asyncIterator]()
    const config=JSON.parse((await lines.next()).value)
    if(config.id!=='courier')throw Error()
    const api=createChannel(config)
    await api.ping()
    while(true){
      const {value,done}=await lines.next()
      if(done||value==='/exit')break
      if(!value.trim())continue
      await api.inbound({messageId:randomUUID(),conversationId:config.conversation,senderId:config.owner,text:value})
      const deadline=Date.now()+360000
      let received=false
      while(Date.now()<deadline){
        const delivery=await api.pull()
        if(!delivery){await wait(350);continue}
        if(delivery.conversationId!==config.conversation)throw Error()
        const safe=delivery.text.replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/gu,'')
        if(!process.stdout.write(safe+'\n'))await once(process.stdout,'drain')
        await api.ack(delivery,'sent')
        if(delivery.last){received=true;break}
      }
      if(!received)throw Error()
    }
  }finally{reader.close()}
}

main().catch(()=>{
  console.error('Courier could not finish. Verify the local binding, adapter status and queue before resending.')
  process.exitCode=1
})
