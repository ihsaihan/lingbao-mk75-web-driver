export const receiverFilter = {vendorId: 0x3554, productId: 0xfa09}

export function vendorCollections<T extends {usagePage?: number}>(collections: readonly T[]) {
  return collections.filter(collection => (collection.usagePage ?? 0) >= 0xff00)
}

export function batteryLabel(sample: {percent: number; stale: boolean} | null) {
  if (!sample || !Number.isInteger(sample.percent) || sample.percent < 0 || sample.percent > 100) {
    return 'Unavailable'
  }
  return `${sample.percent}%${sample.stale ? ' · Stale' : ''}`
}


export const receiverReport = 0x13

export function batteryRequest() {
  const body = new Uint8Array(19)
  body[0] = 0x4a
  body[1] = 1
  body[18] = receiverReport + body[0] + body[1]
  return body
}

export function parseBatteryReport(id: number, body: DataView) {
  if (id !== receiverReport || body.byteLength !== 19) return null
  let checksum = id
  for (let index = 0; index < 18; index++) checksum += body.getUint8(index)
  if ((checksum & 255) !== body.getUint8(18)) return null

  const command = body.getUint8(0)
  const length = body.getUint8(3) & 15
  if (body.getUint8(1) !== 1 || body.getUint8(2) !== 0) return null
  const offset = (command & 127) === 0x4a && length === 2 ? 4
    : command === 0x0a && length >= 3 && length <= 14 && body.getUint8(4) === 5 ? 5
    : null
  if (offset === null) return null
  const percent = body.getUint8(offset)
  if (percent > 100) return null
  return {percent, charging: body.getUint8(offset + 1) === 0x10}
}
