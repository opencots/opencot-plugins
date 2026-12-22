// SPDX-License-Identifier: MIT
import {createPublicKey,sign} from 'node:crypto'
import {inspect,signedBytes} from './plugin-bundle.mjs'

export function signPlugin(manifest,privateKey){
  if(privateKey?.asymmetricKeyType!=='ed25519'||privateKey.type!=='private')throw Error('Expected an Ed25519 private key')
  const publicKey=createPublicKey(privateKey).export({type:'spki',format:'der'}).toString('base64')
  const signature=sign(null,signedBytes(manifest),privateKey).toString('base64')
  const bundle={manifest,publicKey,signature}
  inspect(bundle)
  return bundle
}
