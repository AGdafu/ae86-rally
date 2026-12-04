import fs from 'node:fs/promises'
import path from 'node:path'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

globalThis.ProgressEvent ??= class ProgressEvent {}
globalThis.self ??= globalThis

const input = path.resolve(process.argv[2])
const bytes = await fs.readFile(input)
const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
const gltf = await new Promise((resolve, reject) => {
  new GLTFLoader().parse(arrayBuffer, path.dirname(input), resolve, reject)
})

gltf.scene.updateMatrixWorld(true)
const bounds = new THREE.Box3()
const size = new THREE.Vector3()
const center = new THREE.Vector3()
const rows = []
gltf.scene.traverse((object) => {
  if (!object.isMesh || !object.geometry) return
  bounds.setFromObject(object)
  bounds.getSize(size)
  bounds.getCenter(center)
  const materials = (Array.isArray(object.material) ? object.material : [object.material])
    .filter(Boolean)
    .map((material) => material.name)
    .join(',')
  rows.push({
    name: object.name,
    materials,
    center: center.toArray().map((value) => Number(value.toFixed(3))),
    size: size.toArray().map((value) => Number(value.toFixed(3))),
  })
})

if (process.argv[3] === '__stats__') {
  const stats = { meshes: rows.length, hiddenLegacyPit: 0, excludedGroundOrFoliage: 0, excludedNonStructural: 0, candidateBoxes: 0, candidateMeshes: 0 }
  for (const row of rows) {
    const role = `${row.name} ${row.materials}`
    if (/Nero_Pit|Rosso_Pit/i.test(row.materials) || /^Cube(?:19[3-7]|200)(?:_|\.|$)/i.test(row.name) || /^Cylinder\.?(?:11[2-9]|12\d|13\d)(?:_|\.|$)/i.test(row.name)) { stats.hiddenLegacyPit += 1; continue }
    if (/Car|flashing light|yellow light/i.test(row.name)) continue
    if (/road|racing kerb|asfalto|cemento|grass|terrain|ground|green[_ ]?tree|wood[_ ]?tree|leaf|foliage|bush|^text(?:\.|_|$)/i.test(role)) { stats.excludedGroundOrFoliage += 1; continue }
    if (!/muro|sbarre|travetti|pilastri|material\.00[37]|plane0?37|barrier|fence|wall|building|grandstand/i.test(role)) { stats.excludedNonStructural += 1; continue }
    const scaled = row.size.map((value) => value * 2)
    if (scaled[0] < .05 || scaled[2] < .05 || scaled[1] < .14) continue
    if ((scaled[0] > 35 && scaled[2] > 35) || Math.max(scaled[0], scaled[2]) > 7.5) stats.candidateMeshes += 1
    else stats.candidateBoxes += 1
  }
  console.log(JSON.stringify(stats, null, 2))
  process.exit(0)
}

const pattern = process.argv[3] ? new RegExp(process.argv[3], 'i') : null
const minimumSpan = Number(process.argv[4] || 0)
const filtered = rows.filter((row) => (!pattern || pattern.test(`${row.name} ${row.materials}`)) && Math.max(...row.size) >= minimumSpan)
console.log(JSON.stringify(filtered, null, 2))
