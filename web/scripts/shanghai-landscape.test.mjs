import { indexTrack } from '../dist/track-distance.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { SHANGHAI_CONFIG, workshopFrame, distanceToPath, insideWorkshop } from '../dist/shanghai-track.js'
import { campusFootprintsOverlap } from '../dist/shanghai-training-campus.js'
import { shanghaiEnvironment } from '../dist/shanghai-environment.js'
import { createShanghaiLandscape, landscapeGeometry } from '../dist/shanghai-landscape.js'

const source = readFileSync(new URL('../dist/rally.jsx', import.meta.url), 'utf8')
const runtimeCode = source.slice(source.indexOf('const createTrackRuntime = ') + 27, source.indexOf('\nconst SURFACE_TUNING'))
const track = new Function('THREE', 'workshopFrame', 'indexTrack', `return (${runtimeCode.trim()})`)(THREE, workshopFrame, indexTrack)(SHANGHAI_CONFIG)
const env = shanghaiEnvironment(track)
const up = new THREE.Vector3(0, 1, 0)
const point = (f, x, z) => new THREE.Vector3(x, 0, z).applyAxisAngle(up, f.yaw).add(f.origin)
const contains = (p, f) => {
  const local = p.clone().sub(f.frame.origin).applyAxisAngle(up, -f.frame.yaw)
  return Math.abs(local.x) <= f.width / 2 + 1e-5 && Math.abs(local.z) <= f.depth / 2 + 1e-5
}

test('three functional districts occupy separate complete safe plots, not the roadway or garage', () => {
  assert.deepEqual(env.districts.metadata.rejected, [])
  assert.deepEqual(env.districts.footprints.map(f => f.kind), ['district-dynamics-apron', 'district-spectator-garden', 'district-east-operations'])
  for (const f of env.districts.footprints) {
    for (const other of env.footprints) if (other !== f) assert.equal(campusFootprintsOverlap(f, other, 3), false, `${f.kind} against ${other.kind}`)
    for (let x = -f.width / 2; x <= f.width / 2; x += .5) for (let z = -f.depth / 2; z <= f.depth / 2; z += .5) {
      const p = point(f.frame, x, z)
      assert.ok(distanceToPath(p.x, p.z, track.surfaceSamples) > 13)
      assert.ok(distanceToPath(p.x, p.z, track.pitSurfaceSamples, false) > 9)
      assert.equal(insideWorkshop(p.x, p.z, track.workshop), false)
    }
  }
  for (const item of [...env.districts.boxes, ...env.districts.heads, ...env.districts.groundZones]) {
    const frame = { origin: new THREE.Vector3(...item.position), yaw: item.rotation || 0 }, corners = []
    for (const x of [-item.size[0] / 2, item.size[0] / 2]) for (const z of [-item.size[2] / 2, item.size[2] / 2]) corners.push(point(frame, x, z))
    assert.ok(env.districts.footprints.some(f => corners.every(p => contains(p, f))), 'whole prop stays inside reserved plot')
  }
  for (const item of env.districts.cylinders) {
    const circle = Array.from({ length: 32 }, (_, i) => new THREE.Vector3(item.position[0] + Math.cos(i / 32 * Math.PI * 2) * item.radius, 0, item.position[2] + Math.sin(i / 32 * Math.PI * 2) * item.radius))
    assert.ok(env.districts.footprints.some(f => circle.every(p => contains(p, f))))
  }
})

