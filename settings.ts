const reportId = 0x13
const tail = [0, 0, 0, 0, 0, 0, 0x5a, 0xa5]
export function frame(command: number, total: number, index: number, layer: number, data = new Uint8Array()) {
  const body = new Uint8Array(19)
  body.set([command, total, index, (layer << 4) | data.length])
  body.set(data, 4)
  body[18] = body.reduce((sum, byte) => sum + byte, reportId) & 255
  return body
}

export function validConfig(data: Uint8Array) {
  return data.length === 128 && data[56] === 255 && data[57] === 255 && data[126] === 90 && data[127] === 165
}

function exchange(device: HIDDevice, body: Uint8Array<ArrayBuffer>, accept: (packet: Uint8Array) => boolean) {
  return new Promise<void>((resolve, reject) => {
    function finish(error?: unknown) {
      clearTimeout(timer)
      device.removeEventListener('inputreport', receive)
      if (error) reject(error)
      else resolve()
    }
    function receive(event: HIDInputReportEvent) {
      const data = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength)
      if (event.reportId !== reportId || data.length !== 19 || (data[0] & 127) !== body[0]) return
      const checksum = data.subarray(0, 18).reduce((sum, byte) => sum + byte, reportId) & 255
      if (checksum !== data[18]) return
      try {
        if (data[1] & 128) throw new Error('The keyboard rejected the command.')
        if (accept(data)) finish()
      } catch (error) {
        finish(error)
      }
    }
    const timer = setTimeout(() => finish(new Error('Receiver timed out. Wake the keyboard and read again.')), 5000)
    device.addEventListener('inputreport', receive)
    device.sendReport(reportId, body).catch(finish)
  })
}

export async function readBlock(device: HIDDevice, command: number, layer = 0) {
  if (isWired(device)) {
    const [request, , size] = commandPairs[command]
    return wiredRead(device, request, command === 0x41 ? layer : 0, command === 0x43 ? layer : 0, size)
  }
  const bytes: number[] = []
  let index = 0
  let total = 0
  await exchange(device, frame(command, 1, 0, layer), packet => {
    if (index === 0) total = packet[1]
    const length = packet[3] & 15
    if (!total || total > 37 || packet[1] !== total || packet[2] !== index || length > 14) {
      throw new Error('Receiver returned an invalid packet sequence.')
    }
    bytes.push(...packet.subarray(4, 4 + length))
    return ++index === total
  })
  return Uint8Array.from(bytes)
}

async function writeBlock(device: HIDDevice, command: number, layer: number, bytes: Uint8Array) {
  if (isWired(device)) {
    const [, request] = commandPairs[({1: 0x41, 2: 0x42, 3: 0x43, 4: 0x44, 9: 0x49} as Record<number, number>)[command]]
    await pause(20)
    await device.sendFeatureReport(6, wiredFrame(request, command === 1 ? layer : 0, command === 3 ? layer : 0, bytes.length, bytes))
    return
  }
  const count = Math.ceil(bytes.length / 14)
  for (let index = 0; index < count; index++) {
    const chunk = bytes.slice(index * 14, (index + 1) * 14)
    await exchange(device, frame(command, count, index, layer, chunk), packet => packet[2] === index)
    await new Promise(resolve => setTimeout(resolve, 15))
  }
}

export async function readConfig(device: HIDDevice) {
  const bytes = await readBlock(device, 0x44)
  if (!validConfig(bytes)) throw new Error('Configuration markers are missing. Wake the keyboard and read again.')
  if (isWired(device) && bytes[14] !== 0) throw new Error("Switch the keyboard to wired mode.")
  return bytes
}

export async function applyConfig(device: HIDDevice, changes: Record<number, number>) {
  const config = await readConfig(device)
  for (const [offset, value] of Object.entries(changes)) config[Number(offset)] = value
  await writeBlock(device, 4, 0, config)
  const result = await readConfig(device)
  if (Object.entries(changes).some(([offset, value]) => result[Number(offset)] !== value)) {
    throw new Error('The receiver reported different values after Apply.')
  }
  return result
}

