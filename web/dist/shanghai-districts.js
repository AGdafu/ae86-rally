import * as THREE from 'three'
import { distanceToPath, insideWorkshop } from './shanghai-track.js'
import { campusFootprintsOverlap } from './shanghai-training-campus.js'

// Purposeful midfield parcels. All surfaces are outside the existing circuit
// barriers; none changes driving surfaces, workshop triggers or car handling.
export function createShanghaiDistricts(track, existing = []) {
  const boxes = [], cylinders = [], groundZones = [], heads = [], boards = [], footprints = []
  const metadata = { rejected: [], visualOnly: true }
  function parcel(kind, x, z, width, depth) {
    const frame = { origin: new THREE.Vector3(x, 0, z), yaw: 0 }, record = { frame, width, depth, kind }
    const nx = Math.ceil(width), nz = Math.ceil(depth)
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const px = x - width / 2 + width * i / nx, pz = z - depth / 2 + depth * j / nz
      if (distanceToPath(px, pz, track.surfaceSamples) < 13 || distanceToPath(px, pz, track.pitSurfaceSamples, false) < 9 || insideWorkshop(px, pz, track.workshop)) {
        metadata.rejected.push(kind); return null
      }
    }
    if ([...existing, ...footprints].some(other => campusFootprintsOverlap(record, other, 3))) { metadata.rejected.push(kind); return null }
    footprints.push(record)
    return frame
  }
  const box = (f, x, y, z, w, h, d, color, material = 'concrete', list = boxes, rotation = 0) => {
    const record = { position: [f.origin.x + x, y, f.origin.z + z], size: [w, h, d], rotation, color, material }
    list.push(record); return record
  }
  const paint = (f, x, z, w, d, color = '#dedac4', rotation = 0) => box(f, x, .125, z, w, .018, d, color, 'paint', boxes, rotation)
  const pavement = (f, w, d, color = '#727c75') => box(f, 0, .07, 0, w, .04, d, color, 'concrete', groundZones)
  const cylinder = (f, x, y, z, radius, height, color) => cylinders.push({ position: [f.origin.x + x, y, f.origin.z + z], radius, height, color })
  const rail = (f, x, z, w, d) => {
    box(f, x, .65, z, w, .1, d, '#637770', 'metal')
    box(f, x, 1.15, z, w, .08, d, '#637770', 'metal')
  }
  const vehicle = (f, x, z, color, long = false) => {
    const length = long ? 6.6 : 4.4
    box(f, x, .7, z, 2.05, .95, length, color, 'metal')
    box(f, x, 1.4, z + (long ? 1.6 : .2), 1.9, .85, 2.3, color, 'metal')
    box(f, x, 1.48, z + (long ? 2.81 : 1.41), 1.65, .6, .07, '#39555c', 'glass')
    if (long) box(f, x, 1.75, z - 1.2, 2.1, 1.9, 3.8, '#a9b5ac', 'metal')
    for (const s of [-1, 1]) for (const q of [-1, 1]) box(f, x + s * 1.04, .42, z + q * length * .32, .25, .75, .75, '#28322f', 'metal')
  }

  const test = parcel('district-dynamics-apron', 94, 22, 62, 38)
  if (test) {
    pavement(test, 62, 38, '#6a746d')
    // The circle, braking lanes and equipment form a single readable test
    // facility. The track-facing boundary stays closed: not a new playable road.
    cylinder(test, -13, .105, 0, 11.4, .02, '#53615d')
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * Math.PI * 2, radius = 10.1
      paint(test, -13 + Math.cos(a) * radius, Math.sin(a) * radius, 1.18, .15, '#d3cfaf', Math.PI / 2 - a)
    }
    for (const x of [4, 10, 16]) {
      paint(test, x, 1, .14, 29)
      for (let z = -11; z <= 13; z += 6) paint(test, x + 2.8, z, 5.6, .2)
    }
    for (let i = 0; i < 7; i++) {
      cylinder(test, 22 + (i % 2 ? 1.8 : -1.8), .42, -7 + i * 3, .22, .62, '#c48445')
      box(test, 22 + (i % 2 ? 1.8 : -1.8), .13, -7 + i * 3, .58, .1, .58, '#4d5148', 'metal')
    }
    box(test, 22, 1.6, -14.2, 12, 3, 5.5, '#a9b6ac')
    box(test, 22, 3.24, -14.2, 13, .28, 6.5, '#ced2bd', 'metal')
    box(test, 22, 2.05, -11.4, 10.8, 1.35, .08, '#35535b', 'glass')
    for (const x of [17, 20.3, 23.6, 27]) box(test, x, 2.05, -11.34, .14, 1.45, .1, '#d5d7c4', 'metal')
    box(test, 22, 4.32, -14.2, 10.2, 1.8, 4.1, '#607b7d', 'metal')
    box(test, 22, 4.43, -12.12, 9.4, 1.15, .08, '#304c53', 'glass')
    box(test, 22, 5.34, -14.2, 11.2, .22, 5.1, '#c9d0c0', 'metal')
    vehicle(test, -27, 9, '#b7c2b2')
    vehicle(test, -27, -6, '#92735b')
    for (const x of [-30.5, 30.5]) rail(test, x, 0, .1, 37)
    for (const z of [-18.5, 18.5]) rail(test, 0, z, 61, .1)
    for (let z = -17; z <= 17; z += 6) for (const x of [-30.5, 30.5]) box(test, x, .65, z, .12, 1.3, .12, '#62726a', 'metal')
    boards.push({ text: 'VEHICLE DYNAMICS / TRAINING', position: [test.origin.x + 22, 3.04, test.origin.z - 11.32], rotation: 0, width: 10.8, height: .32, color: '#d9d4b6' })
  }

  const terrace = parcel('district-spectator-garden', -12, 0, 22, 30)
  if (terrace) {
    pavement(terrace, 22, 30, '#939d89')
    // Three actual stepped levels, not a flattened tree masquerading as a hill.
    for (let row = 0; row < 3; row++) {
      const x = -7 + row * 3, y = 2.4 - row * .7
      box(terrace, x, y / 2, 0, 3, y, 27, '#a4ac98')
      for (const z of [-11, -7.5, -4, 4, 7.5, 11]) {
        box(terrace, x, y + .22, z, 1.3, .18, 2.2, '#7e6e54', 'metal')
        const shirt = ['#5b7378', '#a18d70', '#8d6758'][(row + Math.round(z + 11)) % 3]
        box(terrace, x, y + .6, z, .45, .66, .4, shirt, 'metal')
        box(terrace, x, y + 1.1, z, .34, .38, .34, '#c4a184', 'concrete', heads)
      }
    }
    box(terrace, -4, 5.12, 0, 10.8, .2, 27.5, '#b5c3b2', 'metal')
    for (const z of [-12.5, 0, 12.5]) box(terrace, -9.1, 2.5, z, .22, 5, .22, '#657b73', 'metal')
    for (const z of [-14.4, 14.4]) rail(terrace, 0, z, 21, .12)
    for (const z of [-12, -7, 7, 12]) {
      box(terrace, 8, .7, z, 1.7, 1.2, 2.4, '#798d78')
      box(terrace, 8, 1.33, z, 1.5, .13, 2.2, '#506b48')
    }
    paint(terrace, 4.4, 0, .1, 28, '#c9c9b2')
  }

  const service = parcel('district-east-operations', 198, 34, 30, 55)
  if (service) {
    pavement(service, 30, 55, '#67746a')
    box(service, 6, 3, 0, 14, 5.8, 40, '#a2b1a6')
    box(service, 5.5, 6.1, 0, 16, .3, 42, '#c3cab7', 'metal')
    box(service, -3.6, 4.4, 0, 7, .2, 39, '#71877e', 'metal')
    for (const z of [-16, -8, 0, 8, 16]) {
      box(service, -1.05, 2.6, z, .12, 4.7, 6, '#4e6665', 'metal')
      box(service, -1.14, 4.5, z, .1, .55, 5.4, '#b6c7bb', 'glass')
      box(service, -6.7, 2.2, z, .2, 4.4, .2, '#687f74', 'metal')
      paint(service, -7.5, z + 3.5, 12, .1)
    }
    for (const z of [-24, 24]) vehicle(service, -7.5, z, z < 0 ? '#b4bca9' : '#9d7652', true)
    for (const z of [-24, 24]) {
      box(service, 8, .65, z, 5, 1.1, 2.9, '#859a86', 'metal')
      box(service, 8, 1.24, z, 5.1, .08, 3, '#b2b9a0', 'metal')
    }
    for (const z of [-27, 27]) rail(service, 0, z, 29, .12)
    boards.push({ text: 'TRACK OPERATIONS / EAST', position: [service.origin.x - 1.19, 5.5, service.origin.z], rotation: -Math.PI / 2, width: 24, height: .55, color: '#ddcda7' })
  }
  metadata.counts = { boxes: boxes.length, cylinders: cylinders.length, heads: heads.length, boards: boards.length }
  return { boxes, cylinders, groundZones, heads, boards, footprints, metadata }
}
