// SPDX-License-Identifier: MIT
// CI entry point: direct invocation of a locally installed Agent CLI only.
import {execFileSync} from 'node:child_process'
import {isAbsolute,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

export function grade(report,id,min=3){
  if(report?.suite!=='text-v1'||report.id!==id||report.total!==3||!Array.isArray(report.results)||
    report.results.length!==3||!Number.isInteger(min)||min<0||min>3)throw Error('Unexpected benchmark report')
  const rows=report.results.map(({key,status,ms},i)=>{
    if(key!==['sort','extract','boundary'][i]||!['passed','mismatch','format','error'].includes(status)||
      !Number.isSafeInteger(ms)||ms<0)throw Error('Unexpected case result')
    return {key,status,ms}
  })
  const passed=rows.filter(r=>r.status==='passed').length
  if(passed!==report.passed)throw Error('Inconsistent result')
  return {suite:report.suite,id,passed,minimum:min,accepted:passed>=min&&rows.every(r=>r.status!=='error'),results:rows}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [cli,id,min,confirm,...extra]=process.argv.slice(2)
  if(!cli||!isAbsolute(cli)||!cli.endsWith('cli.mjs')||!/^[a-z][a-z0-9-]{1,39}$/.test(id||'')||
    !/^[0-3]$/.test(min||'')||confirm!=='--confirm'||extra.length)
    throw Error('Usage: node scripts/evaluate.mjs ABSOLUTE_AGENT_CLI_PATH ENGINE_ID MIN_PASSES --confirm')
  const out=execFileSync(process.execPath,[cli,'runtime','evaluate',id,'--confirm','--json'],
    {windowsHide:true,timeout:360000,maxBuffer:64000,encoding:'utf8',stdio:['ignore','pipe','ignore']})
  const result=grade(JSON.parse(out),id,Number(min))
  console.log(JSON.stringify(result))
  if(!result.accepted)process.exitCode=1
}
