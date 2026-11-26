import {test} from 'node:test'
import assert from 'node:assert/strict'
import {receiverFilter, batteryLabel, vendorCollections} from './device.ts'

test('only the candidate receiver and vendor collections are inspected', () => {
  assert.deepEqual(receiverFilter, {vendorId: 0x3554, productId: 0xfa09})
  assert.deepEqual(vendorCollections([{usagePage: 1}, {usagePage: 0xff00}]), [{usagePage: 0xff00}])
})
test('unknown, stale and zero battery stay distinct', () => {
  assert.equal(batteryLabel(null), 'Unavailable')
  assert.equal(batteryLabel({percent: 0, stale: false}), '0%')
  assert.equal(batteryLabel({percent: 55, stale: true}), '55% · Stale')
  assert.equal(batteryLabel({percent: 255, stale: false}), 'Unavailable')
})

test('battery query uses a checksummed WebHID body', async () => {
  const {batteryRequest, parseBatteryReport} = await import('./device.ts')
  assert.deepEqual(Array.from(batteryRequest()), [0x4a, 1, ...Array(16).fill(0), 0x5e])
  const body = Uint8Array.from([0xca, 1, 0, 2, 67, 0x10, ...Array(12).fill(0), 0])
  body[18] = (0x13 + body.reduce((sum, byte) => sum + byte, 0)) & 255
  assert.deepEqual(parseBatteryReport(0x13, new DataView(body.buffer)), {percent: 67, charging: true})
  body[4] = 255
  assert.equal(parseBatteryReport(0x13, new DataView(body.buffer)), null)
})

test('battery notifications accept zero and ignore link events', async () => {
  const {parseBatteryReport} = await import('./device.ts')
  const bytes = Uint8Array.from([0x0a, 1, 0, 3, 5, 0, 1, ...Array(12).fill(0)])
  const seal = () => {
    bytes[18] = (0x13 + bytes.subarray(0, 18).reduce((sum, byte) => sum + byte, 0)) & 255
    return new DataView(bytes.buffer)
  }
  assert.deepEqual(parseBatteryReport(0x13, seal()), {percent: 0, charging: false})
  bytes[4] = 2
  assert.equal(parseBatteryReport(0x13, seal()), null)
})

test('wireless settings frames carry layer, length and checksum', async () => {
  const {frame, validConfig} = await import('./settings.ts')
  assert.deepEqual(Array.from(frame(4, 10, 1, 0, Uint8Array.of(5, 6))).slice(0, 6), [4, 10, 1, 2, 5, 6])
  assert.equal(validConfig(new Uint8Array(128)), false)
})

test('text macros encode a directory and paired HID events', async () => {
  const {appendTextMacro} = await import('./settings.ts')
  const first = appendTextMacro(new Uint8Array(512), 'A', 'b')
  assert.equal(first.id, 0)
  assert.deepEqual(Array.from(first.bytes.slice(0, 15)), [4, 0, 11, 0, 2, 65, 0, 0, 0, 25, 5, 128, 0, 25, 5])
  const second = appendTextMacro(first.bytes, 'B', 'c')
  assert.equal(second.id, 1)
  assert.deepEqual(second.bytes.slice(8, 19), first.bytes.slice(4, 15))
})

test('USB-C frames preserve the feature report layout', async () => {
  const {wiredFrame} = await import('./settings.ts')
  const packet = wiredFrame(0x83, 1, 0, 512)
  assert.equal(packet.length, 519)
  assert.deepEqual(Array.from(packet.slice(0, 7)), [0x83, 1, 0, 1, 0, 0, 2])
})

test('static palette patching updates RGB at effect offset and preserves tail', async () => {
  const {patchPaletteColor} = await import('./settings.ts')
  const base = new Uint8Array(490)
  const tail = Uint8Array.from({length: 22}, (_, i) => i + 1)
  const next = patchPaletteColor(base, 1, '#ff6900', tail)
  assert.equal(next.length, 512)
  assert.deepEqual(Array.from(next.slice(21, 24)), [0xff, 0x69, 0x00])
  assert.deepEqual(Array.from(next.slice(490)), Array.from(tail))
})
