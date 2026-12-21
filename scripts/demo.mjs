import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { inboxKey, isChannelFrame } from '../lib/channel.mjs'
import { readFrames, writeFrame } from '../lib/ndjson.mjs'

// Launch only the bundled example. Never execute an entry read from the catalog.
const entry = fileURLToPath(new URL('../examples/loopback/index.mjs', import.meta.url))
const peer = spawn(process.execPath, [entry], {
  env: {}, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'], timeout: 10000
})
const closed = once(peer, 'close')
const frames = readFrames(peer.stdout)
async function expect(type) {
  const { value } = await frames.next()
  if (!isChannelFrame(value?.frame) || value.frame.type !== type) {
    throw new Error('Unexpected response, expected ' + type)
  }
  return value.frame
}

try {
  const { protocol } = await expect('ready')
  console.log('Ready · ' + protocol)
  const message = {
    conversationId: 'room-1', conversationKind: 'dm', messageId: 'event-1',
    sender: { id: 'demo-user' }, text: '你好，OpenCoT 👋'
  }
  const seen = new Set()
  for (let i = 0; i < 2; i++) {
    await writeFrame(peer.stdin, { type: 'inject', message })
    const inbound = (await expect('message')).message
    const key = inboxKey('local-demo', 'binding-1', inbound)
    if (seen.has(key)) {
      console.log('Duplicate ignored · ' + inbound.messageId)
      continue
    }
    seen.add(key)
    console.log('Received · ' + inbound.text)
    const deliveryId = 'reply-1'
    await writeFrame(peer.stdin, { type: 'send', deliveryId,
      message: { conversationId: inbound.conversationId, text: '收到你的消息' } })
    const result = await expect('delivered')
    if (result.deliveryId !== deliveryId) throw new Error('Unmatched receipt')
    console.log('Delivered · ' + result.receiptId)
  }
  peer.stdin.end()
  if (!(await frames.next()).done || (await closed)[0] !== 0) throw new Error('Unexpected exit')
} finally {
  if (peer.exitCode === null && !peer.signalCode) peer.kill()
}
