// SPDX-License-Identifier: MIT
import { randomBytes } from 'node:crypto'
import { event, post, run } from './worker.mjs'

export function decode(message) {
  if(message.message_type!==1||!message.from_user_id||message.group_id||!message.context_token)return
  const text=(message.item_list??[]).map(i=>i.text_item?.text||i.voice_item?.text||
    (i.file_item?'[文件] '+i.file_item.file_name:i.image_item?'[图片]':'')).filter(Boolean).join('\n')
  if(!text)return
  return event(message.message_id??message.client_id,message.from_user_id,false,message.from_user_id,text)
}

run(async ({token,baseurl='https://ilinkai.weixin.qq.com'},receive,cursor='',save)=>{
  if(!/^https:\/\/[a-z0-9-]+\.weixin\.qq\.com$/.test(baseurl))throw Error('host')
  const api=async (method,body)=>{
    const headers={'iLink-App-Id':'bot','iLink-App-ClientVersion':'65536',
      AuthorizationType:'ilink_bot_token',Authorization:'Bearer '+token,
      'X-WECHAT-UIN':Buffer.from(String(randomBytes(4).readUInt32BE())).toString('base64')}
    const result=await post(baseurl+'/ilink/bot/'+method,
      {...body,base_info:{channel_version:'1.1.0',bot_agent:'opencot-agent'}},headers,65000)
    if(result.ret||result.errcode)throw Error('wechat')
    return result
  }
  return {
    async listen(){
      while(true){
        const batch=await api('getupdates',{get_updates_buf:cursor||''})
        for(const m of batch.msgs??[]){
          const message=decode(m)
          if(message)await receive(message,{context:m.context_token})
        }
        if(batch.get_updates_buf){
          cursor=batch.get_updates_buf
          await save(cursor)
        }
      }
    },
    async send({message,deliveryId,route}){
      await api('sendmessage',{msg:{from_user_id:'',to_user_id:message.conversationId,
        client_id:deliveryId,message_type:2,message_state:2,context_token:route.context,
        item_list:[{type:1,text_item:{text:message.text}}]}})
      return deliveryId
    }
  }
})
