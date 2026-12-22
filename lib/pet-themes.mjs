// SPDX-License-Identifier: MIT
// Companion packs contain text and colors only. The host embeds the ant artwork.
const supported=['weite','modou','xiaohe','huazhi','mengdie']
const fields=(value,names)=>value&&Object.getPrototypeOf(value)===Object.prototype&&
  Object.keys(value).length===names.length&&names.every(k=>Object.hasOwn(value,k))
export function petThemes(data){
  const invalid=()=>{throw Error('Unsupported desktop companion theme pack.')}
  if(!fields(data,['format','themes'])||data.format!=='opencot.pets/1'||
    !Array.isArray(data.themes)||data.themes.length!==supported.length)invalid()
  const seen=new Set()
  const rows=data.themes.map(t=>{
    if(!fields(t,['name','accent','id'])||!supported.includes(t.id)||seen.has(t.id)||
      typeof t.name!=='string'||!/^[\p{L}\p{N}]{1,12}$/u.test(t.name)||
      typeof t.accent!=='string'||!/^#[0-9a-f]{6}$/i.test(t.accent))invalid()
    seen.add(t.id)
    return {id:t.id,name:t.name,accent:t.accent.toUpperCase()}
  })
  return supported.map(id=>rows.find(t=>t.id===id)||invalid())
}
