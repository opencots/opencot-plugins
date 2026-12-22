// SPDX-License-Identifier: MIT
import {createPrivateKey,generateKeyPairSync} from 'node:crypto'
import {existsSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {inspect} from '../lib/plugin-bundle.mjs'
import {signPlugin} from '../lib/sign-plugin.mjs'

const [command,file,key,out='opencot.plugin.json']=process.argv.slice(2)
const read=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\ufeff/,''))
function outside(path){
  let dir=realpathSync(dirname(resolve(path)))
  for(;;){
    if(existsSync(resolve(dir,'.git')))throw Error('Store the author key outside Git working trees.')
    if(dirname(dir)===dir)return
    dir=dirname(dir)
  }
}
if(command==='keygen'&&file){
  outside(file)
  const {privateKey}=generateKeyPairSync('ed25519')
  writeFileSync(file,privateKey.export({format:'pem',type:'pkcs8'}),{flag:'wx',mode:0o600})
  console.log('Keep this key private. Never include it in the repository or package.')
}else if(command==='sign'&&file&&key){
  outside(realpathSync(key))
  const bundle=signPlugin(read(file),createPrivateKey(readFileSync(key)))
  writeFileSync(out,JSON.stringify(bundle,null,2)+'\n',{flag:'wx'})
  console.log(JSON.stringify(inspect(bundle),null,2))
}else if(command==='verify'&&file)console.log(JSON.stringify(inspect(read(file)),null,2))
else throw Error('keygen KEY | sign MANIFEST KEY [NEW_BUNDLE] | verify BUNDLE')
