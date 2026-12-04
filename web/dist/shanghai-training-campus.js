import * as THREE from 'three'
import { distanceToPath, insideWorkshop } from './shanghai-track.js'

// A single, workshop-aligned campus. This is visual geometry only: no road,
// workshop trigger, vehicle tuning, collider, light, or shadow is introduced.
const UP = new THREE.Vector3(0, 1, 0)
const COLORS = {
  concrete: '#c6cbc5', wall: '#a8b7b7', trim: '#e3e4d7', glass: '#284b59',
  metal: '#536d77', dark: '#34454a', red: '#b74635', orange: '#e19b47',
  asphalt: '#53605e', paving: '#9baba7', line: '#e1dbc1', drain: '#364c4f',
}

function axes(frame) {
  return [new THREE.Vector3(1, 0, 0).applyAxisAngle(UP, frame.yaw), new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, frame.yaw)]
}

// Separating-axis check handles the differently rotated existing grandstands.
// Touching margins are rejected, including crossings with no corner contained.
export function campusFootprintsOverlap(a, b, clearance = .16) {
  const aa = axes(a.frame), bb = axes(b.frame)
  const delta = b.frame.origin.clone().sub(a.frame.origin)
  for (const axis of [...aa, ...bb]) {
    const ar = Math.abs(axis.dot(aa[0])) * a.width / 2 + Math.abs(axis.dot(aa[1])) * a.depth / 2
    const br = Math.abs(axis.dot(bb[0])) * b.width / 2 + Math.abs(axis.dot(bb[1])) * b.depth / 2
    if (Math.abs(delta.dot(axis)) >= ar + br + clearance) return false
  }
  return true
}

