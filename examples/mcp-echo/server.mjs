// SPDX-License-Identifier: MIT
// Minimal single-file MCP server. No workspace, network, credentials or packages.
import {createInterface} from 'node:readline'
const tool={name:'summarize_lines',description:'统计非空行、去重行数并返回去重后的文本。',
  inputSchema:{type:'object',additionalProperties:false,properties:{text:{type:'string'}},required:['text']}}
let ready=false
for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
  let msg
  try{msg=JSON.parse(line)}catch{break}
  const {method,params,id}=msg
  if(method==='notifications/initialized'){ready=true;continue}
  if(id==null)continue
  const reply=result=>console.log(JSON.stringify({jsonrpc:'2.0',id,result}))
  if(method==='initialize'){
    reply({protocolVersion:'2025-11-25',serverInfo:{name:'opencot-lines',version:'1.0.0'},capabilities:{tools:{}}})
  }else if(method==='ping')reply({})
  else if(ready&&method==='tools/list')reply({tools:[tool]})
  else if(ready&&method==='tools/call'&&params?.name===tool.name&&typeof params.arguments?.text==='string'){
    const lines=params.arguments.text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
    const unique=[...new Set(lines)]
    reply({content:[{type:'text',text:JSON.stringify({count:lines.length,unique:unique.length,lines:unique})}]})
  }else console.log(JSON.stringify({id,jsonrpc:'2.0',error:{code:-32602,message:'Unsupported request'}}))
}
