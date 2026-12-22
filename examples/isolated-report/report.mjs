// SPDX-License-Identifier: MIT
// OpenCoT concatenates a single const input declaration with this module on
// stdin. Read only selected fragments. Do not echo potentially sensitive rows.
let text=input
if(/^【(?:执行|修订)】/.test(text)){
  const material=JSON.parse(text.slice(text.indexOf('\n')+1))
  if(!material.文件材料?.length)throw Error('Select log fragments first.')
  text=material.文件材料.map(f=>f.text).join('\n')
}
const lines=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)
const counts={error:0,warn:0,info:0,other:0}
for(const line of lines){
  const label=line.match(/\b(ERROR|WARN|INFO)\b/i)?.[1].toLowerCase()||'other'
  counts[label]++
}
console.log(JSON.stringify({lines:lines.length,distinct:new Set(lines).size,...counts}))
