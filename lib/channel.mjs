// Minimal text channel contract. The host supplies identity and routing context.
export const protocol = 'opencot.channel/1-draft'
export const maxFrameBytes = 64 * 1024

function exact(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

export function validId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 256
    && value.trim() === value && value.isWellFormed() && !/[\u0000-\u001f\u007f]/.test(value)
}

function validText(value) {
  return typeof value === 'string' && value.trim().length > 0
    && value.isWellFormed() && Buffer.byteLength(value) <= 16 * 1024
}

export function isInbound(m) {
  return exact(m, ['messageId', 'conversationId', 'conversationKind', 'sender', 'text'])
    && validId(m.messageId) && validId(m.conversationId) && ['dm', 'group'].includes(m.conversationKind)
    && exact(m.sender, ['id']) && validId(m.sender.id) && validText(m.text)
}

export function isSend(frame) {
  return exact(frame, ['type', 'deliveryId', 'message']) && frame.type === 'send'
    && validId(frame.deliveryId) && exact(frame.message, ['conversationId', 'text'])
    && validId(frame.message.conversationId) && validText(frame.message.text)
}

// Both scoping parameters come from the host, never from an adapter.
export function inboxKey(instanceId, bindingId, message) {
  if (!validId(instanceId) || !validId(bindingId) || !isInbound(message)) {
    throw new TypeError('Invalid channel scope or message')
  }
  return JSON.stringify([instanceId, bindingId, message.conversationKind,
    message.conversationId, message.messageId])
}

// The injection frame exists only in the offline test peer.
export function isInjection(frame) {
  return exact(frame, ['type', 'message']) && frame.type === 'inject' && isInbound(frame.message)
}

export function isChannelFrame(frame) {
  switch (frame?.type) {
    case 'ready':
      return exact(frame, ['type', 'protocol']) && frame.protocol === protocol
    case 'message':
      return exact(frame, ['type', 'message']) && isInbound(frame.message)
    case 'delivered':
      return exact(frame, ['type', 'deliveryId', 'receiptId'])
        && validId(frame.deliveryId) && validId(frame.receiptId)
    case 'error':
      return exact(frame, ['type', 'code'])
        && ['invalid_frame', 'frame_too_large', 'delivery_conflict', 'capacity'].includes(frame.code)
    default:
      return false
  }
}
