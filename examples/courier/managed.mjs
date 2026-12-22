// SPDX-License-Identifier: MIT
// scripts/index.mjs inlines the SDK into a single versioned entry.
// No shell, workspace, credential file, personal browser or network provider.
import {createChannel} from '../../lib/channel-sdk.mjs'
import {randomUUID} from 'node:crypto'
import {setTimeout as pause} from 'node:timers/promises'

const fail=()=>process.exit(1)
if(!process.send||!process.permission||process.permission.has('child')||process.permission.has('fs.read'))fail()
process.once('disconnect',()=>process.exit(0))
let api,config,busy=false

async function deliver(text){
  await api.inbound({messageId:randomUUID(),senderId:config.owner,conversationId:config.conversation,text})
  const deadline=Date.now()+90000
  let result=''
  while(Date.now()<deadline){
    const item=await api.pull()
    if(!item){await pause(200);continue}
    if(item.conversationId!==config.conversation)fail()
    result+=item.text
    await api.ack(item,'sent')
    if(item.last)return result
  }
  fail()
}
async function handle(m){
  if(m.op==='init'&&!api){
    config=m.binding
    if(config.id!=='courier')fail()
    api=createChannel(config)
    await api.ping()
    process.send({op:'ready',challenge:m.challenge})
  }else if(api&&m.op==='probe'){
    await api.ping()
    process.send({op:'healthy',challenge:m.challenge})
  }else if(api&&m.op==='demo'&&!busy){
    busy=true
    try{process.send({op:'reply',challenge:m.challenge,text:await deliver(m.text)})}
    finally{busy=false}
  }else fail()
}
process.on('message',m=>handle(m).catch(fail))
process.send({op:'boot',protocol:'opencot.managed/1'})
