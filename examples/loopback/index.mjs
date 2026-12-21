import { createHash } from 'node:crypto'
import { isInjection, isSend, maxFrameBytes, protocol } from '../../lib/channel.mjs'
import { readFrames, writeFrame } from '../../lib/ndjson.mjs'

// Receipts last only until EOF. A production adapter needs durable platform receipts.
const deliveries = new Map()
function handle(frame) {
  if (isInjection(frame)) {
    const reply = { type: 'message', message: frame.message }
    // Switching from "inject" to "message" can grow a full frame by one byte.
    if (Buffer.byteLength(JSON.stringify(reply)) > maxFrameBytes) {
      return { type: 'error', code: 'frame_too_large' }
    }
    return reply
  }
  if (!isSend(frame)) return { type: 'error', code: 'invalid_frame' }

  const { deliveryId, message } = frame
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([message.conversationId, message.text])).digest('hex')
  const previous = deliveries.get(deliveryId)
  if (previous) {
    if (previous.fingerprint !== fingerprint) return { type: 'error', code: 'delivery_conflict' }
    return previous.receipt
  }
  if (deliveries.size >= 1024) return { type: 'error', code: 'capacity' }
  const receipt = { type: 'delivered', deliveryId, receiptId: 'local-' + (deliveries.size + 1) }
  deliveries.set(deliveryId, { fingerprint, receipt })
  return receipt
}

await writeFrame(process.stdout, { type: 'ready', protocol })
for await (const { frame, error } of readFrames(process.stdin)) {
  await writeFrame(process.stdout, error ? { type: 'error', code: error } : handle(frame))
}
