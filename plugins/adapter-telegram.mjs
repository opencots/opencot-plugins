// SPDX-License-Identifier: MIT
// Paired, private text only. This does not grant the built-in bot's approvals.
import {event,post,run} from './worker.mjs'

export function decode(update,since){
  const m=update?.message
  if(!Number.isSafeInteger(update?.update_id)||!Number.isSafeInteger(m?.message_id)||
    !Number.isSafeInteger(m.date)||m.date<since||m.chat?.type!=='private'||
    !Number.isSafeInteger(m.from?.id)||m.from.is_bot!==false||m.from.id<=0||
    m.chat.id!==m.from.id||typeof m.text!=='string'||!m.text.trim())return
  return event(m.message_id,m.chat.id,false,m.from.id,m.text)
}
export async function bot({botToken,since},receive,cursor,save,transport=post){
  if(!/^[1-9]\d{0,15}:[A-Za-z0-9_-]{20,200}$/.test(botToken)||!Number.isSafeInteger(since))throw Error('config')
  const api=async(method,body)=>{
    const data=await transport('https://api.telegram.org/bot'+botToken+'/'+method,body,{},40000)
    if(!data?.ok)throw Error('Telegram unavailable')
    return data.result
  }
  const me=await api('getMe',{})
  if(!me?.is_bot||String(me.id)!==botToken.split(':')[0])throw Error('wrong bot')
  const webhook=await api('getWebhookInfo',{})
  if(webhook?.url!=='')throw Error('webhook configured')
  return {
    async listen(){
      let offset=Number(cursor)||0
      for(;;){
        const updates=await api('getUpdates',{offset,timeout:25,allowed_updates:['message']})
        if(!Array.isArray(updates))throw Error('invalid response')
        for(const update of updates){
          if(!Number.isSafeInteger(update?.update_id))throw Error('invalid update')
          const msg=decode(update,since)
          if(msg)await receive(msg)
          offset=update.update_id+1
          await save(String(offset))
        }
      }
    },
    async send({message}){
      if(!/^[1-9]\d{0,15}$/.test(message.conversationId))throw Error('invalid DM')
      const r=await api('sendMessage',{chat_id:message.conversationId,text:message.text,link_preview_options:{is_disabled:true}})
      if(!Number.isSafeInteger(r?.message_id))throw Error('no receipt')
      return String(r.message_id)
    }
  }
}
run(bot)
