import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { Readable } from 'node:stream'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { inboxKey, isChannelFrame, isSend, protocol, maxFrameBytes } from '../lib/channel.mjs'
import { readFrames } from '../lib/ndjson.mjs'

const message = {
  messageId: '17', conversationId: 'alpha', conversationKind: 'dm',
  sender: { id: 'user-a' }, text: '你好 👋\nsecond line'
}
const inject = { type: 'inject', message }
const send = { type: 'send', deliveryId: 'reply-17', message: { conversationId: 'alpha', text: 'ok' } }
const line = data => JSON.stringify(data) + '\n'
const invalid = { type: 'error', code: 'invalid_frame' }
const oversized = { type: 'error', code: 'frame_too_large' }

function run(input) {
  const entry = fileURLToPath(new URL('../examples/loopback/index.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [entry], { input, encoding: 'utf8', env: {},
    timeout: 10000, windowsHide: true })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stderr, '')
  const frames = result.stdout.trimEnd().split('\n').map(row => JSON.parse(row))
  assert.ok(frames.every(isChannelFrame))
  assert.deepEqual(frames.shift(), { type: 'ready', protocol })
  return frames
}

test('wire example round-trips multilingual text without echoing a reply as a new event', () => {
  const [event, receipt, ...rest] = run(line(inject) + line(send))
  assert.deepEqual(event, { type: 'message', message })
  assert.equal(receipt.deliveryId, send.deliveryId)
  assert.equal(receipt.type, 'delivered')
  assert.deepEqual(rest, [])
})

test('retry keeps its receipt, changing content or destination is a conflict', () => {
  const change = patch => ({ ...send, message: { ...send.message, ...patch } })
  const frames = run([send, send, change({ text: 'changed' }), change({ conversationId: 'beta' }),
    { ...send, deliveryId: 'reply-18' }].map(line).join(''))
  assert.deepEqual(frames[0], frames[1])
  assert.deepEqual(frames[2], { type: 'error', code: 'delivery_conflict' })
  assert.deepEqual(frames[3], frames[2])
  assert.notEqual(frames[0].receiptId, frames[4].receiptId)
})

test('only identical events in one conversation, instance and binding share a key', () => {
  const key = (m = message, instance = 'i', binding = 'b') => inboxKey(instance, binding, m)
  const same = { ...message, text: 'message text is not an ID' }
  assert.equal(key(same), key())
  const keys = [key(), key({ ...message, conversationId: 'beta' }),
    key({ ...message, conversationKind: 'group' }), key({ ...message, messageId: '18' }),
    key(message, 'j'), key(message, 'i', 'c'), key(message, 'i:x', 'b'), key(message, 'i', 'x:b')]
  assert.equal(new Set(keys).size, keys.length)
  assert.throws(() => key(message, ''), TypeError)
})

test('privilege claims, hidden routing data and malformed input are rejected', () => {
  const bad = [{ ...message, sender: { id: 'u', isOwner: true } }, { ...message, sessionId: 'main' },
    { ...message, messageId: 17 }, { ...message, conversationId: 'a\nb' },
    { ...message, text: ' ' }, { ...message, text: 'x'.repeat(16385) }]
  for (const m of bad) assert.equal(isChannelFrame({ type: 'message', message: m }), false)
  const frames = [...bad.map(m => ({ type: 'inject', message: m })),
    { ...inject, role: 'owner' }, { type: 'approve' }, { ...send, deliveryId: '' }, null]
  assert.deepEqual(run(frames.map(line).join('')), frames.map(() => invalid))
  assert.equal(isSend({ ...send, message: { ...send.message, path: 'unused' } }), false)
  assert.equal(isChannelFrame({ type: 'ready', protocol: 'newer' }), false)
})

test('invalid or oversized frames are discarded and a valid next line survives', () => {
  const input = Buffer.concat([Buffer.from('{"secret":"do not echo"\n'), Buffer.from([0xff, 10]),
    Buffer.alloc(maxFrameBytes + 1, 97), Buffer.from('\n' + line(inject) + JSON.stringify(send))])
  assert.deepEqual(run(input), [invalid, invalid, oversized, { type: 'message', message }, invalid])
})

test('UTF-8 split across chunks, CRLF and exact byte limits', async () => {
  const bytes = Buffer.from(JSON.stringify(inject) + '\r\n')
  const chunks = [...bytes].map(b => Buffer.from([b]))
  chunks.push(Buffer.from('1' + ' '.repeat(maxFrameBytes - 1) + '\n'), Buffer.alloc(maxFrameBytes + 8))
  const result = []
  for await (const entry of readFrames(Readable.from(chunks))) result.push(entry)
  assert.deepEqual(result, [{ frame: inject }, { frame: 1 }, { error: 'frame_too_large' }])
})

test('an injection right on the boundary cannot make the response exceed the limit', () => {
  const event = { type: 'inject', message: { ...message, text: '' } }
  const n = maxFrameBytes - Buffer.byteLength(JSON.stringify(event))
  event.message.text = '\0'.repeat(Math.floor(n / 6)) + 'a'.repeat(n % 6)
  assert.equal(Buffer.byteLength(JSON.stringify(event)), maxFrameBytes)
  assert.deepEqual(run(line(event) + line(inject)), [oversized, { type: 'message', message }])
})

test('full cache keeps prior receipts and refuses new deliveries', () => {
  const all = Array.from({ length: 1025 }, (_, i) => line({ ...send, deliveryId: String(i) }))
  const frames = run(all.join('') + all[0])
  assert.equal(frames.length, 1026)
  assert.deepEqual(frames[1024], { type: 'error', code: 'capacity' })
  assert.deepEqual(frames[1025], frames[0])
})