export async function remap(device: HIDDevice, layer: number, cell: number, usage: number) {
  if (![0, 1].includes(layer) || !Number.isInteger(cell) || cell < 0 || cell >= 126 ||
    !Number.isInteger(usage) || usage < 4 || usage > 115) throw new Error('Invalid key assignment.')
  return assignCell(device, layer, cell, Uint8Array.of(0, 0, 0, usage))
}

export async function bindMacro(device: HIDDevice, layer: number, cell: number, id: number) {
  if (![0, 1].includes(layer) || !Number.isInteger(cell) || cell < 0 || cell >= 126 || !Number.isInteger(id) || id < 0 || id > 255) {
    throw new Error("Invalid macro assignment.")
  }
  const block = await readBlock(device, 0x43)
  if (block.length !== 512 || id * 4 >= (block[0] | (block[1] << 8))) throw new Error("Macro slot does not exist.")
  return assignCell(device, layer, cell, Uint8Array.of(3, 1, 1, id))
}

async function assignCell(device: HIDDevice, layer: number, cell: number, value: Uint8Array) {
  const map = await readBlock(device, 0x41, layer)
  if (map.length !== (isWired(device) ? 512 : 504) || map[cell * 4] !== 0 || map[cell * 4 + 3] === 0) {
    throw new Error('Select an existing standard key cell.')
  }
  const sector = isWired(device) ? map.slice() : Uint8Array.from([...map, ...tail])
  sector.set(value, cell * 4)
  await writeBlock(device, 1, layer, sector)
  const result = await readBlock(device, 0x41, layer)
  if (result.length !== map.length || result.some((byte, index) => byte !== sector[index])) {
    throw new Error('The keymap differs after Apply.')
  }
}

export function appendTextMacro(block: Uint8Array, name: string, text: string) {
  if (block.length !== 512 || !/^[a-z]{1,32}$/i.test(text) || name.length < 1 || name.length > 24) {
    throw new Error('Use a name up to 24 characters and 1–32 letters.')
  }
  const output = new Uint8Array(512)
  const source = new DataView(block.buffer, block.byteOffset, block.length)
  const target = new DataView(output.buffer)
  const directorySize = source.getUint16(0, true)
  if (directorySize % 4 || directorySize > 508 || (!directorySize && block.some(Boolean))) {
    throw new Error('This macro store cannot be extended in one sector.')
  }
  let next = directorySize + 4
  for (let entry = 0; entry < directorySize; entry += 4) {
    const offset = source.getUint16(entry, true)
    const length = source.getUint16(entry + 2, true)
    if (offset < directorySize || !length || offset + length > 512 || next + length > 512) {
      throw new Error('Existing macros extend beyond this sector.')
    }
    target.setUint16(entry, next, true)
    target.setUint16(entry + 2, length, true)
    output.set(block.subarray(offset, offset + length), next)
    next += length
  }
  const length = 1 + name.length * 2 + text.length * 8
  if (next + length > 512) throw new Error('The first macro sector is full.')
  target.setUint16(directorySize, next, true)
  target.setUint16(directorySize + 2, length, true)
  output[next++] = name.length * 2
  for (let i = 0; i < name.length; i++, next += 2) target.setUint16(next, name.charCodeAt(i), true)
  for (const letter of text.toLowerCase()) {
    const usage = letter.charCodeAt(0) - 93
    output.set([0, 0, 25, usage, 128, 0, 25, usage], next)
    next += 8
  }
  return {bytes: output, id: directorySize / 4}
}

export async function saveTextMacro(device: HIDDevice, name: string, text: string) {
  await readConfig(device)
  const block = await readBlock(device, 0x43)
  const {bytes, id} = appendTextMacro(block, name, text)
  await writeBlock(device, 3, 0, bytes)
  const result = await readBlock(device, 0x43)
  if (result.length !== bytes.length || result.some((byte, index) => byte !== bytes[index])) {
    throw new Error('The macro sector differs after Apply.')
  }
  return id
}