test('perimeter is a watertight connected two-rise earthwork with safe road and fence setbacks', () => {
  const g = landscapeGeometry(env.landscape), p = g.attributes.position, n = g.attributes.normal
  assert.equal(env.landscape.metadata.profiles.length, 7)
  assert.equal(p.count, env.landscape.metadata.ringCount * 7)
  for (let i = 0; i < p.count; i++) {
    assert.ok(n.getY(i) > .95, 'up-facing gradual slopes, not vertical walls')
    assert.ok(distanceToPath(p.getX(i), p.getZ(i), track.surfaceSamples) > 9.8)
    assert.ok(distanceToPath(p.getX(i), p.getZ(i), track.pitSurfaceSamples, false) > 9.8)
    assert.ok(Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i))) < 330, 'outer banks remain on the world terrain')
  }
  const edgeCounts = new Map()
  for (let i = 0; i < g.index.count; i += 3) {
    const tri = [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)]
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3], key = [Math.min(a, b), Math.max(a, b)].join(':')
      edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1)
    }
  }
  const ring = env.landscape.metadata.ringCount
  for (const [edge, count] of edgeCounts) {
    assert.ok(count === 1 || count === 2, 'no overlapping internal faces')
    if (count === 1) {
      const [a, b] = edge.split(':').map(Number)
      assert.ok((a < ring && b < ring) || (a >= 6 * ring && b >= 6 * ring), 'only inner and outer perimeter edges may be open; no lateral seam')
    }
  }
  g.dispose()
})

test('woodland rooms have full-round coverage and upright crowns, all beyond barriers and venues', () => {
  const coverage = new Array(12).fill(0)
  for (const tree of env.landscape.trees) {
    const angle = (Math.atan2(tree.z, tree.x) + Math.PI * 2) % (Math.PI * 2)
    coverage[Math.floor(angle / (Math.PI * 2) * 12)]++
    assert.ok(distanceToPath(tree.x, tree.z, track.surfaceSamples) - tree.radius > 24)
    assert.ok(distanceToPath(tree.x, tree.z, track.pitSurfaceSamples, false) - tree.radius > 24)
    const f = { frame: { origin: new THREE.Vector3(tree.x, 0, tree.z), yaw: 0 }, width: tree.radius * 2, depth: tree.radius * 2 }
    for (const other of env.footprints) assert.equal(campusFootprintsOverlap(f, other, 5), false)
    assert.ok(tree.baseHeight > 1.8 && tree.height > 5.8 && tree.height < 8, 'trees sit on the new earthwork at realistic scale')
  }
  assert.ok(coverage.every(n => n >= 4), `all twelve bearings covered: ${coverage}`)
  assert.ok(env.foliage.every(p => p.size[1] / Math.max(p.size[0], p.size[2]) > .5))
  assert.equal(env.foliage.length, env.landscape.trees.length * 3)
  assert.ok(env.landscape.trees.some(t => t.belt === 0) && env.landscape.trees.some(t => t.belt === 1))
})

test('environment remains deterministic and shares low-cost batches without car or road mutation', () => {
  const before = JSON.stringify({ curve: track.curve.points, road: track.surfaceSamples, pit: track.pitSurfaceSamples, workshop: track.workshop })
  const repeated = createShanghaiLandscape(track, env.footprints)
  assert.equal(JSON.stringify(repeated), JSON.stringify(env.landscape))
  assert.equal(JSON.stringify({ curve: track.curve.points, road: track.surfaceSamples, pit: track.pitSurfaceSamples, workshop: track.workshop }), before)
  assert.ok(env.districts.boxes.length <= 260)
  assert.ok(env.architecture.boxes.length <= 850)
  assert.ok(env.boxes.length < 2100)
  assert.ok(env.landscape.trees.length <= 240)
  assert.ok(env.foliage.length <= 720)
  assert.ok(env.landscape.metadata.triangles <= 3000)
  assert.ok(env.districts.boards.length <= 2)
  assert.ok(env.districts.heads.length <= 24)
  const renderer = readFileSync(new URL('../dist/shanghai-scene.jsx', import.meta.url), 'utf8')
  assert.match(renderer, /CampusArchitecture campus=\{data.environment.architecture\}/)
  assert.doesNotMatch(renderer, /<pointLight|<spotLight|<directionalLight|<Environment|<Reflector/)
})