export function createTrainingCampus(track, existingFootprints = []) {
  const boxes = [], boards = [], cylinders = [], footprints = [], groundZones = []
  const metadata = {
    id: 'shanghai-professional-training-campus',
    label: '主直道—维修区—T01 专业驾驶训练基地',
    reference: 'All parcel coordinates use the retained workshop frame: +X behind the garage; +Z toward T01.',
    sectors: [], rejected: [],
    visualOnly: true,
    roadClearance: 8, pitClearance: 6.5,
  }
  const campus = { origin: track.workshop.origin.clone(), yaw: track.workshop.yaw }
  const world = (frame, x, y, z) => new THREE.Vector3(x, y, z).applyAxisAngle(UP, frame.yaw).add(frame.origin)
  function add(frame, x, y, z, w, h, d, color, material = 'concrete', list = boxes) {
    const record = { position: world(frame, x, y, z).toArray(), rotation: frame.yaw, size: [w, h, d], color, material }
    list.push(record)
    return record
  }
  function cylinder(frame, x, y, z, radius, height, color) {
    cylinders.push({ position: world(frame, x, y, z).toArray(), rotation: frame.yaw, radius, height, color })
  }
  function sign(frame, x, y, z, text, width, height, face = -Math.PI / 2) {
    boards.push({ text, position: world(frame, x, y, z).toArray(), rotation: frame.yaw + face, width, height, color: '#f0e5ca' })
  }
  function safe(frame, width, depth) {
    // Inclusive complete-footprint samples, including every edge and endpoint.
    // 0.7 m guard makes the 1 m grid conservative between sample locations.
    const nx = Math.ceil(width), nz = Math.ceil(depth)
    for (let ix = 0; ix <= nx; ix++) for (let iz = 0; iz <= nz; iz++) {
      const p = world(frame, -width / 2 + width * ix / nx, 0, -depth / 2 + depth * iz / nz)
      if (distanceToPath(p.x, p.z, track.surfaceSamples) <= 8.7 ||
          distanceToPath(p.x, p.z, track.pitSurfaceSamples, false) <= 7.2 ||
          insideWorkshop(p.x, p.z, track.workshop)) return false
    }
    return true
  }
  function parcel(kind, x, z, width, depth, use) {
    const frame = { origin: world(campus, x, 0, z), yaw: campus.yaw }
    const footprint = { frame, width, depth, kind }
    if (!safe(frame, width, depth) || [...existingFootprints, ...footprints].some(f => campusFootprintsOverlap(footprint, f))) {
      metadata.rejected.push(kind)
      return null
    }
    footprints.push(footprint)
    metadata.sectors.push({ kind, use, localCenter: [x, z], width, depth, worldCenter: frame.origin.toArray() })
    return frame
  }
  function paving(frame, width, depth, color = COLORS.paving) {
    // Top surface 0.09: clear of the 0.026 racing ribbon and ground plane.
    add(frame, 0, .07, 0, width, .04, depth, color, 'concrete', groundZones)
  }
  function line(frame, x, z, w, d, color = COLORS.line, y = .105) {
    add(frame, x, y, z, w, .025, d, color, 'paint')
  }
  function kerb(frame, x, z, w, d) {
    add(frame, x, .16, z, w, .18, d, COLORS.concrete)
  }
  function joints(frame, width, depth, step = 8) {
    for (let z = -depth / 2 + step; z < depth / 2; z += step) line(frame, 0, z, width - .2, .045, '#7e9290', .096)
  }
  function drain(frame, x, z, length) {
    add(frame, x, .11, z, .32, .035, length, COLORS.drain, 'metal')
    for (let dz = -length / 2 + .5; dz < length / 2; dz += 3) line(frame, x, z + dz, .29, .075, '#82918b', .134)
  }
  function bollards(frame, x, from, to, step = 5) {
    for (let z = from; z <= to; z += step) {
      cylinder(frame, x, .57, z, .11, .95, COLORS.dark)
      cylinder(frame, x, .9, z, .115, .14, COLORS.orange)
    }
  }
  function vehicle(frame, x, z, color, rescue = false) {
    // Parked support vehicles use the same parcel frame; +Z is the cab end.
    const length = rescue ? 6.4 : 4.8, height = rescue ? 2.45 : 1.55
    add(frame, x, .68, z, 2.15, .85, length, color, 'metal')
    add(frame, x, 1.25, z + length * .25, 2.04, .82, length * .35, color, 'metal')
    if (rescue) add(frame, x, 1.65, z - 1.05, 2.22, 1.85, 3.8, '#d9dfd6', 'metal')
    add(frame, x, 1.43, z + length * .43, 1.8, .6, .08, COLORS.glass, 'glass')
    for (const side of [-1, 1]) {
      add(frame, x + side * 1.055, 1.4, z + length * .25, .08, .58, length * .28, COLORS.glass, 'glass')
      for (const wheel of [-1, 1]) add(frame, x + side * 1.1, .44, z + wheel * length * .32, .28, .76, .76, '#26383a', 'metal')
      if (rescue) add(frame, x + side * 1.125, 1.52, z - 1.05, .04, .28, 3.7, COLORS.red, 'paint')
    }
    add(frame, x, .63, z + length / 2 + .04, 2, .18, .12, COLORS.dark, 'metal')
    if (rescue) {
      add(frame, x, height + .18, z - .4, 1.1, .16, .24, '#c07a42', 'paint')
      add(frame, x, height + .28, z - 1.5, .8, .08, .8, COLORS.red, 'paint')
    }
  }

  // Continuous 100 m service building behind the preserved paddock. Its upper
  // classroom floor and parapet are visible above the original garage roof.
  const service = parcel('campus-service-spine', 43, 10, 24, 112, '连续服务楼 / 车队办公室 / 工程教室 / 后勤设备')
  if (service) {
    paving(service, 24, 112)
    joints(service, 24, 112, 12)
    add(service, 3, 6.65, 0, 17.5, 13.1, 100, COLORS.wall)
    add(service, 2.8, .35, 0, 18.2, .5, 100.8, COLORS.dark)
    for (const y of [4.4, 8.6, 12.8]) add(service, 2.8, y, 0, 18.4, .28, 101, COLORS.trim)
    for (const y of [2.65, 6.7, 10.8]) {
      add(service, -5.79, y, 0, .12, 2.35, 96, COLORS.glass, 'glass')
      add(service, 11.79, y, 0, .12, 2.35, 96, '#42616a', 'glass')
    }
    for (let z = -46; z <= 46; z += 8) {
      add(service, -5.96, 6.8, z, .28, 12.8, .28, COLORS.trim)
      add(service, -6.13, 7.6, z + 2.1, .52, 10.8, .16, COLORS.metal, 'metal')
      add(service, -5.96, 1.65, z, .22, 2.7, 5.4, z < 14 ? '#70898c' : '#365764', 'metal')
    }
    add(service, 2.6, 13.45, 0, 18.6, .55, 101.2, COLORS.trim)
    for (const x of [-6.2, 11.9]) add(service, x, 13.95, 0, .18, .8, 101.2, COLORS.metal, 'metal')
    for (const z of [-50.45, 50.45]) add(service, 2.85, 13.95, z, 18.3, .8, .18, COLORS.metal, 'metal')
    for (const z of [-34, -10, 14, 38]) {
      add(service, 4.5, 14.15, z, 4.4, 1.3, 6.5, '#81908d', 'metal')
      for (let n = -2; n <= 2; n++) add(service, 4.5, 14.84, z + n, 4.1, .08, .12, COLORS.dark, 'metal')
    }
    // Public entrance bay with clear approach and an actual projecting canopy.
    add(service, -6.08, 2.25, 35, .18, 4.3, 9, COLORS.glass, 'glass')
    add(service, -8.1, 4.6, 35, 4.4, .24, 11, COLORS.trim, 'metal')
    for (const z of [30, 40]) add(service, -9.7, 2.3, z, .2, 4.5, .2, COLORS.metal, 'metal')
    add(service, -6.12, 12.08, 19, .16, .85, 33, COLORS.red, 'paint')
    sign(service, -6.23, 12.1, 19, 'SHANGHAI  /  DRIVER DEVELOPMENT', 30, .7)
    kerb(service, -11.65, 0, .35, 111)
    drain(service, -10.95, 0, 108)
    bollards(service, -8.95, -48, 20, 12)
    line(service, -8.3, -19, .12, 55)
  }

  // Six-metre spine continues behind the retained paddock and links every new
  // parcel. It deliberately never becomes a drivable gameplay surface.
  const lane = parcel('campus-service-road', 27.5, 44.5, 6, 181, '连续后勤路，连接维修站后侧、车队棚、救援区与教学中心')
  if (lane) {
    paving(lane, 6, 181, COLORS.asphalt)
    for (const x of [-2.75, 2.75]) line(lane, x, 0, .12, 180)
    for (let z = -84; z < 88; z += 9) line(lane, 0, z, .12, 4)
    for (const z of [-3, 54]) for (let x = -2; x <= 2; x += .8) line(lane, x, z, .45, 3)
    // Direction arrows are solid paint geometry, not floating signage.
    for (const z of [-62, 18, 74]) {
      line(lane, -1.25, z, .18, 2.5)
      line(lane, -1.25, z + 1, 1.1, .22)
    }
  }

  const teams = parcel('campus-team-forecourt', 11, 57, 26, 38, '面向出站方向的车队遮棚、整备工位与教学车辆')
  if (teams) {
    paving(teams, 26, 38)
    joints(teams, 26, 38, 6)
    // One continuous canopy with four clear structural bays, not small sheds.
    add(teams, 4.1, 4.55, 0, 15.8, .3, 32, COLORS.trim, 'metal')
    add(teams, -3.85, 4.3, 0, .2, .7, 32, COLORS.red, 'paint')
    add(teams, 4.1, 4.8, 0, 15.3, .14, 31.5, COLORS.metal, 'metal')
    for (const z of [-15, -7.5, 0, 7.5, 15]) {
      for (const x of [-3.25, 11.2]) add(teams, x, 2.25, z, .22, 4.5, .22, COLORS.metal, 'metal')
      add(teams, 4, 4.12, z, 14.8, .3, .2, COLORS.metal, 'metal')
      line(teams, 4, z, 14.8, .1)
    }
    for (const z of [-11.2, -3.7, 3.7, 11.2]) {
      add(teams, 10.5, .65, z, 1.1, 1.1, 2.2, '#557580', 'metal')
      add(teams, 10.5, 1.22, z, 1.2, .08, 2.3, COLORS.trim, 'metal')
      add(teams, 10.5, .7, z - .3, 1.13, .15, 1.5, COLORS.orange, 'paint')
    }
    vehicle(teams, 1, -9.5, '#b64b3b')
    vehicle(teams, 1, 6, '#d1d6c9')
    drain(teams, -5.3, 0, 35)
    kerb(teams, -12.65, 0, .35, 37)
    line(teams, -10.4, 0, .13, 36)
    bollards(teams, -8.3, -15, 15, 7.5)
    sign(teams, -3.98, 4.25, 0, 'TEAM PREPARATION / 01—04', 24, .6)
  }

  const yard = parcel('campus-logistics-yard', 70, 10, 26, 112, '停车、器材仓储、轮胎与备用车的成片铺装后场')
  if (yard) {
    paving(yard, 26, 112, COLORS.asphalt)
    for (const x of [-12.6, 12.6]) kerb(yard, x, 0, .35, 111)
    for (let z = -50; z <= 50; z += 5) {
      line(yard, -7.2, z, 9.2, .1)
      if (z < 10) line(yard, 7.2, z, 9.2, .1)
    }
    for (const x of [-2.5, 2.5]) line(yard, x, -5, .12, 99)
    for (let z = -43; z < 47; z += 12) line(yard, 0, z, .12, 4)
    vehicle(yard, -8, -34, '#627e8b')
    vehicle(yard, -8, -14, '#c1c6ba')
    vehicle(yard, 8, -23, '#b77c44')
    // Equipment store is one long service volume with visible louvres.
    add(yard, 7.7, 1.65, 33, 7.8, 3.2, 32, '#7d9192', 'metal')
    add(yard, 7.7, 3.35, 33, 8.6, .2, 33, COLORS.trim, 'metal')
    for (let z = 19; z < 49; z += 4) add(yard, 3.76, 1.8, z, .12, 2.6, .16, COLORS.trim, 'metal')
    for (const z of [19, 29, 39]) {
      add(yard, -8.3, .25, z, 3.6, .35, 3.4, '#7c6d4e', 'concrete')
      add(yard, -8.3, .92, z, 3.3, 1, 3.1, '#75888a', 'metal')
      line(yard, -8.3, z, .12, 3, COLORS.orange, 1.43)
    }
    drain(yard, 11.8, 0, 108)
  }

  const timing = parcel('campus-timing-tower', -8, 60, 10, 12, '维修出口与 T01 入口可见的计时管理地标')
  if (timing) {
    paving(timing, 10, 12)
    add(timing, 1.1, 7.9, 0, 3.8, 15.6, 6, COLORS.concrete)
    add(timing, -1.25, 9.5, 0, .5, 18.8, 5.8, COLORS.metal, 'metal')
    add(timing, -.8, 12.15, 0, .7, 8.8, 5.25, COLORS.dark, 'metal')
    for (let i = 0; i < 5; i++) {
      add(timing, -1.22, 8.75 + i * 1.55, 0, .1, .98, 4.6, i % 2 ? '#8ea293' : '#b3bda6', 'paint')
      add(timing, -1.28, 8.75 + i * 1.55, -1.5, .03, .78, .5, COLORS.orange, 'paint')
    }
    add(timing, 0, 16.8, 0, 8.5, 3.6, 9.8, COLORS.trim)
    add(timing, -4.3, 17, 0, .12, 2.5, 8.9, COLORS.glass, 'glass')
    for (const z of [-4.95, 4.95]) add(timing, 0, 17, z, 7.5, 2.5, .1, COLORS.glass, 'glass')
    add(timing, 0, 18.8, 0, 9.3, .4, 10.6, COLORS.metal, 'metal')
    cylinder(timing, 1, 20.3, 1, .075, 2.8, COLORS.metal)
    add(timing, -4.39, 15.8, 0, .08, .8, 8.3, COLORS.red, 'paint')
    sign(timing, -4.47, 15.8, 0, '01 / TIMING', 7.8, .65)
  }

  const rescue = parcel('campus-rescue-apron', -8, 85, 24, 14, 'T01 外侧救援待命车辆、消防设备和独立步行边界')
  if (rescue) {
    paving(rescue, 24, 14)
    joints(rescue, 24, 14, 7)
    for (const x of [-7, -2.5, 2]) {
      line(rescue, x, -.3, .12, 9.5, COLORS.orange)
      line(rescue, x + 2, -5, 4, .12, COLORS.orange)
    }
    vehicle(rescue, -4.75, 0, '#c14a3b', true)
    vehicle(rescue, -.25, 0, '#dddcd0', true)
    add(rescue, 8, 1.25, 2.8, 4.5, 2.4, 4, COLORS.red, 'metal')
    add(rescue, 8, 2.58, 2.8, 5, .22, 4.5, COLORS.trim, 'metal')
    for (const z of [1.6, 3.3]) add(rescue, 5.7, 1.4, z, .12, 1.5, 1.2, '#d9cbb4', 'paint')
    for (const z of [-4, -2]) cylinder(rescue, 8, .6, z, .35, 1.05, COLORS.orange)
    kerb(rescue, -11.65, 0, .3, 13.5)
    drain(rescue, -10.7, 0, 12)
    bollards(rescue, -9.2, -5, 5, 5)
    sign(rescue, 5.58, 2.05, 2.8, 'RESCUE', 3.4, .6)
  }

  const academy = parcel('campus-t01-academy', 4, 118, 38, 46, 'T01 远景教学中心、二层观赛廊、入口广场与步行平台')
  if (academy) {
    paving(academy, 38, 46)
    joints(academy, 38, 46, 8)
    // An elevated, glazed teaching hall acts as the approach's destination.
    add(academy, 5, 5.1, 1, 24, 10, 34, COLORS.concrete)
    add(academy, 4, 13.05, 1, 26, 5.5, 36, COLORS.wall)
    add(academy, 3, 10.35, 1, 29, .5, 38, COLORS.trim)
    add(academy, 3, 16.05, 1, 29, .5, 38, COLORS.trim)
    add(academy, -9.1, 13.25, 1, .15, 4.2, 34, COLORS.glass, 'glass')
    add(academy, 4, 13.25, -17.1, 24, 4.2, .15, COLORS.glass, 'glass')
    add(academy, -7.1, 6.6, 1, .15, 3.1, 30, COLORS.glass, 'glass')
    for (let z = -15; z <= 17; z += 4) {
      add(academy, -9.25, 13.3, z, .18, 4.5, .18, COLORS.trim, 'metal')
      add(academy, -11.25, 11.95, z, .16, 2.2, .16, COLORS.metal, 'metal')
    }
    // Actual outdoor observation balcony and rail, with no extra light source.
    add(academy, -10.35, 10.55, 1, 2.8, .22, 36, COLORS.concrete)
    for (const y of [11.2, 11.95]) add(academy, -11.25, y, 1, .12, .12, 36, COLORS.metal, 'metal')
    for (const z of [-16.95, 18.95]) add(academy, -10.3, 11.95, z, 2, .12, .12, COLORS.metal, 'metal')
    add(academy, -7.2, 2.5, -8, .15, 4.5, 9.5, COLORS.glass, 'glass')
    add(academy, -11, 4.8, -8, 8.2, .3, 11, COLORS.trim, 'metal')
    for (const z of [-13, -3]) add(academy, -14, 2.4, z, .26, 4.7, .26, COLORS.metal, 'metal')
    add(academy, 3, 16.7, 1, 27.8, .7, 36.7, COLORS.metal, 'metal')
    add(academy, 3, 17.15, 1, 25, .2, 33, '#748884', 'metal')
    add(academy, -9.34, 15.5, 1, .12, .8, 34, COLORS.red, 'paint')
    sign(academy, -9.43, 15.5, 1, 'DRIVING ACADEMY / T01', 29, .65)
    // Stairs stay within the public plaza, clear of every driving corridor.
    for (let i = 0; i < 3; i++) add(academy, -10.5 + i * .45, .2 + i * .1, -8, 1.8, .2 + i * .2, 9, COLORS.concrete)
    for (const z of [-18, 19]) {
      add(academy, -14, .5, z, 2.8, .75, 2.4, COLORS.concrete)
      add(academy, -14, .92, z, 2.5, .18, 2.1, '#657c58')
    }
    kerb(academy, -18.65, 0, .35, 45)
    drain(academy, -17.8, 0, 43)
    bollards(academy, -16.1, -14, 14, 7)
  }

  // A small transverse link makes rescue-to-service-road circulation legible.
  const link = parcel('campus-rescue-link', 14.5, 85, 19, 14, '救援区与后勤主路之间的短联络铺装与人行横道')
  if (link) {
    paving(link, 19, 14, COLORS.asphalt)
    for (const z of [-3, 3]) line(link, 0, z, 18.6, .12)
    for (let x = -7; x < 9; x += 5) line(link, x, 0, 2.5, .12)
    for (let z = -2.4; z <= 2.4; z += .8) line(link, 6, z, 2.3, .42)
    kerb(link, 0, -6.6, 18.5, .3)
    kerb(link, 0, 6.6, 18.5, .3)
  }

  metadata.counts = { boxes: boxes.length, boards: boards.length, cylinders: cylinders.length, footprints: footprints.length, groundZones: groundZones.length }
  metadata.reservedLocalBounds = { minX: -20, maxX: 83, minZ: -46, maxZ: 141 }
  return { boxes, boards, cylinders, footprints, groundZones, metadata }
}
