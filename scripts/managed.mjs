// SPDX-License-Identifier: MIT
import {readFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {inspect,sha} from '../lib/plugin-bundle.mjs'

const read=async file=>(await readFile(new URL('../'+file,import.meta.url),'utf8')).replace(/\r\n/g,'\n')
export async function managed(){
  const sdk=await read('lib/channel-sdk.mjs')
  const entry=await read('examples/courier/managed.mjs')
  const manifest=inspect(JSON.parse(await read('examples/courier/opencot.plugin.json')))
  const code=entry.replace("import {createChannel} from '../../lib/channel-sdk.mjs'",()=>sdk)
  if(!code.includes('export function createChannel(')||manifest.id!=='courier'||manifest.kind!=='adapter')
    throw Error('Managed client bundle mismatch')
  return {version:'1.0.0',digest:sha(code),manifest:manifest.digest,data:gzipSync(Buffer.from(code)).toString('base64')}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const {data,...meta}=await managed()
  console.log(JSON.stringify(meta,null,2))
}
