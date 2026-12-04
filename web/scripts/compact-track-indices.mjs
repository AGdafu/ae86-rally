// Lossless conversion for this track's packed uint32 index buffer only.
// All indices and every non-index buffer are verified before writing output.
import fs from 'node:fs'
import assert from 'node:assert/strict'
const [input, output] = process.argv.slice(2)
const bytes = fs.readFileSync(input)
assert.equal(bytes.readUInt32LE(0), 0x46546c67)
const jsonLength = bytes.readUInt32LE(12)
const doc = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString())
const binary = bytes.subarray(28 + jsonLength)
const indexView = doc.bufferViews[0]
assert.equal(indexView.target, 34963)
assert.equal(indexView.byteOffset || 0, 0)
assert.ok(!indexView.byteStride)
const indices = doc.accessors.filter(a => a.bufferView === 0)
assert.ok(indices.length)
assert.ok(indices.every(a => a.type === 'SCALAR' && a.componentType === 5125 && !a.sparse))
const packed = Buffer.alloc(indexView.byteLength / 2)
for (let oldOffset = 0; oldOffset < indexView.byteLength; oldOffset += 4) {
  const value = binary.readUInt32LE(oldOffset)
  assert.ok(value <= 65535, `Index ${value} cannot fit uint16`)
  packed.writeUInt16LE(value, oldOffset / 2)
  assert.equal(packed.readUInt16LE(oldOffset / 2), value)
}
const oldLength = indexView.byteLength
const padding = (4 - packed.length % 4) % 4
const saved = oldLength - packed.length - padding
const newBinary = Buffer.concat([packed, Buffer.alloc(padding), binary.subarray(oldLength)])
assert.ok(newBinary.subarray(packed.length + padding).equals(binary.subarray(oldLength)))
for (const a of indices) { a.componentType = 5123; if (a.byteOffset) a.byteOffset /= 2 }
indexView.byteLength = packed.length
for (const v of doc.bufferViews.slice(1)) v.byteOffset -= saved
doc.buffers[0].byteLength -= saved
const json = Buffer.from(JSON.stringify(doc))
const jsonPadded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32)
json.copy(jsonPadded)
const header = Buffer.alloc(20)
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4)
header.writeUInt32LE(28 + jsonPadded.length + newBinary.length, 8)
header.writeUInt32LE(jsonPadded.length, 12); header.writeUInt32LE(0x4e4f534a, 16)
const binHeader = Buffer.alloc(8)
binHeader.writeUInt32LE(newBinary.length, 0); binHeader.writeUInt32LE(0x004e4942, 4)
const result = Buffer.concat([header, jsonPadded, binHeader, newBinary])
assert.equal(result.length, result.readUInt32LE(8))
assert.ok(result.length < 26214400)
fs.writeFileSync(output, result)
console.log(JSON.stringify({ originalBytes: bytes.length, publishedBytes: result.length, verifiedIndices: oldLength / 4, unchangedOtherBuffers: true }))