export const wiredFilter = {vendorId: 0x258a, productId: 0x010c}
export const isWired = (device: HIDDevice) => device.productId === wiredFilter.productId
const commandPairs: Record<number, [number, number, number]> = {
  0x44: [0x84, 0x04, 128],
  0x41: [0x83, 0x03, 512],
  0x43: [0x85, 0x05, 512],
  0x42: [0x86, 0x06, 512],
  0x49: [0x8a, 0x0a, 512],
}
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export function wiredFrame(command: number, index: number, block: number, length: number, data?: Uint8Array) {
  const body = new Uint8Array(519)
  body.set([command, index, 0, 1, block, length & 255, length >> 8])
  if (data) body.set(data, 7)
  return body
}

async function wiredRead(device: HIDDevice, request: number, index: number, block: number, size: number) {
  await pause(20)
  await device.sendFeatureReport(6, wiredFrame(request, index, block, size))
  await pause(20)
  const raw = await device.receiveFeatureReport(6)
  const view = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
  const reply = view[0] === 6 ? view.subarray(1) : view
  if (reply.length < size + 7 || reply[0] !== request || reply[1] !== index || reply[4] !== block ||
      (reply[5] | (reply[6] << 8)) !== size) throw new Error('Unexpected USB-C feature reply.')
  return reply.slice(7, 7 + size)
}

export async function inspectWired(device: HIDDevice) {
  return wiredRead(device, 0x84, 0, 0, 128)
}

const paletteTailKey = 'mk75-studio:palette-tail'

export function patchPaletteColor(palette: Uint8Array, effect: number, hex: string, tail?: Uint8Array): Uint8Array {
  if (!Number.isInteger(effect) || effect < 1 || effect > 18 || !/^#[0-9a-f]{6}$/i.test(hex)) {
    throw new Error('Select a valid lighting effect and hex color.')
  }
  let output: Uint8Array
  if (palette.length === 512) {
    output = palette.slice()
  } else if (palette.length === 490 && tail?.length === 22) {
    output = Uint8Array.from([...palette, ...tail])
  } else {
    throw new Error('Connect via USB-C once to initialize custom palette colors.')
  }
  const base = effect * 21
  output[base] = parseInt(hex.slice(1, 3), 16)
  output[base + 1] = parseInt(hex.slice(3, 5), 16)
  output[base + 2] = parseInt(hex.slice(5, 7), 16)
  return output
}

function readStoredPaletteTail(): Uint8Array | undefined {
  try {
    const raw = localStorage.getItem(paletteTailKey)
    if (!raw) return undefined
    const arr = JSON.parse(raw)
    if (Array.isArray(arr) && arr.length === 22) return Uint8Array.from(arr)
  } catch {
    // Ignore storage errors
  }
  return undefined
}

export async function applyStaticColor(device: HIDDevice, effect: number, hex: string) {
  const config = await readConfig(device)
  const pal = await readBlock(device, 0x49)
  let tail = readStoredPaletteTail()
  if (pal.length === 512) {
    try {
      localStorage.setItem(paletteTailKey, JSON.stringify(Array.from(pal.slice(490))))
    } catch {
      // Ignore storage errors
    }
  } else if (pal.length === 490 && !tail) {
    const psd = await readBlock(device, 0x05)
    if (psd.length === 25) {
      tail = Uint8Array.from([...psd.subarray(7, 25), 0x00, 0x10, 0x00, 0x00])
      try {
        localStorage.setItem(paletteTailKey, JSON.stringify(Array.from(tail)))
      } catch {
        // Ignore storage errors
      }
    }
  }
  const nextPal = patchPaletteColor(pal, effect, hex, tail)
  await writeBlock(device, 9, 0, nextPal)
  await pause(150)
  const check = await readBlock(device, 0x49)
  const base = effect * 21
  if (
    check.length < base + 3 ||
    check[base] !== nextPal[base] ||
    check[base + 1] !== nextPal[base + 1] ||
    check[base + 2] !== nextPal[base + 2]
  ) {
    throw new Error('Static color readback differs.')
  }
  const updates: Record<number, number> = {
    9: 0,
    10: effect,
    [57 + 2 * effect]: config[57 + 2 * effect] & 0xf0,
  }
  if (config[5] !== 0) updates[8] = config[8] & 0xf0
  return applyConfig(device, updates)
}

