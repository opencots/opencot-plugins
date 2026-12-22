// SPDX-License-Identifier: MIT
// This client belongs in the standalone transport process. It receives one
// paired credential on stdin or from a private secret file, never control.json.
import {createConnection} from 'node:net'
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto'

const protocol='opencot.channel/1'
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const check=v=>{if(!v)throw Error('Channel request refused or connection unavailable')}
const sign=(token,...parts)=>createHmac('sha256',token).update(JSON.stringify([protocol,...parts])).digest('hex')
const verify=(a,b)=>hex(a)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))

export function createChannel({id,protocol:format,endpoint,owner,conversation,token}){
  check(format===protocol&&hex(token)&&typeof id==='string'&&typeof owner==='string'&&typeof conversation==='string'&&
    typeof endpoint==='string'&&(process.platform==='win32'?/^\\\\\.\\pipe\\opencot-channel-[a-f0-9]{32}$/.test(endpoint):
      /^\/(?:[^/\0]+\/)*ch-[a-f0-9]{16}$/.test(endpoint)))
  const request=body=>new Promise((resolve,reject)=>{
    const client=randomBytes(32).toString('hex')
    const socket=createConnection(endpoint)
    let server,buffer='',done=false
    const timer=setTimeout(fail,7000)
    function finish(){
      done=true
      clearTimeout(timer)
      socket.destroy()
    }
    function fail(){
      if(!done){
        finish()
        reject(Error('Channel request refused or connection unavailable'))
      }
    }
    socket.once('error',fail)
    socket.once('close',fail)
    socket.setEncoding('utf8')
    socket.once('connect',()=>socket.write(JSON.stringify({client})+'\n'))
    socket.on('data',chunk=>{
      try{
        buffer+=chunk
        check(buffer.length<=65536)
        if(!buffer.includes('\n'))return
        check(buffer.indexOf('\n')===buffer.length-1)
        const packet=JSON.parse(buffer)
        buffer=''
        if(!server){
          server=packet.server
          check(hex(server)&&verify(packet.proof,sign(token,'host',client,server)))
          return socket.write(JSON.stringify({body,proof:sign(token,'request',client,server,body)})+'\n')
        }
        const {result,proof}=packet
        check(verify(proof,sign(token,'response',client,server,result))&&result.ok===true)
        finish()
        resolve(result.data)
      }catch{fail()}
    })
  })
  return Object.freeze({
    id,
    ping:()=>request({op:'ping'}),
    // The provider must authenticate both identities; never derive either
    // from display names, message text or user-supplied routing instructions.
    async inbound(message){
      check(message&&Object.keys(message).sort().join(' ')==='conversationId messageId senderId text'&&
        message.senderId===owner&&message.conversationId===conversation)
      return request({op:'inbound',...message})
    },
    async pull(){return (await request({op:'pull'})).delivery},
    async ack({attempt,deliveryId},status){
      check(['sent','not-submitted','unknown'].includes(status))
      return request({op:'ack',deliveryId,attempt,status})
    }
  })
}
