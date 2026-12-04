import { readFileSync, writeFileSync } from 'node:fs'
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js'

// Bake road-side foliage silhouettes into the existing GLB. Visible meshes
// keep their original colored vertices and triangle indices.
const url = new URL('../dist/assets/stages/countryside.glb', import.meta.url)
const file = readFileSync(url)
const jsonLength = file.readUInt32LE(12)
const gltf = JSON.parse(file.subarray(20, 20 + jsonLength))
const binary = file.subarray(28 + jsonLength)
function attribute(index, ArrayType, width) {
  const a = gltf.accessors[index], view = gltf.bufferViews[a.bufferView]
  return new ArrayType(binary.buffer, binary.byteOffset + (view.byteOffset || 0) + (a.byteOffset || 0), a.count * width)
}
await MeshoptSimplifier.ready
for (const mesh of gltf.meshes) {
  if (!/^(AppleTree[AB]|Oak[AB]|OakFar|Pine|Bush[123])$/.test(mesh.name)) continue
  for (const part of mesh.primitives) {
    const pos = attribute(part.attributes.POSITION, Float32Array, 3)
    const indexType = gltf.accessors[part.indices].componentType === 5123 ? Uint16Array : Uint32Array
    const original = attribute(part.indices, indexType, 1)
    const byPosition = new Map(), representative = [], positions = []
    const welded = Uint32Array.from(original, vertex => {
      const xyz = pos.subarray(vertex * 3, vertex * 3 + 3)
      const key = xyz.join(',')
      if (!byPosition.has(key)) {
        byPosition.set(key, representative.length)
        representative.push(vertex)
        positions.push(...xyz)
      }
      return byPosition.get(key)
    })
    const [reduced] = MeshoptSimplifier.simplify(welded, new Float32Array(positions), 3, Math.floor(original.length / 12) * 3, .035)
    part.extras = { ...part.extras, shadowIndices: Array.from(reduced, i => representative[i]) }
    console.log(mesh.name, original.length / 3, '->', reduced.length / 3)
  }
}
const json = Buffer.from(JSON.stringify(gltf))
const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 0x20)
json.copy(padded)
const header = Buffer.from(file.subarray(0, 20))
header.writeUInt32LE(28 + padded.length + binary.length, 8)
header.writeUInt32LE(padded.length, 12)
writeFileSync(url, Buffer.concat([header, padded, file.subarray(20 + jsonLength)]))
