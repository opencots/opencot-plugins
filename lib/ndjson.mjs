import { once } from 'node:events'
import { maxFrameBytes } from './channel.mjs'

// Discard oversized input up to the next LF without buffering an unbounded line.
// Return errors separately: a frame from the peer must never impersonate a parser error.
export async function* readFrames(stream) {
  const line = Buffer.allocUnsafe(maxFrameBytes)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let overflow = false
  for await (const chunk of stream) {
    let start = 0
    while (start < chunk.length) {
      const lf = chunk.indexOf(10, start)
      const end = lf < 0 ? chunk.length : lf
      if (size + end - start > line.length) overflow = true
      if (!overflow) {
        size += chunk.copy(line, size, start, end)
      }
      if (lf < 0) break
      let result
      if (overflow) {
        result = { error: 'frame_too_large' }
      } else {
        try {
          result = { frame: JSON.parse(decoder.decode(line.subarray(0, size))) }
        } catch {
          result = { error: 'invalid_frame' }
        }
      }
      size = 0
      overflow = false
      start = end + 1
      yield result
    }
  }
  // A truncated final line is never executed.
  if (overflow || size) yield { error: overflow ? 'frame_too_large' : 'invalid_frame' }
}

export async function writeFrame(stream, frame) {
  const line = JSON.stringify(frame)
  if (Buffer.byteLength(line) > maxFrameBytes) throw new RangeError('Frame too large')
  if (!stream.write(line + '\n')) await once(stream, 'drain')
}
