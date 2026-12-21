// SPDX-License-Identifier: MIT
import { run } from './worker.mjs'

export async function search(query,transport=fetch) {
  if(!query.trim()||query.length>240)throw Error('query')
  const lang=/[\u3400-\u9fff]/.test(query)?'zh':'en'
  const sites=[
    ['Wikipedia','https://'+lang+'.wikipedia.org/w/api.php?action=opensearch&limit=5&format=json&search='+encodeURIComponent(query),
      data=>data[1].map((title,i)=>title+' '+data[3][i])],
    ['GitHub','https://api.github.com/search/repositories?per_page=5&q='+encodeURIComponent(query),
      data=>data.items.map(item=>item.full_name+' '+item.html_url)]
  ]
  const responses=await Promise.allSettled(sites.map(async ([site,url,map])=>{
    const r=await transport(url,{signal:AbortSignal.timeout(10000),redirect:'error',headers:{'User-Agent':'OpenCoT-Plugins/1.0 (https://github.com/opencots/opencot-plugins)'}})
    if(!r.ok)throw Error('search')
    return [site,...map(await r.json())].join('\n')
  }))
  const results=responses.filter(x=>x.status==='fulfilled').map(x=>x.value)
  if(!results.length)throw Error('unavailable')
  return results.join('\n\n').slice(0,6000)
}
run(async()=>({tool:search}))
