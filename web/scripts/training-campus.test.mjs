import { indexTrack } from '../dist/track-distance.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { shanghaiEnvironment } from '../dist/shanghai-environment.js'
import { createTrainingCampus, campusFootprintsOverlap } from '../dist/shanghai-training-campus.js'
import { SHANGHAI_CONFIG, workshopFrame, distanceToPath, insideWorkshop } from '../dist/shanghai-track.js'

const source = readFileSync(new URL('../dist/rally.jsx', import.meta.url), 'utf8')
const code = source.slice(source.indexOf('const createTrackRuntime = ') + 27, source.indexOf('\nconst SURFACE_TUNING'))
const track = new Function('THREE', 'workshopFrame', 'indexTrack', `return (${code.trim()})`)(THREE, workshopFrame, indexTrack)(SHANGHAI_CONFIG)
// The integrated environment may already contain this module's parcels.
const existing = shanghaiEnvironment(track).footprints.filter(f => !f.kind.startsWith('campus-'))
const campus = createTrainingCampus(track, existing)
const up = new THREE.Vector3(0, 1, 0)
const point = (frame, x, z) => new THREE.Vector3(x, 0, z).applyAxisAngle(up, frame.yaw).add(frame.origin)

test('complete campus parcels keep the racing lane, pit lane and workshop clear', () => {
  assert.deepEqual(campus.metadata.rejected, [])
  assert.equal(campus.footprints.length, 8)
  for (const f of campus.footprints) {
    const nx = Math.ceil(f.width / .5), nz = Math.ceil(f.depth / .5)
    for (let ix = 0; ix <= nx; ix++) for (let iz = 0; iz <= nz; iz++) {
      const p = point(f.frame, -f.width / 2 + f.width * ix / nx, -f.depth / 2 + f.depth * iz / nz)
      assert.ok(distanceToPath(p.x, p.z, track.surfaceSamples) > 8, f.kind + ' main-line clearance')
      assert.ok(distanceToPath(p.x, p.z, track.pitSurfaceSamples, false) > 6.5, f.kind + ' pit clearance')
      assert.equal(insideWorkshop(p.x, p.z, track.workshop), false, f.kind + ' workshop clearance')
    }
  }
})

test('all scenery belongs to nonoverlapping reserved parcels and respects existing stands and paddock', () => {
  for (const [i, f] of campus.footprints.entries()) {
    for (const other of [...existing, ...campus.footprints.slice(i + 1)]) {
      assert.equal(campusFootprintsOverlap(f, other), false, `${f.kind} overlaps ${other.kind}`)
    }
  }
  const contains = (p, f) => {
    const local = p.clone().sub(f.frame.origin).applyAxisAngle(up, -f.frame.yaw)
    return Math.abs(local.x) <= f.width / 2 + 1e-6 && Math.abs(local.z) <= f.depth / 2 + 1e-6
  }
  for (const [i, b] of [...campus.boxes, ...campus.groundZones].entries()) {
    const corners = []
    for (const x of [-b.size[0] / 2, b.size[0] / 2]) for (const z of [-b.size[2] / 2, b.size[2] / 2]) {
      corners.push(point({ origin: new THREE.Vector3(...b.position), yaw: b.rotation }, x, z))
    }
    assert.ok(campus.footprints.some(f => corners.every(p => contains(p, f))), 'box ' + i + ' stays inside its reserved parcel')
  }
  for (const cylinder of campus.cylinders) {
    const corners = []
    for (let i = 0; i < 16; i++) corners.push(new THREE.Vector3(...cylinder.position).add(new THREE.Vector3(Math.cos(i * Math.PI / 8) * cylinder.radius, 0, Math.sin(i * Math.PI / 8) * cylinder.radius)))
    assert.ok(campus.footprints.some(f => corners.every(p => contains(p, f))), 'cylinder stays inside its reserved parcel')
  }
})

test('campus is deterministic, bounded, material-ready and leaves input geometry unchanged', () => {
  const before = JSON.stringify({ surface: track.surfaceSamples, pit: track.pitSurfaceSamples, workshop: track.workshop, existing })
  const repeated = createTrainingCampus(track, existing)
  assert.equal(JSON.stringify(repeated), JSON.stringify(campus))
  assert.equal(JSON.stringify({ surface: track.surfaceSamples, pit: track.pitSurfaceSamples, workshop: track.workshop, existing }), before)
  assert.ok(campus.boxes.length >= 400 && campus.boxes.length < 900)
  assert.ok(campus.boards.length <= 6)
  assert.equal(campus.groundZones.length, campus.footprints.length)
  for (const b of [...campus.boxes, ...campus.groundZones]) {
    assert.ok([...b.position, ...b.size, b.rotation].every(Number.isFinite))
    assert.ok(b.size.every(n => n > 0))
    assert.ok(['metal', 'glass', 'concrete', 'paint'].includes(b.material))
  }
  assert.ok(campus.groundZones.every(g => Math.abs(g.position[1] - .07) < 1e-6))
  assert.ok(campus.metadata.sectors.some(s => s.kind === 'campus-t01-academy'))
  assert.ok(campus.metadata.sectors.some(s => s.kind === 'campus-team-forecourt'))
})

test('parcel collision uses separating axes and rejects crossing rectangles', () => {
  const f = (x, z, yaw, width, depth) => ({ frame: { origin: new THREE.Vector3(x, 0, z), yaw }, width, depth })
  assert.equal(campusFootprintsOverlap(f(0, 0, 0, 20, 2), f(0, 0, 0, 2, 20)), true)
  assert.equal(campusFootprintsOverlap(f(0, 0, 0, 20, 2), f(30, 0, Math.PI / 4, 2, 20)), false)
  assert.equal(campusFootprintsOverlap(f(0, 0, 0, 10, 10), f(10, 0, 0, 10, 10)), true)
})
