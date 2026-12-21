// SPDX-License-Identifier: MIT
import { run } from './worker.mjs'
run(async (_config,receive)=>({
  inject:message=>receive(message),
  send:({deliveryId})=>'local-'+deliveryId
}))
