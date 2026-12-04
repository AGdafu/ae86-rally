import {LaunchShowroom,showroomWait} from './launch-showroom.jsx'
import {DisplayCar} from './showroom-renderer.jsx'
import {PaintedSky} from './painted-scenery.jsx'
import {indexTrack} from './track-distance.js'
import {countryside,alpine,sample} from './rally-environments.js'
import {EnvironmentStage, preloadEnvironmentStage} from './rally-environment-scene.jsx'
import { TrainingStand } from './training-stand.jsx'
import { MOUNTAIN, MONZA_TRAINING, onPitApron } from './mountain-stage.js'
import { createDrivingRainPass } from './rain-field.jsx'
import { TrackRain } from './track-rain.jsx'
import { CourseBarrels } from './course-barrels.jsx'
import { MountainScene, preloadMountain } from './mountain-scene.jsx'
import { FERaceModel } from './fe-model.jsx'
import {ClosedWheelModel as RallyHatch,rallyWheelLayout} from './closed-wheel-model.jsx'
import {rearDriveAxle, rollingBrakeBalance} from './drive-axle.js'
import {estimateBrakeDistance} from './setup-braking.js'
import {VehicleOpacity} from './vehicle-opacity.jsx'
import {ImportedAE86,preloadAE86} from './imported-ae86.jsx'
import React, { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html, OrbitControls, Sky } from '@react-three/drei'
import { CuboidCollider, Physics, RigidBody, RoundCuboidCollider, TrimeshCollider, useBeforePhysicsStep } from '@react-three/rapier'
import * as THREE from 'three'
import './rally.css'
import { ResourceCard, SurfacePerformance } from './resource-card.js'
import { LayoutContext, LayoutItem, hudNames } from './hud-layout.jsx'
import { ClassicReadout, DrivingInstrument, instrumentNames } from './driving-instruments.jsx'
import { usesTouchDriving, touchAppearance, updateTouchLayout, applyTouchAppearance } from './touch-layout.js'
import { batchStaticScene, stepDisplayFrame, warmTrackGeometry, racePixelRatio } from './render-performance.js'
import { SHANGHAI_CONFIG, workshopFrame, insideWorkshop, timingProgress } from './shanghai-track.js'
import { ShanghaiScenery, ShanghaiWorkshop } from './shanghai-scene.jsx'
import { advanceDrivingClock } from './driving-clock.js'
import { roadBrakeVelocity, formulaBrakeVelocity, applyShiftCoast, validSkidSpan } from './road-braking.js'
import { createWheelBrakeState, stepWheelBrakes, getWheelBrakeProfile } from './wheel-braking.js'
import { stepBrakeCornering } from './brake-cornering.js'
import { stepFeBrakeGuidance } from './fe-brake-guidance.js'
import { createFeSteerHold, stepFeSteerHold, createFeLineSteering, stepFeLineSteering } from './fe-steering.js'
import { shouldRestoreFeLaunchGear } from './fe-launch.js'
import { createDriveInputStore } from './drive-input.js'
import { hardTireDriveScale, getRatioTopSpeedScale, getRatioGearTopScale, getRatioAccelerationScale, getRatioShiftSpeedScale, getMinimumGearTime, getUpshiftSpeedKmh, getDownshiftSpeedKmh, stepGearedDrive } from './gearing.js'
const courseCovers = {
  alpine_snow: new URL('./assets/course-covers/alpine_snow.webp', import.meta.url).href,
  countryside: new URL('./assets/course-covers/countryside.webp', import.meta.url).href,
  fir_pass: new URL('./assets/course-covers/fir_pass.webp', import.meta.url).href,
  monza_stylized: new URL('./assets/course-covers/monza_stylized.webp', import.meta.url).href,
}
import { tireSmokeAmount, wheelEffectSurface } from './tire-effects.js'
import { makeSnowWheelMaps } from './snow-wheel-materials.js'

const LANDMARKS = []
const RIDGE_LAYOUT_SCALE = 1
const TRACK_CONFIGS = {
  countryside, alpine_snow:alpine, environment_sample:sample,
  fir_pass: MOUNTAIN,
  shanghai_training: SHANGHAI_CONFIG,
  monza_stylized: MONZA_TRAINING,
  ridge_loop: {
    id: 'ridge_loop', name: '巴塞罗那特别赛', subtitle: 'BARCELONA SSS · 3.1 KM', region: '西班牙城市封闭赛道', difficulty: '困难',
    description: '参考 WRC 9 巴塞罗那特别赛节奏：城市地标、连续直角弯、减速弯、回头弯与短冲刺区。',
    visual: 'ridge_loop', width: 12.5, worldHalfSize: 390, worldCenter: [35, 230], groundColor: '#4e6248', finishT: 0, spawnDistance: 3, environmentControls: true,
    checkpointTs: [.16, .32, .48, .64, .8, .93], obstacleTs: [],
    gravel: { x: 188, z: 135, radiusX: 34, radiusZ: 23 },
    gravelZones: [
      { x: 188, z: 135, radiusX: 34, radiusZ: 23 },
      { x: -182, z: 385, radiusX: 36, radiusZ: 25 },
    ],
    pitLane: { entryT: .965, exitT: .075, offset: 18, width: 8 },
    points: [
      [0, 0], [90, 0], [165, 18], [215, 55], [220, 105], [185, 140], [125, 150], [75, 130],
      [45, 90], [5, 105], [-40, 145], [-55, 200], [-25, 245], [30, 265], [95, 255],
      [145, 275], [170, 320], [155, 370], [110, 410], [50, 425], [-15, 415], [-65, 380],
      [-90, 335], [-130, 315], [-180, 330], [-215, 370], [-215, 420], [-180, 455],
      [-125, 465], [-75, 445], [-25, 485], [35, 510], [100, 525], [165, 520], [225, 490],
      [275, 450], [300, 400], [300, 345], [275, 300], [235, 265], [215, 225], [225, 185],
      [255, 160], [290, 130], [300, 90], [280, 50], [240, 20], [185, 2], [125, -15], [60, -18],
      [-5, -35], [-70, -55], [-125, -40], [-115, -10], [-65, 5],
    ],
  },
}

const RESOURCE_SYSTEM_ENABLED = true
const DRIVE_STEP = 1 / 60
const SNOW_SURFACE_LABELS = { asphalt: '柏油', gravel: '压实雪', ice: '冰面', grass: '路外松雪' }
const FUEL_RANGE_LAPS = 10
const TIRE_LIFE_LAPS = 10
// Keep the original circuit alongside the local Shanghai training adaptation.
const AVAILABLE_TRACKS = [TRACK_CONFIGS.monza_stylized, MOUNTAIN, countryside, alpine]
const PIT_SERVICE = { maxSpeedKmh: 30 }
// The custom station occupies roughly x=20..28. The separate access road is
// wider, but never reaches the old x=8..39.5 rectangle (which incorrectly
// marked nearby grass as pit lane). This tighter corridor follows the full
// alternate lane from entry to exit without overlapping the main straight.
const PIT_SERVICE_ZONE = { minX: 14.2, maxX: 30.2, minZ: -69, maxZ: 76 }
const isInsidePitServiceZone = (x, z, track) => {
  if (track.visual==='fir_pass'||track.id===countryside.id||track.id===alpine.id||track.id===sample.id) return false
  if (insideWorkshop(x,z,track.workshop)) return true
  if (track.pitServiceSamples?.length) {
    for (let index = 0; index < track.pitServiceSamples.length - 1; index += 1) {
      if (distanceToSegmentSquared(x, z, track.pitServiceSamples[index], track.pitServiceSamples[index + 1]) <= (track.pitLane.width / 2 + .8) ** 2) return true
    }
    return false
  }
  const zone = track.pitServiceZone || PIT_SERVICE_ZONE
  return x > zone.minX && x < zone.maxX && z > zone.minZ && z < zone.maxZ
}

const createTrackRuntime = (config) => {
  const curve = new THREE.CatmullRomCurve3(config.points.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal', .32)
  if (config.arcLengthDivisions) { curve.arcLengthDivisions=config.arcLengthDivisions; curve.updateArcLengths() }
  const surfaceSamples = Array.from({ length: 640 }, (_, index) => curve.getPointAt(index / 640))
  const finishPoint = curve.getPointAt(config.finishT || 0)
  const finishTangent = curve.getTangentAt(config.finishT || 0).normalize()
  const finishNormal = new THREE.Vector3(-finishTangent.z, 0, finishTangent.x)
  // Vehicle physics uses local -Z as forward. Rotate that axis onto the track tangent.
  const startYaw = Math.atan2(-finishTangent.x, -finishTangent.z)
  const spawnDistance = config.spawnDistance ?? 16
  const startPosition = [finishPoint.x - finishTangent.x * spawnDistance, .75, finishPoint.z - finishTangent.z * spawnDistance]
  if (config.elevation) startPosition[1]+=config.elevation(startPosition[0],startPosition[2])
  let pitCurve = null
  let pitSurfaceSamples = []
  let pitServiceSamples = []
  if (config.pitLane) {
    const { entryT, exitT, offset } = config.pitLane
    const span = (exitT - entryT + 1) % 1
    const pitPoints = Array.from({ length: 15 }, (_, index) => {
      const u = index / 14
      const t = (entryT + span * u) % 1
      const point = curve.getPointAt(t)
      const tangent = curve.getTangentAt(t).normalize()
      const right = new THREE.Vector3(tangent.z, 0, -tangent.x)
      return point.clone().addScaledVector(right, Math.sin(Math.PI * u) * offset)
    })
    pitCurve = new THREE.CatmullRomCurve3(pitPoints, false, 'centripetal', .28)
    pitSurfaceSamples = Array.from({ length: 96 }, (_, index) => pitCurve.getPointAt(index / 95))
    pitServiceSamples = pitSurfaceSamples.slice(25, 72)
  }
  const checkpoints = config.checkpointTs.map((t) => curve.getPointAt(t))
  const lengthKm = curve.getLength() / 1000
  // Classify the centreline once using about 18 m on either side of each sample.
  const count=surfaceSamples.length, span=Math.max(1,Math.round(18*count/(lengthKm*1000)))
  const roadSections=surfaceSamples.map((p,i)=>{
    const a=surfaceSamples[(i-span+count)%count], b=surfaceSamples[(i+span)%count]
    const ax=p.x-a.x, az=p.z-a.z, bx=b.x-p.x, bz=b.z-p.z
    const turn=Math.atan2(ax*bz-az*bx,ax*bx+az*bz)
    return Math.abs(turn)<.12?'直道':turn>0?'右弯':'左弯'
  })
  const xs = config.points.map(([x]) => x)
  const zs = config.points.map(([, z]) => z)
  const bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
  const workshop = config.visual === 'shanghai_training' ? workshopFrame(pitCurve) : null
  return { ...config, workshop, curve, roadSections, surfaceSamples, distanceIndex:indexTrack(surfaceSamples), pitCurve, pitSurfaceSamples, pitServiceSamples, finishPoint, finishTangent, finishNormal, startYaw, startPosition, checkpoints, lengthKm, bounds }
}
const SURFACE_TUNING = {
  asphalt: { label: '柏油', friction: 1, lateralGrip: 1, acceleration: 1, speed: 1, rollingDrag: .008, cornerDrag: 1, wearScale: 1 },
  grass: { label: '草地', friction: .58, lateralGrip: .68, acceleration: .72, speed: 1, rollingDrag: .03, cornerDrag: .9, wearScale: .8 },
  gravel: { label: '沙石', friction: .76, lateralGrip: .8, acceleration: .84, speed: 1, rollingDrag: .015, cornerDrag: 1.08, wearScale: 1.25 },
}

const distanceToSegmentSquared = (x, z, a, b) => {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSquared = dx * dx + dz * dz || 1
  const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / lengthSquared, 0, 1)
  const px = a.x + dx * t
  const pz = a.z + dz * t
  return (x - px) ** 2 + (z - pz) ** 2
}

const getSurfaceAt = (x, z, track) => {
  if(track.stageSurfaceAt)return track.stageSurfaceAt(x,z)
  if (insideWorkshop(x,z,track.workshop)) return 'asphalt'
  const nearestTrackSquared = track.distanceIndex.nearest(x,z)
  if(track.elevation){
    if(nearestTrackSquared<=(track.width/2)**2 || (track.id==='monza_stylized'&&onPitApron(x,z)))return 'asphalt'
    return nearestTrackSquared<=(track.width/2+1.65)**2?'gravel':'grass'
  }
  if (nearestTrackSquared <= (track.width / 2 + 1.1) ** 2) return 'asphalt'
  if (track.pitSurfaceSamples?.length) {
    let nearestPitSquared = Infinity
    for (let index = 0; index < track.pitSurfaceSamples.length - 1; index += 1) {
      nearestPitSquared = Math.min(nearestPitSquared, distanceToSegmentSquared(x, z, track.pitSurfaceSamples[index], track.pitSurfaceSamples[index + 1]))
    }
    if (nearestPitSquared <= (track.pitLane.width / 2 + .8) ** 2) return 'asphalt'
  }
  if (track.visual === 'shanghai_training' && nearestTrackSquared <= (track.width/2+3.7)**2) return 'gravel'
  if ((track.gravelZones || [track.gravel]).some((zone) => ((x - zone.x) / zone.radiusX) ** 2 + ((z - zone.z) / zone.radiusZ) ** 2 <= 1)) return 'gravel'
  return 'grass'
}

const BASE_GEAR_TUNING = {
  1: { topSpeed: 45 / 3.6, acceleration: 7.2 },
  2: { topSpeed: 76 / 3.6, acceleration: 6.1 },
  3: { topSpeed: 112 / 3.6, acceleration: 4.7 },
  4: { topSpeed: 148 / 3.6, acceleration: 3.05 },
  5: { topSpeed: 180 / 3.6, acceleration: 2.35 },
  6: { topSpeed: 225 / 3.6, acceleration: 1.9 },
}

const BASE_AUTO_SHIFT = {
  upAt: { 1: 41, 2: 72, 3: 108, 4: 146, 5: 185 },
  downBelow: { 2: 27, 3: 57, 4: 92, 5: 132, 6: 170 },
  minGearTime: { 1: .90, 2: 1.09, 3: 1.42, 4: 1.90, 5: 2.17, 6: 2.29 },
  manualHoldSeconds: 1.8,
}

const LOW_RPM_POWER_FLOOR = {
  1: 1,
  2: .32,
  3: .22,
  4: .14,
  5: .08,
  6: .06,
}

const TIRE_COMPOUNDS = {
  hard: {
    id: 'hard', name: '硬胎', code: 'H', color: '#f2f2ec',
    description: '滚阻最低、反馈稳定；干地极限抓地略低，适合长距离高速巡航。',
    grip: { asphalt: .94, grass: .9, gravel: .9 },
    acceleration: { asphalt: 1.0225, grass: .94, gravel: .94 },
    speed: { asphalt: 1.03, grass: .96, gravel: .96 }, rollingDrag: .88, wetRecovery: .04, wearRate: .5, shiftScale: 1.02,
  },
  mediumSoft: {
    id: 'mediumSoft', name: '半硬软胎', code: 'M', color: '#f3d84b',
    description: '默认均衡配方，抓地、滚阻和不同路面的适应性都保持车辆原始基准。',
    grip: { asphalt: 1, grass: 1, gravel: 1 },
    acceleration: { asphalt: 1.015, grass: 1, gravel: 1 },
    speed: { asphalt: 1, grass: 1, gravel: 1 }, rollingDrag: 1, wetRecovery: .18, wearRate: .75, shiftScale: 1.0275,
  },
  soft: {
    id: 'soft', name: '软胎', code: 'S', color: '#ff5b52',
    description: '干燥柏油弯中抓地更强；直线加速和极速稍低，磨耗更快。',
    grip: { asphalt: 1.1, grass: .93, gravel: .92 },
    acceleration: { asphalt: 1, grass: .98, gravel: .97 },
    speed: { asphalt: .98, grass: .96, gravel: .95 }, rollingDrag: 1.1, wetRecovery: .07, wearRate: 1.5, shiftScale: 1.0510,
  },
  intermediate: {
    id: 'intermediate', name: '半雨胎', code: 'I', color: '#54d46b',
    description: '中雨速度型选择：排水与湿地抓地明显改善，滚阻和极速损失小于全雨胎。',
    grip: { asphalt: .98, grass: .96, gravel: .95 },
    acceleration: { asphalt: .9825, grass: .98, gravel: .98 },
    speed: { asphalt: .98, grass: .98, gravel: .97 }, rollingDrag: 1.07, wetRecovery: .65, wearRate: .95, shiftScale: 1.0430,
  },
  fullWet: {
    id: 'fullWet', name: '全雨胎', code: 'W', color: '#4f9dff',
    description: '中雨与暴雨稳定型选择：最大幅度恢复湿地抓地和制动，但滚阻最高且极速更低。',
    grip: { asphalt: .97, grass: 1, gravel: .98 },
    acceleration: { asphalt: .9475, grass: .99, gravel: .99 },
    speed: { asphalt: .94, grass: .97, gravel: .97 }, rollingDrag: 1.15, wetRecovery: .9, wearRate: 1.15, shiftScale: 1.0430,
  },
  offroad: {
    id: 'offroad', name: '越野轮胎', code: 'O', color: '#d59a58',
    description: '强化草地与砂石抓地和动力传递；胎纹阻力会削弱柏油极速与干地精度。',
    grip: { asphalt: .9, grass: 1.13, gravel: 1.16 },
    acceleration: { asphalt: .95, grass: 1.11, gravel: 1 / .9 },
    speed: { asphalt: .98, grass: 1.11, gravel: .98 / .9 }, rollingDrag: 1.12, wetRecovery: .28, wearRate: .35, shiftScale: 1.0232,
  },
}
// 轮胎配方对手动换挡之外的自动换挡节奏的影响（起步加速 0-100 分档）：
// 有效 scale = 1 + (shiftScale - 1) * (maxGear / 5)。6 速车（Rally1）更敏感。
const getTireShiftScale = (tireCompound, maxGear) => 1 + (tireCompound.shiftScale - 1) * (maxGear / 5)

const WEATHER_MODES = {
  clear: {
    id: 'clear', label: '晴天', code: 'DRY', kind: 'clear', rain: 0, visibility: 1, exposure: 1, sky: '#879694', fog: '#758987',
    surfaces: {
      asphalt: { grip: 1, acceleration: 1, speed: 1, braking: 1 },
      grass: { grip: 1, acceleration: 1, speed: 1, braking: 1 },
      gravel: { grip: 1, acceleration: 1, speed: 1, braking: 1 },
    },
  },
  light: {
    id: 'light', label: '小雨', code: 'RAIN 1', kind: 'rain', rain: .34, visibility: .12, exposure: .52, sky: '#3b464c', fog: '#20282d',
    surfaces: {
      asphalt: { grip: .92, acceleration: .98, speed: .99, braking: .94 },
      grass: { grip: .96, acceleration: .98, speed: .99, braking: .96 },
      gravel: { grip: .98, acceleration: .99, speed: 1, braking: .98 },
    },
  },
  medium: {
    id: 'medium', label: '中雨', code: 'RAIN 2', kind: 'rain', rain: .66, visibility: .08, exposure: .36, sky: '#29343a', fog: '#171e23',
    surfaces: {
      asphalt: { grip: .82, acceleration: .94, speed: .96, braking: .84 },
      grass: { grip: .9, acceleration: .95, speed: .97, braking: .89 },
      gravel: { grip: .94, acceleration: .97, speed: .99, braking: .93 },
    },
  },
  heavy: {
    id: 'heavy', label: '暴雨', code: 'RAIN 3', kind: 'rain', rain: 1, visibility: .06, exposure: .24, sky: '#151d22', fog: '#090e12',
    surfaces: {
      asphalt: { grip: .68, acceleration: .87, speed: .9, braking: .7 },
      grass: { grip: .78, acceleration: .9, speed: .93, braking: .77 },
      gravel: { grip: .88, acceleration: .94, speed: .97, braking: .86 },
    },
  },
  mist: {
    id: 'mist', label: '小雾', code: 'FOG 1', kind: 'fog', rain: 0, visibility: .56, exposure: .9, sky: '#788181', fog: '#8d9694',
    surfaces: {
      asphalt: { grip: .98, acceleration: 1, speed: 1, braking: .98 },
      grass: { grip: .99, acceleration: 1, speed: 1, braking: .99 },
      gravel: { grip: 1, acceleration: 1, speed: 1, braking: 1 },
    },
  },
  fog: {
    id: 'fog', label: '大雾', code: 'FOG 2', kind: 'fog', rain: 0, visibility: .02, exposure: .78, sky: '#606968', fog: '#929a98',
    surfaces: {
      asphalt: { grip: .96, acceleration: .99, speed: .99, braking: .96 },
      grass: { grip: .98, acceleration: .99, speed: 1, braking: .98 },
      gravel: { grip: 1, acceleration: 1, speed: 1, braking: 1 },
    },
  },
}

// Distances are in scene metres. Rain occupies the near field around the camera.
const STAGE_ATMOSPHERE = {
  countryside:    { horizon:'#98aaa0', zenith:'#768988', lightDrops:510, rainSpan:32, rainTint:'#e3ece7', wetRoad:.25 },
  alpine_snow:    { horizon:'#bccdd8', zenith:'#73899f', sight:520, lightDrops:510, rainSpan:26, rainTint:'#cadae9', wetRoad:.22 },
  fir_pass:       { horizon:'#a7b7b2', zenith:'#677b7b', sight:330, lightDrops:335, rainSpan:32, rainTint:'#e1eeee', wetRoad:.31 },
  monza_stylized: { horizon:'#96a6b1', zenith:'#748492', lightDrops:520, rainSpan:32, rainTint:'#d7e9f4', wetRoad:.34 },
}
const WEATHER_LIGHTING = {
  light:  { range:.90, onset:.20, shade:.10, exposure:.97, sunlight:.68 },
  medium: { range:.57, onset:.15, shade:.36, exposure:.86, sunlight:.43 },
  heavy:  { range:.31, onset:.10, shade:.67, exposure:.72, sunlight:.24 },
  mist:   { range:.52, onset:.10, shade:.04, exposure:.98, sunlight:.73 },
  fog:    { range:.17, onset:.06, shade:.16, exposure:.89, sunlight:.42 },
}

const HEADLIGHT_PROFILES = {
  halogen: {
    id: 'halogen', name: '卤素大灯', color: '#ffd27a',
    summary: '暖黄色光束；晴朗夜晚照明一般，但雨雾穿透力更强、有效视距更远。',
    clearDistance: 82, nightDistance: 72, rainDistance: 135, fogDistance: 115,
    intensity: 210, rainIntensityScale: 1.08, fogIntensityScale: .95, angle: .4, penumbra: .8, decay: .85,
  },
  led: {
    id: 'led', name: 'LED 大灯', color: '#f4fbff',
    summary: '冷白色光束；晴朗夜晚亮度和覆盖距离最佳，雨雾中的穿透改善较有限。',
    clearDistance: 120, nightDistance: 138, rainDistance: 78, fogDistance: 68,
    intensity: 245, rainIntensityScale: .55, fogIntensityScale: .5, angle: .38, penumbra: .76, decay: 1.6,
  },
}

const TIME_MODES = {
  morning: { id: 'morning', label: '清晨', code: 'DAWN', sky: '#acc9da', fog: '#e4d8c1', sun: [.78, .34, -.5], exposure: .97, hemi: 1.32, ambient: .29, sunLight: 2.25 },
  day: { id: 'day', label: '正午', code: 'NOON', sky: '#8fb7d0', fog: '#91a9b4', sun: [-.32, 1, .25], exposure: .98, hemi: .72, ambient: .24, sunLight: 3.6 },
  sunset: { id: 'sunset', label: '夕阳', code: 'SUNSET', sky: '#9a6650', fog: '#74594f', sun: [-.82, .2, -1], exposure: .84, hemi: .64, ambient: .36, sunLight: 2.85 },
  night: { id: 'night', label: '夜晚', code: 'NIGHT', sky: '#05080c', fog: '#0b1116', sun: [-.7, -.18, -1], exposure: .46, hemi: .2, ambient: .11, sunLight: .12 },
}

const GEAR_RATIO_LIMITS = { min: .85, max: 1.15 }
// All gearing/shift/torque rules are shared by the controller and estimator.
// Ice has its own vehicle performance limits; tyres, weather and effects use the snow family's data.
const surfaceFamily = id => id === 'ice' ? 'grass' : id
const getWeatherTireScale = (weather, tireCompound, surfaceId, key) => {
  const adjusted = THREE.MathUtils.lerp(weather.surfaces[surfaceFamily(surfaceId)][key], 1, tireCompound.wetRecovery)
  if (key === 'grip') return adjusted * (1 - .55 * weather.rain * (1 - tireCompound.wetRecovery))
  const water = surfaceId === 'asphalt' ? weather.rain ** 2 * (1 - tireCompound.wetRecovery) : 0
  return adjusted * (1 - water * (key === 'speed' ? .15 : key === 'acceleration' ? .16 : 0))
}
// 轮胎磨损 (tireWear: 0=新胎, 1=磨光) 影响：
//   抓地：剩余 ≥80% 不受影响；之后每掉 10% 抓地 -2%，最多 -16%（磨光 0.84）
//   加速 + 极速：剩余 ≥80% 不受影响；之后每掉 10% 加速/极速 -1%（磨光 -8%，即 0.92）
const clamp01 = (v) => Math.max(0, Math.min(1, v))
const getWearGripScale = (wear) => {
  const remaining = 1 - clamp01(wear)
  if (remaining >= .8) return 1
  const drop = ((.8 - remaining) / .1) * .02
  return Math.max(.84, 1 - drop)
}
// 加速/极速：剩余 ≥80% 不受影响；之后按"剩余量的十位数"每跌破一个十位多扣 1%
//   剩余 79% → -1%，69% → -2%，59% → -3% … 9% → -8%
const getWearPerformanceScale = (wear) => {
  const remaining = 1 - clamp01(wear)
  if (remaining >= .8) return 1
  const tens = Math.floor(remaining * 10 + 1e-6) // 79% -> 7, 69% -> 6 ...
  const drop = Math.max(0, 8 - tens) * .01
  return 1 - drop
}
// 油量 (fuel: 1=满, 0=空) 影响：剩余 ≥50% 不受影响；之后每少 10% 加速/极速 -1%
const getFuelPerformanceScale = (fuel) => {
  const remaining = clamp01(fuel)
  if (remaining >= .5) return 1
  const drop = Math.floor((.5 - remaining) / .1 + 1e-6) * .01
  return Math.max(.95, 1 - drop)
}
// 越野胎专用的额外磨损抓地惩罚（所有车通用）：剩余 <50% 起，按剩余十位数每跌破一个十位 -1%
//   49% → -1%，39% → -2%，29% → -3% … 9% → -5%
const getOffroadTireGripScale = (wear, tireCompound) => {
  if (tireCompound?.id !== 'offroad') return 1
  const remaining = 1 - clamp01(wear)
  if (remaining >= .5) return 1
  const tens = Math.floor(remaining * 10 + 1e-6) // 49% -> 4, 39% -> 3 ...
  const drop = Math.max(0, 5 - tens) * .01
  return 1 - drop
}
const getConfiguredTopSpeedKmh = (driveConfig, carSetup, surfaceId = 'asphalt', weather = WEATHER_MODES.clear) => (
  Math.min(driveConfig.tuning.vehicleSpeedCapKmh * getRatioTopSpeedScale(carSetup.gearRatio),
    BASE_GEAR_TUNING[driveConfig.maxGear].topSpeed * 3.6 * driveConfig.tuning.topSpeedScale * getRatioGearTopScale(carSetup.gearRatio, driveConfig))
  * (driveConfig.tuning.surfaceSpeedScale?.[surfaceId] ?? 1)
  * (TIRE_COMPOUNDS[carSetup.tireCompound]?.speed[surfaceFamily(surfaceId)] ?? 1)
  * getWeatherTireScale(weather, TIRE_COMPOUNDS[carSetup.tireCompound] || TIRE_COMPOUNDS.mediumSoft, surfaceId, 'speed')
)
// Forecast a flat, unboosted full-throttle run, including shift interruptions,
// rolling resistance and the chassis damping used by Rapier.
const estimateStraightLine = (driveConfig, carSetup, weather = WEATHER_MODES.clear, tireWear = 0, fuel = 1, surfaceId = 'asphalt') => {
  if (fuel <= 0) return { acceleration: null, topSpeed: 0 }
  const tuning = driveConfig.tuning
  const tireCompound = TIRE_COMPOUNDS[carSetup.tireCompound] || TIRE_COMPOUNDS.mediumSoft
  const wearPerformanceScale = getWearPerformanceScale(tireWear) * getFuelPerformanceScale(fuel)
  const ratio = carSetup.gearRatio
  const speedLimit = getConfiguredTopSpeedKmh(driveConfig, carSetup, surfaceId, weather) * wearPerformanceScale / 3.6
  const ratioGearTopScale = getRatioGearTopScale(ratio, driveConfig)
  const ratioAccScale = getRatioAccelerationScale(ratio, driveConfig)
  const ratioShiftScale = getRatioShiftSpeedScale(ratio, driveConfig)
  const tireShiftScale = getTireShiftScale(tireCompound, driveConfig.maxGear)
  const family = surfaceFamily(surfaceId)
  const surfaceSpeed = (tuning.surfaceSpeedScale?.[surfaceId] ?? SURFACE_TUNING[family].speed) * tireCompound.speed[family] * getWeatherTireScale(weather, tireCompound, surfaceId, 'speed') * wearPerformanceScale
  const surfaceAcceleration = (tuning.surfaceAccelerationScale?.[surfaceId] ?? SURFACE_TUNING[family].acceleration) * tireCompound.acceleration[family] * getWeatherTireScale(weather, tireCompound, surfaceId, 'acceleration') * wearPerformanceScale
  const traction = family === 'gravel' ? (tuning.gravelTraction || 1) : family === 'grass' ? (tuning.grassTraction || 1) : 1
  const rollingDrag = SURFACE_TUNING[family].rollingDrag * tireCompound.rollingDrag / traction

  let gear = 1
  let velocity = 0
  let elapsed = 0
  let timeInGear = 0
  let zeroToHundred = null
  let shiftUntil = 0
  const dt = 1 / 60
  for (let frame = 0; frame < 5400; frame += 1) {
    const speedKmh = velocity * 3.6
    let shifting = elapsed < shiftUntil
    // Shift points track the actual rev range, not a fixed road speed.
    if (!shifting && gear < driveConfig.maxGear
      && speedKmh >= getUpshiftSpeedKmh(gear, BASE_AUTO_SHIFT, BASE_GEAR_TUNING, family) * tuning.topSpeedScale * surfaceSpeed * ratioShiftScale
      && timeInGear >= getMinimumGearTime(BASE_AUTO_SHIFT.minGearTime[gear], ratio, driveConfig, tireShiftScale)) {
      gear += 1
      timeInGear = 0
      shiftUntil = elapsed + .1
    }
    shifting = elapsed < shiftUntil
    const gearWorkingSpeedKmh = getDownshiftSpeedKmh(gear, BASE_AUTO_SHIFT, BASE_GEAR_TUNING) * tuning.topSpeedScale * surfaceSpeed * ratioShiftScale
    const lowRpmRatio = gearWorkingSpeedKmh > 0 ? Math.min(1, Math.max(0, speedKmh / gearWorkingSpeedKmh)) : 1
    const lowRpmPower = LOW_RPM_POWER_FLOOR[gear] + (1 - LOW_RPM_POWER_FLOOR[gear]) * (lowRpmRatio ** 4)
    const topSpeed = Math.min(speedLimit, BASE_GEAR_TUNING[gear].topSpeed * tuning.topSpeedScale * ratioGearTopScale * surfaceSpeed)
    const acceleration = BASE_GEAR_TUNING[gear].acceleration * tuning.accelerationScale * surfaceAcceleration * ratioAccScale
    const response = acceleration * lowRpmPower * hardTireDriveScale(tireCompound.id, driveConfig.model, weather.id, speedKmh)
    let next = stepGearedDrive(velocity, topSpeed, BASE_GEAR_TUNING[gear].topSpeed * tuning.topSpeedScale * ratioGearTopScale * surfaceSpeed, response, dt, driveConfig)
    if (shifting) next = velocity * Math.max(.96, 1 - dt * .38)
    next *= Math.max(.76, 1 - dt * rollingDrag)
    velocity = next / (1 + .003 * dt)
    elapsed += dt
    timeInGear += dt
    if (zeroToHundred === null && velocity >= 100 / 3.6) zeroToHundred = elapsed
    if (!shifting && timeInGear > .5 && Math.abs(velocity * 3.6 - speedKmh) < .00001) break
  }
  return { acceleration: zeroToHundred, topSpeed: velocity * 3.6 }
}

const AE86_BEGINNER_TUNING = {
  vehicleSpeedCapKmh: 150,
  topSpeedScale: .86, accelerationScale: 1.18, boostMultiplier: 1.38,
  boostShiftTimeScale: .78, boostShiftDuration: .055, boostShiftDrag: .14,
  boostSteerScale: .9, boostGripScale: .95, boostRecoveryScale: .9,
  reverseSpeed: 12, reverseResponse: 5.2, brakeResponse: 2.55, roadBrakeDeceleration: 16,
  coastLowDrag: .018, coastHighDrag: .26, roadGrip: 6.4, highSpeedGrip: .68,
  cornerPowerLoss: .32, cornerTopSpeedLoss: .18, cornerThrottleDrag: 1, cornerRollingLoss: .22,
  driftGrip: 1.3, driftTurnBoost: 1.38, handbrakeYawKick: .34, handbrakeDrag: .3,
  steerInputRate: 7.2, steerReturnRate: 10.5, highSpeedSteerLoss: .48,
  oversteerThresholdKmh: 92, oversteerGrip: 1.35, yawResponse: 8.4,
  recoveryAssist: .82, cameraFeedback: .82,
}

const DRIVE_CONFIGS = {
  ae86: {
    id: 'ae86', model: 'ae86', name: 'AE86 街道新手', shortName: 'AE86 新手', tag: 'BEGINNER / RWD', badge: '86', color: '#e8ff47',
    portrait: new URL('./assets/vehicle-covers/ae86.webp', import.meta.url).href, caption: '轻巧的后驱街车，适合练刹车点和入弯节奏。',
    description: '转向比上一版更轻松，保留高速推头提示，适合作为第一台练习车。',
    maxGear: 5,
    headlights: HEADLIGHT_PROFILES.halogen,
    performance: {
      zeroToHundred: 7.4, drivetrain: '后轮驱动', role: '新手练习车',
      intro: '民用底子的轻量后驱车，转向反馈清楚、容错较高。适合学习刹车点、重心转移和基础手刹漂移。',
      surfaces: {
        asphalt: '完整动力与 150 km/h 基准极速，转向最稳定。',
        grass: '极速和加速保留 90%，转向与漂移力度降低 10%。',
        gravel: '极速和加速保留 80%，甩尾更外放，救车更困难。',
      },
    },
    tuning: {
      ...AE86_BEGINNER_TUNING,
      surfaceSpeedScale: { asphalt: 1, grass: .9, gravel: .8, ice: .83 },
      surfaceAccelerationScale: { asphalt: 1, grass: .9, gravel: .8, ice: .8 },
      surfaceSteerScale: { asphalt: 1, grass: .9, gravel: 1 },
      surfaceDriftPowerScale: { asphalt: 1, grass: .9, gravel: 1.16 },
      surfaceDriftGripScale: { asphalt: 1, grass: 1, gravel: .78 },
      surfaceDriftRecoveryScale: { asphalt: 1, grass: 1, gravel: .7 },
      surfaceGripScale: { asphalt: 1, grass: .9, gravel: .8, ice: .73 },
    },
  },
  delta_loose: {
    id: 'delta_loose', model: 'rally1', name: 'Rally1 最终甩尾', shortName: 'R1 甩尾', tag: 'FINAL / AWD', badge: 'R1', color: '#ffcb46',
    portrait: new URL('./assets/vehicle-covers/rally1.webp', import.meta.url).href, caption: '四驱拉力车出弯加速快，入弯前要留足刹车距离。',
    description: '最终交付版拉力车：普通转向保留上手难度，以强劲的低中速爆发加速换取性能优势。',
    maxGear: 6,
    headlights: HEADLIGHT_PROFILES.led,
    performance: {
      zeroToHundred: 4.2, drivetrain: '四轮驱动', role: '高性能拉力车',
      intro: '六速四驱拉力赛车，低中速爆发明显、高速维持能力强。极限更高，但高速入弯需要主动刹车和更准确的方向控制。',
      surfaces: {
        asphalt: '六档标准齿比可达 200 km/h，高速弯需要先减速。',
        grass: '极速、加速和转向保留 95%，仍能维持较高速度。',
        gravel: '动力与极速完整保留，抓地和救车能力不受 AE86 的限制。',
      },
    },
    tuning: {
      ...AE86_BEGINNER_TUNING, vehicleSpeedCapKmh: 200, topSpeedScale: 1.06, accelerationScale: 1.42, boostMultiplier: 1.62,
      boostShiftTimeScale: .72,
      coastLowDrag: .006, coastHighDrag: .075,
      cornerPowerLoss: .42, cornerTopSpeedLoss: .22, cornerThrottleDrag: .58, cornerRollingLoss: .14,
      brakeResponse: 2.45, roadBrakeDeceleration: 15.4, roadGrip: 5.35, highSpeedGrip: .58, driftGrip: .72, driftTurnBoost: 1.7,
      handbrakeYawKick: .59, handbrakeDrag: .22, steerInputRate: 6.2, steerReturnRate: 8.1,
      highSpeedSteerLoss: .54, oversteerThresholdKmh: 80, yawResponse: 6.2, recoveryAssist: .34,
      gravelTraction: 1.14, grassTraction: 1.04, cameraFeedback: 1.12,
      surfaceSpeedScale: { asphalt: 1, grass: .95, gravel: .9, ice: .93 },
      surfaceAccelerationScale: { asphalt: 1, grass: .95, gravel: .9, ice: .9 },
      surfaceSteerScale: { asphalt: 1, grass: .95, gravel: 1 },
      surfaceGripScale: { asphalt: 1, grass: .95, gravel: .9, ice: .82 },
    },
  },
  fe_redline: {
    id: 'fe_redline', model: 'fe', name: 'FE 红白方程式', shortName: 'FE 红线', tag: 'PRO / RWD', badge: 'FE', color: '#ed3434',
    portrait: new URL('./assets/vehicle-covers/fe.webp', import.meta.url).href, caption: '低重心方程式赛车，适合用干净的走线跑高速弯。',
    description: '红白配色的电动方程式赛车，以松油收头、强制动和走线速度见长；弯中给油后会逐渐推头，允许玩家在出弯前提前恢复动力。',
    maxGear: 6,
    headlights: HEADLIGHT_PROFILES.led,
    performance: {
      zeroToHundred: 3.1, drivetrain: '后轮电驱', role: '走线型方程式赛车',
      intro: '低重心、高下压力的封闭赛道赛车。高速弯由下压力支撑，入弯松油或制动后逐渐收紧路线，出弯可逐步恢复油门；持续满油仍会让线路变宽。',
      surfaces: {
        asphalt: '抓地和制动性能最完整，标准齿比极速约 240 km/h。',
        grass: '低底盘与光头胎不适应草地，动力、极速和转向明显下降。',
        gravel: '牵引与救车能力较弱，拉手刹后极易产生长距离侧滑。',
      },
    },
    tuning: {
      ...AE86_BEGINNER_TUNING,
      vehicleSpeedCapKmh: 240, topSpeedScale: 1.18, accelerationScale: 1.68, boostMultiplier: 1.28,
      boostShiftTimeScale: .68, boostSteerScale: .82, boostGripScale: .9, boostRecoveryScale: .78,
      brakeResponse: 1, brakeDeceleration: 26.4, brakeInputRate: 6.5, brakeReleaseRate: 10.5, lowSpeedBrakeScale: .55,
      coastLowDrag: .012, coastHighDrag: .11,
      roadGrip: 7.45, highSpeedGrip: .82, normalTurnScale: 1.0,
      lowSpeedTurnBoost: 1.4, lowSpeedTurnEndKmh: 100,
      coastTurnBoost: 1.18, throttleTurnScale: .72, throttleSteerBuildRate: 1.6, throttleSteerReleaseRate: 3.4,
      // Keep the v181 foot-brake calibration independent of normal steering.
      // Reducing base sensitivity must not silently reduce brake turn-in too.
      brakeTurnBaseScale: 1.1, brakeSteerBoost: 2.4, brakeGripBoost: 1.15,
      chassisAngularDamping: .9,
      cornerPowerLoss: .5, cornerTopSpeedLoss: .29, cornerThrottleDrag: .74, cornerRollingLoss: .18,
      driftGrip: .56, driftTurnBoost: 1.22, handbrakeYawKick: .2, handbrakeDrag: .38,
      handbrakeEngageRate: 1.85, handbrakeReleaseRate: 7.2, handbrakeEngageThreshold: .82, handbrakeSnapExponent: .78,
      // Request a tighter high-speed line; axle forces still bound the actual
      // turn. Brake steering has additional headroom, not a free yaw impulse.
      steerInputRate: 10.5, steerReturnRate: 13, highSpeedSteerLoss: .46,
      maxYawRateLow: 1.55, maxYawRateHigh: 1.05, brakeYawLimitScale: 2.2,
      oversteerThresholdKmh: 106, oversteerGrip: 1.48, yawResponse: 11.8, recoveryAssist: .22,
      cameraFeedback: 1.2,
      surfaceSpeedScale: { asphalt: 1, grass: .72, gravel: .68, ice: .70 },
      surfaceAccelerationScale: { asphalt: 1, grass: .7, gravel: .66, ice: .66 },
      surfaceSteerScale: { asphalt: 1, grass: .82, gravel: .78 },
      surfaceDriftPowerScale: { asphalt: 1.12, grass: 1.18, gravel: 1.28 },
      surfaceDriftGripScale: { asphalt: 1, grass: .78, gravel: .62 },
      surfaceDriftRecoveryScale: { asphalt: .82, grass: .58, gravel: .42 },
      surfaceGripScale: { asphalt: 1.05, grass: .68, gravel: .62, ice: .56 },
    },
  },
}

const DEFAULT_CAR_SETUP = {
  brakeForce: 1,
  gearRatio: 1,
  brakeBias: .6,
  powerLock: .30,
  absIntervention: .75,
  tireCompound: 'mediumSoft',
}

const LAUNCH_CONTROL = {
  chargeSeconds: 1,
  maxAccelerationBonus: 1.25,
  releaseDuration: 1.35,
  stationarySpeedKmh: 2,
}

const DEFAULT_GRAPHICS_SETTINGS = {
  fuelConsumption: true,
  tireConsumption: true,
  randomWeather: false,
  ghostEnabled: true,
  renderHeight: 1080,
  fieldOfView: 48,
  renderDistance: 900,
  adaptiveQuality: true,
  vehicleVolume: 65,
  vehicleOpacity: 100,
  cameraFeedback: 100,
}

const RENDER_HEIGHT_OPTIONS = [
  { value: 540, label: '流畅 · 540p' },
  { value: 720, label: '高清 · 720p' },
  { value: 900, label: '精细 · 900p' },
  { value: 1080, label: '全高清 · 1080p' },
]
const RENDER_DISTANCE_OPTIONS = [
  { value: 360, label: '近 · 360 m' },
  { value: 540, label: '中 · 540 m' },
  { value: 690, label: '远 · 690 m' },
  { value: 900, label: '极远 · 900 m' },
]

const formatLapTime = (seconds) => {
  if (!Number.isFinite(seconds)) return '--:--.---'
  const minutes = Math.floor(seconds / 60)
  const remaining = seconds - minutes * 60
  return `${minutes}:${remaining.toFixed(3).padStart(6, '0')}`
}

const formatDelta = (seconds) => {
  if (!Number.isFinite(seconds)) return '--.---'
  return `${seconds >= 0 ? '+' : '−'}${Math.abs(seconds).toFixed(3)}`
}

const RIVAL_PROFILES = [
  { id: 'nora', name: 'NORA', role: '稳健', color: '#5fc4df', maxSpeed: 160, cornerSpeed: 70, acceleration: 11.5, braking: 17.5, startGap: 11, lane: -2.2 },
  { id: 'mateo', name: 'MATEO', role: '均衡', color: '#f0b64d', maxSpeed: 178, cornerSpeed: 78, acceleration: 12.8, braking: 19.2, startGap: 20, lane: 2.1 },
  { id: 'sato', name: 'SATO', role: '进攻', color: '#df5364', maxSpeed: 195, cornerSpeed: 86, acceleration: 14.1, braking: 21, startGap: 29, lane: -.7 },
]

const getTrackProgressAt = (x, z, track) => {
  let closest = 0
  let best = Infinity
  for (let index = 0; index < track.surfaceSamples.length; index += 1) {
    const point = track.surfaceSamples[index]
    const distance = (x - point.x) ** 2 + (z - point.z) ** 2
    if (distance < best) { best = distance; closest = index }
  }
  return closest / track.surfaceSamples.length
}

const getTrackProgressNear = (x, z, track, hint = 0) => {
  const count = track.surfaceSamples.length
  let closest = hint
  let best = Infinity
  for (let offset = -22; offset <= 22; offset += 1) {
    const index = (hint + offset + count) % count
    const point = track.surfaceSamples[index]
    const distance = (x - point.x) ** 2 + (z - point.z) ** 2
    if (distance < best) { best = distance; closest = index }
  }
  if (best > (track.width * 3) ** 2) return Math.round(getTrackProgressAt(x, z, track) * count) % count
  return closest
}

const CONTROL_NAMES = {
  forward: '前进', back: '刹车 / 倒档', left: '左转', right: '右转', boost: '加速', drift: '手刹',
  downshift: '降档', upshift: '升档', lookRight: '向右观察', lookLeft: '向左观察', camera: '切换视角',
  gearLock: '锁定档位', headlights: '车灯', horn: '鸣笛',
}

const DEFAULT_BINDINGS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', boost: 'ShiftLeft', drift: 'Space',
  downshift: 'WheelDown', upshift: 'WheelUp', lookRight: 'KeyE', lookLeft: 'KeyQ', camera: 'KeyC',
  gearLock: 'KeyF', headlights: 'Digit1', horn: 'Digit2',
}

const DEFAULT_TOUCH_LAYOUT = {
  left: { x: 10, y: 84 }, right: { x: 25, y: 84 },
  boost: { x: 44, y: 84 }, drift: { x: 59, y: 84 },
  forward: { x: 89, y: 76 }, back: { x: 89, y: 89 },
  headlights: { x: 11, y: 65 }, reset: { x: 27, y: 65 },
}
const touchLabels = {...CONTROL_NAMES, reset:'重置车辆'}
const touchOnlyQuery = '(pointer: coarse) and (hover: none) and (not (any-pointer: fine))'

const instrumentItems=Object.fromEntries(Object.entries(instrumentNames).filter(([id])=>id!=='D').map(([id,label])=>['instrument-'+id,label]))
const layoutNames={...hudNames,...instrumentItems,...Object.fromEntries(Object.keys(DEFAULT_TOUCH_LAYOUT).map(key=>[key,touchLabels[key]]))}
const defaultLayout=Object.fromEntries(Object.keys(layoutNames).map(key=>[key,{}]))

const readPreference = (key, fallback) => {
  try {
    const value = JSON.parse(localStorage.getItem(key))
    return value && typeof value === 'object' ? { ...fallback, ...value } : fallback
  } catch { return fallback }
}

const readGraphicsPreference = () => {
  try {
    const current = JSON.parse(localStorage.getItem('gm-rally-graphics-v2'))
    const saved = current ?? JSON.parse(localStorage.getItem('gm-rally-graphics-v1'))
    if (!saved || typeof saved !== 'object') {
      const fixed1080 = new URLSearchParams(location.search).get('graphicsPreset') === 'fixed1080'
      return fixed1080 ? { ...DEFAULT_GRAPHICS_SETTINGS, renderHeight: 1080, adaptiveQuality: false } : DEFAULT_GRAPHICS_SETTINGS
    }
    const { targetFps, ...settings } = saved
    return {
      ...DEFAULT_GRAPHICS_SETTINGS, ...settings,
      ...((!current || targetFps !== undefined) && { renderHeight: 1080, renderDistance: 900, adaptiveQuality: true }),
      vehicleOpacity: current && Number.isFinite(saved.vehicleOpacity) ? THREE.MathUtils.clamp(saved.vehicleOpacity, 10, 100) : 100,
    }
  } catch { return DEFAULT_GRAPHICS_SETTINGS }
}

const readBindingsPreference = () => {
  try {
    const canonicalize = (code) => code === 'BrowserBack' ? 'Mouse3' : code === 'BrowserForward' ? 'Mouse4' : code
    const normalizeStoredBindings = (value) => Object.fromEntries(Object.entries(value || {}).map(([action, code]) => [action, canonicalize(code)]))
    const current = JSON.parse(localStorage.getItem('gm-rally-bindings-v6'))
    if (current && typeof current === 'object') return { ...DEFAULT_BINDINGS, ...normalizeStoredBindings(current) }
    const migrated = { ...DEFAULT_BINDINGS }
    const v5 = JSON.parse(localStorage.getItem('gm-rally-bindings-v5'))
    const v4 = JSON.parse(localStorage.getItem('gm-rally-bindings-v4'))
    if (v5 && typeof v5 === 'object') Object.assign(migrated, normalizeStoredBindings(v5))
    else if (v4 && typeof v4 === 'object') Object.assign(migrated, normalizeStoredBindings(v4))
    if (migrated.boost === 'BracketLeft' || migrated.boost === 'BracketRight') migrated.boost = 'Mouse3'
    for (const key of ['gm-rally-bindings-v5', 'gm-rally-bindings-v4', 'gm-rally-bindings-v3', 'gm-rally-bindings-v2', 'gm-rally-bindings-v1']) {
      const legacy = JSON.parse(localStorage.getItem(key))
      if (!legacy || typeof legacy !== 'object') continue
      Object.entries(legacy).forEach(([action, code]) => {
        const canonicalCode = canonicalize(code)
        const newestStored = v5 && typeof v5 === 'object' ? v5 : v4
        const currentWasNotCustomized = !newestStored || !(action in newestStored) || migrated[action] === DEFAULT_BINDINGS[action]
        if (action in DEFAULT_BINDINGS && currentWasNotCustomized && (canonicalCode === 'Mouse3' || canonicalCode === 'Mouse4')) migrated[action] = canonicalCode
      })
    }
    return migrated
  } catch { return DEFAULT_BINDINGS }
}

const keyLabel = (code) => {
  const labels = {
    Space: '空格', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl',
    AltLeft: 'Alt', AltRight: 'Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    Backspace: '退格', Enter: 'Enter', Tab: 'Tab', CapsLock: 'Caps', Escape: 'Esc',
    WheelUp: '滚轮上', WheelDown: '滚轮下',
    Mouse0: '鼠标左键', Mouse1: '鼠标中键', Mouse2: '鼠标右键', Mouse3: '鼠标侧键 1', Mouse4: '鼠标侧键 2',
  }
  if (labels[code]) return labels[code]
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  return code.replace(/Left$|Right$/, '')
}

const normalizeCode = (code) => {
  if (code === '[') return 'BracketLeft'
  if (code === ']') return 'BracketRight'
  if (code === 'BrowserBack') return 'Mouse3'
  if (code === 'BrowserForward') return 'Mouse4'
  if (code === 'ShiftRight') return 'ShiftLeft'
  if (code === 'ControlRight') return 'ControlLeft'
  if (code === 'AltRight') return 'AltLeft'
  return code
}

class RallyErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false } }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="rally-fallback">
        <span>3D RACE UNAVAILABLE</span>
        <strong>这台设备暂时无法载入赛道。</strong>
        <button onClick={() => window.location.reload()}>重新载入游戏</button>
      </div>
    )
  }
}

// Draw speed lines together with the track, without 36 independently animated DOM layers.
function SpeedWind({ motion }) {
  const mesh = useRef()
  const uniforms = useMemo(() => ({
    viewport: {value: new THREE.Vector2()}, phase: {value: 0},
    strength: {value: 0}, boost: {value: 0},
  }), [])
  useFrame(({size}, dt) => {
    const {speed, accelerating, boosting} = motion.current
    const target = THREE.MathUtils.clamp((speed - 28) / 112, 0, 1) * (boosting ? .9 : accelerating ? 1 : .18)
    uniforms.strength.value = THREE.MathUtils.lerp(uniforms.strength.value, target, 1 - Math.exp(-dt * 16))
    uniforms.phase.value = (uniforms.phase.value + dt / (boosting ? .38 : .54)) % 1
    uniforms.boost.value = Number(boosting)
    uniforms.viewport.value.set(size.width, size.height)
    mesh.current.visible = uniforms.strength.value > .001
  }, .6)
  return <instancedMesh ref={mesh} args={[null,null,36]} frustumCulled={false} renderOrder={1000}>
    <planeGeometry args={[1,1]}/>
    <shaderMaterial uniforms={uniforms} transparent depthTest={false} depthWrite={false} toneMapped={false}
      vertexShader={`
        uniform vec2 viewport;
        uniform float phase, strength, boost;
        varying float alpha;
        void main() {
          float i = float(gl_InstanceID);
          float t = fract(phase + mod(i,9.0) * .055 / mix(.54,.38,boost));
          float angle = radians(i * 10.0 + mod(i,3.0) * 3.0);
          vec2 dir = vec2(cos(angle),-sin(angle));
          float distancePx = mix(.09 * min(viewport.x,viewport.y), .72 * max(viewport.x,viewport.y),t);
          float lengthPx = (34.0 + mod(i,5.0)*17.0) * mix(.3,mix(2.25,2.8,boost),t);
          vec2 px = dir * (distancePx + uv.x * lengthPx) + vec2(-dir.y,dir.x)*position.y*mix(1.5,1.7,boost);
          gl_Position = vec4(2.0*px/viewport,0.0,1.0);
          alpha = uv.x * strength * .72 * mix(.82,.78,boost) * (t < .24 ? t*.34/.24 : mix(.34,.92,(t-.24)/.76));
          if (boost > .5 && mod(i,4.0)==3.0) alpha = 0.0;
        }`}
      fragmentShader={`
        uniform float boost;
        varying float alpha;
        void main() { gl_FragColor = vec4(mix(vec3(.863,.945,1.0),vec3(1.0,.937,.745),boost),alpha); }`}/>
  </instancedMesh>
}

function RaceFrameLoop({ running, preview, trackId, ready, weather, night }) {
  const advance = useThree(state => state.advance)
  const clock = useThree(state => state.clock)
  const draw = useRef(false)
  const sample = useRef({ start: 0, frames: 0, ms: 0, worst: 0 })
  const lastPresented = useRef(null)
  useEffect(() => {
    lastPresented.current = null
    if (!running) {
      if (ready) {
        draw.current = true
        advance(clock.elapsedTime, false)
        draw.current = false
      }
      return
    }
    let frame, previous
    let simulationTime = clock.elapsedTime
    const tick = timestamp => {
      // A parked background only needs one frame after the grid is ready.
      // Leave the GPU available to the interactive showroom.
      if (preview && showroomWait()>0){frame=requestAnimationFrame(tick);return}
      if (!preview) frame = requestAnimationFrame(tick)
      // All systems follow the display timestamp. A late callback may advance
      // several small simulation steps, but only the final pose goes to the GPU.
      stepDisplayFrame(previous, timestamp, (dt, present) => {
        simulationTime += dt
        draw.current = present
        advance(simulationTime, false)
      })
      previous = timestamp
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [advance, clock, running, preview, ready])
  const { gl: renderer } = useThree()
  const rainPass = useMemo(() => weather.kind === 'rain' ? createDrivingRainPass() : null, [weather.kind])
  useEffect(() => () => rainPass?.dispose(), [rainPass])
  const gpu = useMemo(() => {
    const context = renderer.getContext()
    const extension = context.getExtension('WEBGL_debug_renderer_info')
    return String(context.getParameter(extension ? extension.UNMASKED_RENDERER_WEBGL : context.RENDERER)).replace(/^ANGLE \(/, '').replace(/ Direct3D11.*$/, '')
  }, [renderer])
  const lastShadow = useRef(-Infinity)
  const caster = useRef(null)
  const shadowPose = useRef({x:Infinity,y:Infinity,z:Infinity,xx:0,xz:0})
  useLayoutEffect(() => {
    const shadows = renderer.shadowMap
    const automatic = shadows.autoUpdate
    shadows.autoUpdate = false
    lastShadow.current = -Infinity
    caster.current = null
    return () => { shadows.autoUpdate = automatic }
  }, [renderer, trackId])
  useEffect(() => { lastPresented.current = null }, [running, preview, trackId, ready])
  useFrame(({ gl, scene, camera }) => {
    if (!ready || !draw.current) return
    const time = performance.now()
    const frameTime = document.timeline.currentTime ?? time
    // The 310 m sun map has ~30 cm texels. Reuse it between sub-texel
    // movements, with a periodic refresh for scenery and setup changes.
    const age = frameTime - lastShadow.current
    if (gl.shadowMap.enabled && age >= 1000 / 30 - .5) {
      const car = caster.current ||= scene.getObjectByName('PlayerShadowPose')
      const m = car?.matrixWorld.elements, pose = shadowPose.current
      if (age >= 350 || (m && (Math.abs(m[12]-pose.x)+Math.abs(m[13]-pose.y)+Math.abs(m[14]-pose.z) >= .18 ||
        Math.abs(m[0]-pose.xx)+Math.abs(m[2]-pose.xz) >= .035))) {
        gl.shadowMap.needsUpdate = true
        lastShadow.current = frameTime
        if (m) { pose.x=m[12]; pose.y=m[13]; pose.z=m[14]; pose.xx=m[0]; pose.xz=m[2] }
      }
    }
    gl.render(scene, camera)
    const { calls, triangles } = gl.info.render
    if (rainPass) rainPass.draw(gl, clock.elapsedTime, weather.id, night)
    const stats = sample.current
    if (lastPresented.current === null) {
      stats.start = time
      stats.frames = 0
      stats.ms = 0
      stats.worst = 0
    } else stats.worst = Math.max(stats.worst, frameTime - lastPresented.current)
    lastPresented.current = frameTime
    stats.frames++
    stats.ms += performance.now() - time
    if (time - stats.start >= 1000) {
      window.dispatchEvent(new CustomEvent('rally-render-stats', { detail: {
        fps: Math.round(stats.frames * 1000 / (time - stats.start)),
        calls: calls + (rainPass ? 1 : 0), triangles: triangles + (rainPass ? 1 : 0),
        buffer: gl.domElement.width + '×' + gl.domElement.height,
        cpu: (stats.ms / stats.frames).toFixed(1), worst: Math.round(stats.worst), gpu,
      } }))
      sample.current = { start: time, frames: 0, ms: 0, worst: 0 }
    }
  }, 1)
  return null
}

// Actual completed renderer submissions, not a separate browser RAF counter.
function FpsMeter({ paused }) {
  const [stats, setStats] = useState({ fps: 0, calls: 0, triangles: 0, cpu: 0 })
  const diagnostic = new URLSearchParams(window.location.search).has('perf')
  useEffect(() => {
    const update = event => setStats(event.detail)
    window.addEventListener('rally-render-stats', update)
    return () => window.removeEventListener('rally-render-stats', update)
  }, [])
  return (
    <LayoutItem name="fps"><div className="fps-meter" title={stats.gpu}>
      {paused ? '赛道渲染已暂停' : `${stats.fps} 帧/秒`}{diagnostic && ` · Draw ${stats.calls} · ${Math.round(stats.triangles / 1000)}k 三角形 · ${stats.buffer || '…'} · 绘制提交 ${stats.cpu}ms · 最长帧 ${stats.worst ?? 0}ms · ${stats.gpu || 'GPU 检测中'}`}
    </div></LayoutItem>
  )
}

const AUDIO_ASSETS = {
  ae86Engine: new URL('./audio/engine/ae86/selected-performance-006-loop.wav', import.meta.url).href,
  rallyEngine: new URL('./audio/engine/rally1/user-4age-rally-loop.wav', import.meta.url).href,
  surfaces: {
    asphalt: {
      roll: new URL('./audio/surface/asphalt-skid.wav', import.meta.url).href,
      drift: new URL('./audio/surface/asphalt-skid.wav', import.meta.url).href,
    },
    grass: {
      roll: new URL('./audio/surface/grass-roll-selected-2.mp3', import.meta.url).href,
      drift: new URL('./audio/surface/grass-drift-selected-3.mp3', import.meta.url).href,
    },
    gravel: {
      roll: new URL('./audio/surface/gravel-roll-selected-4.mp3', import.meta.url).href,
      drift: new URL('./audio/surface/gravel-drift-selected-5.mp3', import.meta.url).href,
    },
    packedSnow: {
      roll: new URL('./audio/surface/packed-snow-roll.ogg', import.meta.url).href,
      drift: new URL('./audio/surface/packed-snow-slide.ogg', import.meta.url).href,
    },
    looseSnow: {
      roll: new URL('./audio/surface/loose-snow-roll.ogg', import.meta.url).href,
      drift: new URL('./audio/surface/loose-snow-slide.ogg', import.meta.url).href,
    },
    ice: { drift: new URL('./audio/surface/ice-scuff.ogg', import.meta.url).href },
  },
  horn: new URL('./audio/effects/horn.wav', import.meta.url).href,
}

const SURFACE_AUDIO_PROFILES = {
  asphalt: { driftGain: .04, slideGain: .02, rollGain: 0 },
  grass: { driftGain: .05, slideGain: .02, rollGain: .11 },
  gravel: { driftGain: .1, slideGain: .05, rollGain: .13 },
  packedSnow: { slideGain: .105, rollGain: .105 },
  looseSnow: { slideGain: .095, rollGain: .115 },
  ice: { slideGain: .078, rollGain: 0 },
}

async function loadVehicleSound(context,url) {
  const response=await fetch(url)
  if(!response.ok)throw new Error(`Audio load failed: ${response.status}`)
  return context.decodeAudioData(await response.arrayBuffer())
}

function vehicleLoop(buffer,destination) {
  const context=destination.context,source=context.createBufferSource(),gain=context.createGain()
  source.buffer=buffer
  source.loop=true
  gain.gain.value=0
  source.connect(gain).connect(destination)
  source.start()
  return {source,gain}
}

function useVehicleAudio(active, telemetry, driveConfig, vehicleVolume, snowCourse) {
  const audio = useRef(null)
  const [session,setSession]=useState(null)
  const lastAudioGear = useRef(telemetry.gear)

  useEffect(() => {
    const unlockAudio = () => {
      if (!audio.current) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext
        if (!AudioContextClass) return
        const context = new AudioContextClass()
        const master = context.createGain()
        const compressor = context.createDynamicsCompressor()
        master.gain.value = 0
        compressor.threshold.value = -18
        compressor.knee.value = 16
        compressor.ratio.value = 5
        master.connect(compressor).connect(context.destination)

        const engineFilter = context.createBiquadFilter()
        engineFilter.type = 'lowpass'
        engineFilter.frequency.value = 2200
        engineFilter.Q.value = .55
        engineFilter.connect(master)

        const asphaltFilter = context.createBiquadFilter()
        asphaltFilter.type = 'lowpass'
        asphaltFilter.frequency.value = 1900
        asphaltFilter.Q.value = .45
        asphaltFilter.connect(master)

        const grassFilter = context.createBiquadFilter()
        grassFilter.type = 'lowpass'
        grassFilter.frequency.value = 920
        grassFilter.Q.value = .35
        grassFilter.connect(master)

        const soundState = { context, master, engineFilter, asphaltFilter, grassFilter, engineVoices: null, surfaceVoices: {}, hornVoice: null }
        audio.current = soundState
        setSession(soundState)

        Promise.all([
          AUDIO_ASSETS.ae86Engine, AUDIO_ASSETS.rallyEngine, AUDIO_ASSETS.surfaces.asphalt.roll, AUDIO_ASSETS.horn,
        ].map(url=>loadVehicleSound(context,url))).then(([ae86Buffer,rallyBuffer,asphaltBuffer,hornBuffer]) => {
          if (audio.current !== soundState || context.state === 'closed') return
          soundState.engineVoices = {
            ae86: vehicleLoop(ae86Buffer, engineFilter),
            rally: vehicleLoop(rallyBuffer, engineFilter),
          }
          soundState.surfaceVoices.asphalt = { roll: vehicleLoop(asphaltBuffer,asphaltFilter), drift: vehicleLoop(asphaltBuffer,asphaltFilter) }
          soundState.hornVoice = vehicleLoop(hornBuffer, master)
        }).catch((error) => console.warn('Vehicle audio assets unavailable', error))
      }
      if (audio.current?.context.state === 'suspended') audio.current.context.resume()
    }
    window.addEventListener('pointerdown', unlockAudio, { passive: true })
    window.addEventListener('keydown', unlockAudio)
    return () => {
      window.removeEventListener('pointerdown', unlockAudio)
      window.removeEventListener('keydown', unlockAudio)
      if (audio.current) {
        const sound = audio.current
        const sampleSources = sound.engineVoices ? [sound.engineVoices.ae86.source, sound.engineVoices.rally.source] : []
        const asphalt=sound.surfaceVoices.asphalt
        if(asphalt)sampleSources.push(asphalt.roll.source,asphalt.drift.source)
        if (sound.hornVoice) sampleSources.push(sound.hornVoice.source)
        sampleSources.forEach((source) => { try { source.stop() } catch {} })
        sound.context.close()
        audio.current = null
      }
    }
  }, [])

  useEffect(()=>{
    if(!session)return
    let current=true
    const names=snowCourse?['packedSnow','looseSnow','ice']:['grass','gravel']
    for(const name of names){
      const {roll,drift}=AUDIO_ASSETS.surfaces[name]
      Promise.all([roll && loadVehicleSound(session.context,roll),loadVehicleSound(session.context,drift)])
        .then(([rolling,sliding])=>{
          if(!current)return
          const output=name==='grass'?session.grassFilter:session.master
          session.surfaceVoices[name]={roll:rolling && vehicleLoop(rolling,output),drift:vehicleLoop(sliding,output)}
        }).catch(error=>console.warn('Tyre audio unavailable',name,error))
    }
    return ()=>{
      current=false
      for(const name of names){
        const pair=session.surfaceVoices[name]
        if(!pair)continue
        for(const voice of Object.values(pair))if(voice){
          voice.source.stop();voice.source.disconnect();voice.gain.disconnect()
        }
        delete session.surfaceVoices[name]
      }
    }
  },[session,snowCourse])

  useEffect(() => {
    const sound = audio.current
    if (!sound) return
    const now = sound.context.currentTime
    const volumeScale = Math.pow(THREE.MathUtils.clamp(vehicleVolume / 100, 0, 1), 1.18) * 1.8
    sound.master.gain.setTargetAtTime(volumeScale, now, .05)
    const family = snowCourse ? ({grass:'looseSnow',gravel:'packedSnow',ice:'ice',asphalt:'asphalt'})[telemetry.surface] : surfaceFamily(telemetry.surface)
    const surfaceName = SURFACE_AUDIO_PROFILES[family] ? family : 'asphalt'
    const surfaceProfile = SURFACE_AUDIO_PROFILES[surfaceName]
    const rpm = THREE.MathUtils.clamp(telemetry.rpm || 0, 0, 1)
    const throttle = telemetry.accelerating ? 1 : 0
    const boost = telemetry.boosting ? 1 : 0
    const speedFactor = THREE.MathUtils.clamp((telemetry.speed || 0) / 105, 0, 1)
    if (sound.engineVoices) {
      const hasEngineLoad = throttle || boost || telemetry.speed > 2
      const engineLevel = active && hasEngineLoad ? .018 + throttle * .07 + rpm * .035 + boost * .025 + speedFactor * .018 : 0
      const isRally = driveConfig.model === 'rally1'
      const gearShift = Number.isInteger(telemetry.gear) && Number.isInteger(lastAudioGear.current) && telemetry.gear !== lastAudioGear.current
      lastAudioGear.current = telemetry.gear
      const ae86Level = isRally ? 0 : engineLevel * 1.5
      if (gearShift && !isRally) {
        sound.engineVoices.ae86.gain.gain.cancelScheduledValues(now)
        sound.engineVoices.ae86.gain.gain.setTargetAtTime(ae86Level * .42, now, .035)
        sound.engineVoices.ae86.gain.gain.setTargetAtTime(ae86Level, now + .06, .055)
      } else {
        sound.engineVoices.ae86.gain.gain.setTargetAtTime(ae86Level, now, .1)
      }
      sound.engineVoices.ae86.source.playbackRate.setTargetAtTime(.78 + rpm * .46 + throttle * .04, now, .08)
      const rallyVoice = sound.engineVoices.rally
      const rallyLevel = isRally ? engineLevel * .3 : 0
      const rallyRate = .88 + rpm * .42 + throttle * .065 + boost * .045
      if (gearShift && isRally) {
        rallyVoice.gain.gain.cancelScheduledValues(now)
        rallyVoice.gain.gain.setTargetAtTime(rallyLevel * .42, now, .035)
        rallyVoice.gain.gain.setTargetAtTime(rallyLevel, now + .06, .055)
        rallyVoice.source.playbackRate.cancelScheduledValues(now)
        rallyVoice.source.playbackRate.setTargetAtTime(Math.max(.78, rallyRate - .1), now, .035)
        rallyVoice.source.playbackRate.setTargetAtTime(rallyRate + .1, now + .06, .055)
      } else {
        rallyVoice.gain.gain.setTargetAtTime(rallyLevel, now, .075)
        rallyVoice.source.playbackRate.setTargetAtTime(rallyRate, now, .07)
      }
      sound.engineFilter.frequency.setTargetAtTime((isRally ? 2350 : 2600) + rpm * 1650 + throttle * 180 + boost * 460, now, .08)
    }

    const frozenSurface = snowCourse && surfaceName !== 'asphalt'
    const brakeSlip = Math.max(telemetry.frontBrakeSlip || 0, telemetry.rearBrakeSlip || 0)
    const snowSlip = Math.max(telemetry.tyreSideSlip || 0, THREE.MathUtils.smoothstep(brakeSlip,.2,.8)) * THREE.MathUtils.smoothstep(telemetry.speed,2,14)
    const driftLevel = frozenSurface ? snowSlip*surfaceProfile.slideGain : telemetry.drifting ? surfaceProfile.driftGain : telemetry.oversteering ? surfaceProfile.slideGain : 0
    const rollLevel = surfaceProfile.rollGain * (frozenSurface ? Math.sqrt(speedFactor)*(1-.35*snowSlip) : speedFactor)
    if (sound.surfaceVoices) {
      const brakeSkid = telemetry.speed > 7 ? THREE.MathUtils.clamp((brakeSlip - .18) / .65, 0, 1) * (.07 + speedFactor * .09) : 0
      sound.asphaltFilter.frequency.setTargetAtTime(1250 + speedFactor * 450, now, .08)
      sound.grassFilter.frequency.setTargetAtTime(760 + speedFactor * 420, now, .09)
      Object.entries(sound.surfaceVoices).forEach(([name, voices]) => {
        const selected = active && surfaceName === name
        const driftGain = selected ? Math.max(driftLevel, name === 'asphalt' ? brakeSkid : 0) : 0
        const rate = name === 'grass' ? .58 + speedFactor * .42 : name === 'gravel' ? .68 + speedFactor * .82 : .82 + speedFactor * .38
        voices.roll?.source.playbackRate.setTargetAtTime(rate, now, .07)
        voices.drift.source.playbackRate.setTargetAtTime(rate, now, .06)
        voices.roll?.gain.gain.setTargetAtTime(selected && (frozenSurface || !telemetry.drifting) ? rollLevel : 0, now, .06)
        voices.drift.gain.gain.setTargetAtTime(driftGain, now, snowCourse ? .09 : .045)
      })
    }
    if (sound.hornVoice) sound.hornVoice.gain.gain.setTargetAtTime(active && telemetry.horn ? .21 : 0, now, .028)
  }, [active, telemetry, driveConfig.model, vehicleVolume,snowCourse])
}

function useDriveControls(active, bindings, onCameraToggle) {
  const state = useRef({ forward: false, back: false, left: false, right: false, boost: false, drift: false, downshift: false, upshift: false, lookRight: false, lookLeft: false, camera: false, gearLock: false, headlights: false, horn: false, backPulse: 0, downshiftPulse: 0, upshiftPulse: 0, gearLockPulse: 0, headlightsPulse: 0 })
  const inputStore = useMemo(() => createDriveInputStore(state.current), [])
  const lastSideButtonEventAt = useRef(0)

  useEffect(() => {
    const isInterfaceTarget = (event) => event.target instanceof Element && Boolean(event.target.closest('button, input, select, textarea, a, [role="button"], [role="dialog"]'))
    const getControl = (eventCode) => Object.entries(bindings).find(([action, bindingCode]) => {
      const normalizedEvent = normalizeCode(eventCode)
      const normalizedBinding = normalizeCode(bindingCode)
      if (action === 'boost' && normalizedBinding === 'Mouse3' && ['Mouse3', 'BracketLeft', 'BracketRight'].includes(normalizedEvent)) return true
      return normalizedEvent === normalizedBinding
    })?.[0]
    const update = (event, value, inputCode = event.code) => {
      // UI clicks must not drive, but a release over UI must still clear a
      // brake/accelerator pressed on the canvas. Otherwise braking can stick.
      if (value && inputCode?.startsWith('Mouse') && isInterfaceTarget(event)) return
      const control = getControl(inputCode)
      if (!active || !control) return
      event.preventDefault()
      const normalizedInput = normalizeCode(inputCode)
      if (normalizedInput === 'Mouse3' || normalizedInput === 'Mouse4') {
        lastSideButtonEventAt.current = performance.now()
        event.stopPropagation()
        event.stopImmediatePropagation?.()
      }
      const source = `${normalizedInput.startsWith('Mouse') ? 'mouse' : 'key'}:${normalizedInput}`
      if (inputStore.set(control, source, value) && control === 'camera') onCameraToggle()
    }
    const keyboardCode = (event) => event.code && event.code !== 'Unidentified' ? event.code : event.key
    const down = (event) => update(event, true, keyboardCode(event))
    const up = (event) => update(event, false, keyboardCode(event))
    const syncMouse = (event) => {
      if (event.pointerType && event.pointerType !== 'mouse' || event.sourceCapabilities?.firesTouchEvents) return
      inputStore.reconcileMouseButtons(event.buttons)
    }
    const mouseDown = (event) => {
      if (event.sourceCapabilities?.firesTouchEvents) return
      syncMouse(event)
      update(event, true, `Mouse${event.button}`)
    }
    const mouseUp = (event) => {
      if (event.sourceCapabilities?.firesTouchEvents) return
      update(event, false, `Mouse${event.button}`)
      syncMouse(event)
    }
    const pointerDown = (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return
      syncMouse(event)
      update(event, true, `Mouse${event.button}`)
      if (active && getControl(`Mouse${event.button}`) && !isInterfaceTarget(event)) {
        try { event.target?.setPointerCapture?.(event.pointerId) } catch { /* detached target */ }
      }
    }
    const pointerUp = (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return
      update(event, false, `Mouse${event.button}`)
      syncMouse(event)
    }
    const cancelPointer = (event) => inputStore.releasePrefix(event.pointerType === 'mouse' ? 'mouse:' : `touch:${event.pointerId}:`)
    const wheel = (event) => {
      const control = getControl(event.deltaY < 0 ? 'WheelUp' : 'WheelDown')
      if (!active || !['downshift', 'upshift'].includes(control)) return
      event.preventDefault()
      state.current[`${control}Pulse`] += 1
    }
    const blockMouseDefault = (event) => {
      if (isInterfaceTarget(event)) return
      if (active && getControl(`Mouse${event.button}`)) {
        event.preventDefault()
        event.stopPropagation()
        event.stopImmediatePropagation?.()
      }
    }
    const clear = () => inputStore.clear()
    const visibilityChanged = () => { if (document.visibilityState === 'hidden') clear() }
    window.addEventListener('keydown', down, { passive: false })
    window.addEventListener('keyup', up, { passive: false })
    window.addEventListener('mousedown', mouseDown, { passive: false, capture: true })
    window.addEventListener('mouseup', mouseUp, { passive: false, capture: true })
    window.addEventListener('pointerdown', pointerDown, { passive: false, capture: true })
    window.addEventListener('pointerup', pointerUp, { passive: false, capture: true })
    window.addEventListener('pointermove', syncMouse, { passive: true, capture: true })
    window.addEventListener('mousemove', syncMouse, { passive: true, capture: true })
    window.addEventListener('wheel', wheel, { passive: false, capture: true })
    window.addEventListener('auxclick', blockMouseDefault, { passive: false, capture: true })
    window.addEventListener('click', blockMouseDefault, { passive: false, capture: true })
    window.addEventListener('contextmenu', blockMouseDefault, { passive: false, capture: true })
    window.addEventListener('blur', clear)
    window.addEventListener('pointercancel', cancelPointer, true)
    document.addEventListener('visibilitychange', visibilityChanged)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('mousedown', mouseDown, true)
      window.removeEventListener('mouseup', mouseUp, true)
      window.removeEventListener('pointerdown', pointerDown, true)
      window.removeEventListener('pointerup', pointerUp, true)
      window.removeEventListener('pointermove', syncMouse, true)
      window.removeEventListener('mousemove', syncMouse, true)
      window.removeEventListener('wheel', wheel, true)
      window.removeEventListener('auxclick', blockMouseDefault, true)
      window.removeEventListener('click', blockMouseDefault, true)
      window.removeEventListener('contextmenu', blockMouseDefault, true)
      window.removeEventListener('blur', clear)
      window.removeEventListener('pointercancel', cancelPointer, true)
      document.removeEventListener('visibilitychange', visibilityChanged)
      clear()
    }
  }, [active, bindings, onCameraToggle])

  useEffect(() => {
    const usesBrowserSideButton = active && Object.values(bindings).some((code) => ['Mouse3', 'Mouse4'].includes(normalizeCode(code)))
    if (!usesBrowserSideButton) return undefined
    const guardState = { rallySideButtonGuard: true }
    window.history.pushState(guardState, '', window.location.href)
    let fallbackReleaseTimer = 0
    const keepGameOpen = () => {
      if (performance.now() - lastSideButtonEventAt.current > 100) {
        const control = Object.entries(bindings).find(([, code]) => normalizeCode(code) === 'Mouse3')?.[0]
        if (control) {
          if (inputStore.set(control, 'fallback:Mouse3', true) && control === 'camera') onCameraToggle()
          window.clearTimeout(fallbackReleaseTimer)
          fallbackReleaseTimer = window.setTimeout(() => { inputStore.set(control, 'fallback:Mouse3', false) }, 160)
        }
      }
      window.history.pushState(guardState, '', window.location.href)
    }
    window.addEventListener('popstate', keepGameOpen)
    return () => {
      window.clearTimeout(fallbackReleaseTimer)
      inputStore.releasePrefix('fallback:')
      window.removeEventListener('popstate', keepGameOpen)
    }
  }, [active, bindings, onCameraToggle])

  const touch = (name, value, source = `touch:legacy:${name}`) => {
    if (value && !active) return
    if (inputStore.set(name, source, value) && name === 'camera') onCameraToggle()
  }
  return { state, touch }
}

function Forest() {
  const trunks = useRef()
  const crowns = useRef()
  const crownTops = useRef()
  const trees = useMemo(() => {
    const items = []
    let seed = 17
    const random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
    for (let i = 0; i < 190; i += 1) {
      const x = random() * 132 - 174
      const z = random() * 128 - 162
      if (Math.abs(z + 95) < 10 && x > -130) continue
      if (LANDMARKS.some((item) => Math.hypot(x - item.position[0], z - item.position[2]) < 15)) continue
      const scale = .72 + random() * 1.5
      items.push({ x, z, scale, rotation: random() * Math.PI })
    }
    return items
  }, [])

  useEffect(() => {
    const matrix = new THREE.Matrix4()
    const quat = new THREE.Quaternion()
    const pos = new THREE.Vector3()
    const scale = new THREE.Vector3()
    trees.forEach((tree, i) => {
      quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), tree.rotation)
      pos.set(tree.x, tree.scale * .75, tree.z)
      scale.set(.32 * tree.scale, 1.5 * tree.scale, .32 * tree.scale)
      matrix.compose(pos, quat, scale)
      trunks.current.setMatrixAt(i, matrix)
      pos.set(tree.x, 2.35 * tree.scale, tree.z)
      scale.set(1.2 * tree.scale, 2.4 * tree.scale, 1.2 * tree.scale)
      matrix.compose(pos, quat, scale)
      crowns.current.setMatrixAt(i, matrix)
      pos.set(tree.x, 3.25 * tree.scale, tree.z)
      scale.set(.72 * tree.scale, 1.45 * tree.scale, .72 * tree.scale)
      matrix.compose(pos, quat, scale)
      crownTops.current.setMatrixAt(i, matrix)
    })
    trunks.current.instanceMatrix.needsUpdate = true
    crowns.current.instanceMatrix.needsUpdate = true
    crownTops.current.instanceMatrix.needsUpdate = true
  }, [trees])

  return (
    <group>
      <instancedMesh ref={trunks} args={[null, null, trees.length]} castShadow receiveShadow>
        <cylinderGeometry args={[.5, .68, 1, 6]} />
        <meshStandardMaterial color="#3c342d" roughness={1} flatShading />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[null, null, trees.length]} castShadow>
        <coneGeometry args={[1, 2.4, 7]} />
        <meshStandardMaterial color="#234f42" roughness={.96} flatShading />
      </instancedMesh>
      <instancedMesh ref={crownTops} args={[null, null, trees.length]} castShadow>
        <coneGeometry args={[1, 2.1, 6]} />
        <meshStandardMaterial color="#173b33" roughness={.98} flatShading />
      </instancedMesh>
    </group>
  )
}

function RoadNetwork() {
  const segments = [
    [0, .015, 0, 16, 220, 0, 'road'],
    [-55, .02, -95, 14, 112, Math.PI / 2, 'forest'],
    [55, .021, -40, 16, 112, Math.PI / 2, 'track'],
    [37.5, .02, 110, 14, 77, Math.PI / 2, 'gravel'],
  ]
  return (
    <group>
      {segments.map(([x, y, z, width, length, rotation, surface], index) => (
        <group key={index} position={[x, y, z]} rotation={[0, rotation, 0]}>
          <mesh position={[0, -.006, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[width + 2.4, length + 1.6]} />
            <meshStandardMaterial color={surface === 'gravel' ? '#776247' : surface === 'forest' ? '#38463b' : '#4a443c'} roughness={1} flatShading />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[width, length]} />
            <meshStandardMaterial color={surface === 'gravel' ? '#927858' : '#22272b'} roughness={surface === 'gravel' ? 1 : .92} flatShading />
          </mesh>
          {surface !== 'gravel' && Array.from({ length: Math.max(2, Math.floor(length / 8)) }).map((_, i) => (
            <mesh key={i} position={[0, .012, -length / 2 + 4 + i * 8]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[.18, 3.5]} />
              <meshBasicMaterial color="#d5d0b7" transparent opacity={.5} />
            </mesh>
          ))}
          {surface !== 'gravel' && Array.from({ length: Math.max(2, Math.floor(length / 5)) }).flatMap((_, i) => [-1, 1].map((side) => (
            <mesh key={`${i}-${side}`} position={[side * (width / 2 + .24), .02, -length / 2 + 2.5 + i * 5]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[.5, 2.7]} />
              <meshBasicMaterial color={surface === 'track' ? (i % 2 ? '#f4f0df' : '#ec4e3f') : (i % 2 ? '#f0eadb' : '#d8ff48')} />
            </mesh>
          )))}
        </group>
      ))}
    </group>
  )
}

function GravelInfield({ track }) {
  return (
    <group
      position={[track.gravel.x, .022, track.gravel.z]}
      rotation={[-Math.PI / 2, 0, -.09]}
      scale={[track.gravel.radiusX, track.gravel.radiusZ, 1]}
    >
      <mesh receiveShadow>
        <circleGeometry args={[1, 64]} />
        <meshStandardMaterial color="#8d7758" roughness={1} flatShading />
      </mesh>
      <mesh position={[0, 0, .003]} scale={[.94, .9, 1]} receiveShadow>
        <circleGeometry args={[1, 64]} />
        <meshStandardMaterial color="#a08762" roughness={1} flatShading />
      </mesh>
      <mesh position={[-.28, .08, .006]} scale={[.5, .38, 1]} receiveShadow>
        <circleGeometry args={[1, 48]} />
        <meshStandardMaterial color="#937a58" roughness={1} transparent opacity={.62} />
      </mesh>
      <mesh position={[.32, -.18, .006]} scale={[.42, .3, 1]} receiveShadow>
        <circleGeometry args={[1, 48]} />
        <meshStandardMaterial color="#b0966d" roughness={1} transparent opacity={.45} />
      </mesh>
    </group>
  )
}

function NightMoon({ timeMode, red = false }) {
  const group = useRef()
  const { camera } = useThree()
  // Keep the moon in a fixed world direction, but low enough to enter a normal
  // driving camera's vertical field of view on the main straight.
  const skyDirection = useMemo(() => new THREE.Vector3(.2, .27, .94).normalize().multiplyScalar(118), [])
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 256
    const context = canvas.getContext('2d')
    const base = red ? '#7f1820' : '#d8e1df'
    const edge = red ? 'rgba(46,3,8,0)' : 'rgba(150,175,184,0)'
    const gradient = context.createRadialGradient(112, 102, 8, 128, 128, 119)
    gradient.addColorStop(0, base)
    gradient.addColorStop(.7, base)
    gradient.addColorStop(.86, red ? '#4e0910' : '#b4c2c4')
    gradient.addColorStop(1, edge)
    context.fillStyle = gradient
    context.fillRect(0, 0, 256, 256)
    context.globalAlpha = red ? .22 : .16
    context.fillStyle = red ? '#180207' : '#718083'
    ;[[78, 79, 18], [157, 64, 11], [166, 145, 21], [94, 164, 13], [132, 116, 8]].forEach(([x, y, radius]) => {
      context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.fill()
    })
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    return map
  }, [red])
  useEffect(() => () => texture.dispose(), [texture])
  useFrame(() => {
    if (!group.current) return
    group.current.position.copy(camera.position).add(skyDirection)
  })
  if (timeMode.id !== 'night') return null
  return (
    <group ref={group}>
      <sprite scale={[red ? 25 : 20, red ? 25 : 20, 1]} renderOrder={3}>
        <spriteMaterial map={texture} transparent depthWrite={false} toneMapped={false} fog={false} />
      </sprite>
    </group>
  )
}

function LapNumberBoard({ lapNumber = 1, flipped = false }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 640
    const context = canvas.getContext('2d')
    context.fillStyle = '#101417'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.strokeStyle = '#dff12c'
    context.lineWidth = 18
    context.strokeRect(14, 14, canvas.width - 28, canvas.height - 28)
    context.textAlign = 'center'
    context.fillStyle = '#dff12c'
    context.font = '900 78px Arial Narrow, Arial'
    context.fillText('LAP', 256, 112)
    context.fillStyle = '#f5f3e8'
    context.font = '900 330px Arial Black, Arial'
    context.fillText(String(Math.min(99, lapNumber)).padStart(2, '0'), 256, 465)
    context.fillStyle = '#8c989e'
    context.font = '700 30px Arial'
    context.fillText('OFFICIAL COUNT', 256, 575)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    return map
  }, [lapNumber])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <RigidBody type="fixed" colliders={false} position={[9.65, 0, -12]}>
      <CuboidCollider args={[.16,2.8,.16]} position={[0,2.8,0]}/>
      <CuboidCollider args={[2.175,2.4,.14]} position={[0,5.55,0]}/>
      <mesh position={[0, 2.8, 0]} castShadow><boxGeometry args={[.32, 5.6, .32]} /><meshStandardMaterial color="#293238" metalness={.35} roughness={.5} /></mesh>
      <mesh position={[0, 5.55, 0]} rotation={[0, Math.PI, 0]} castShadow>
        <boxGeometry args={[4.35, 4.8, .28]} />
        <meshStandardMaterial color="#0b0e10" roughness={.62} />
      </mesh>
      <mesh position={[0, 5.55, -.15]} rotation={[0, Math.PI, 0]} scale={[flipped ? -1 : 1, flipped ? -1 : 1, 1]}>
        <planeGeometry args={[4.02, 4.43]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <pointLight position={[0, 6.1, -1.4]} color="#dff12c" intensity={7} distance={12} />
    </RigidBody>
  )
}

// Match the interaction rectangle exactly so the visible boundary is authoritative.
function PitServiceBoundary({ track }) {
  if (track.visual !== 'monza_stylized') return null
  const zone = track.pitServiceZone || PIT_SERVICE_ZONE
  const x = (zone.minX + zone.maxX) / 2
  const z = (zone.minZ + zone.maxZ) / 2
  const width = zone.maxX - zone.minX
  const length = zone.maxZ - zone.minZ
  const strips = [
    [zone.minX, z, .22, length], [zone.maxX, z, .22, length],
    [x, zone.minZ, width, .4], [x, zone.maxZ, width, .4],
  ]
  return <group>
    {strips.map(([sx, sz, w, l], index) => <mesh key={index} position={[sx, .08, sz]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[w, l]} /><meshBasicMaterial color="#80d7ee" polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </mesh>)}
    {[zone.minZ, zone.maxZ].map((edge) => <group key={edge} position={[zone.maxX + .7, 0, edge]}>
      <mesh position={[0, .9, 0]}><boxGeometry args={[.16, 1.8, .16]} /><meshStandardMaterial color="#d4e2e5" /></mesh>
      <mesh position={[0, 1.9, 0]}><boxGeometry args={[1.3, .48, .14]} /><meshBasicMaterial color="#80d7ee" /></mesh>
    </group>)}
  </group>
}

function RedPitMist({ active, timeMode }) {
  const materials = useRef([])
  const timeStrength = timeMode.id === 'night' ? .34 : timeMode.id === 'sunset' ? .18 : .045
  const layers = useMemo(() => [
    { y: .16, width: 9.4, length: 63, opacity: 1, speed: .034, offset: 0 },
    { y: .58, width: 9.9, length: 61.5, opacity: .63, speed: -.024, offset: 17.3 },
    { y: 1.08, width: 9.2, length: 59, opacity: .38, speed: .018, offset: 41.7 },
  ], [])
  const vertexShader = useMemo(() => `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `, [])
  const fragmentShader = useMemo(() => `
    uniform float uTime;
    uniform float uOpacity;
    uniform float uSpeed;
    uniform float uOffset;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }

    float fbm(vec2 p) {
      float value = 0.0;
      float amplitude = 0.55;
      for (int i = 0; i < 5; i++) {
        value += amplitude * noise(p);
        p = p * 2.03 + vec2(13.1, 7.7);
        amplitude *= 0.48;
      }
      return value;
    }

    void main() {
      vec2 flowUv = vec2(vUv.x * 3.0, vUv.y * 8.0);
      float time = uTime * uSpeed;
      float broad = fbm(flowUv + vec2(time, -time * .55) + uOffset);
      float detail = fbm(flowUv * 1.8 + vec2(-time * .7, time) + uOffset * .31);
      float mist = smoothstep(.27, .83, broad * .72 + detail * .38);
      float sideFade = smoothstep(0.0, .18, vUv.x) * smoothstep(0.0, .18, 1.0 - vUv.x);
      float endFade = smoothstep(0.0, .08, vUv.y) * smoothstep(0.0, .08, 1.0 - vUv.y);
      float alpha = mist * sideFade * endFade * uOpacity;
      vec3 color = mix(vec3(.12, .004, .012), vec3(.72, .025, .055), mist);
      gl_FragColor = vec4(color, alpha);
    }
  `, [])
  useFrame((state) => {
    if (!active) return
    materials.current.forEach((material, index) => {
      if (!material) return
      material.uniforms.uTime.value = state.clock.elapsedTime
      material.uniforms.uOpacity.value = timeStrength * layers[index].opacity
    })
  })
  if (!active) return null
  return (
    <group position={[-.25, 0, 0]}>
      {layers.map((layer, index) => (
        <mesh key={index} position={[-2.7, layer.y, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4 + index}>
          <planeGeometry args={[layer.width, layer.length]} />
          <shaderMaterial
            ref={(material) => { materials.current[index] = material }}
            uniforms={{
              uTime: { value: 0 },
              uOpacity: { value: timeStrength * layer.opacity },
              uSpeed: { value: layer.speed },
              uOffset: { value: layer.offset },
            }}
            vertexShader={vertexShader}
            fragmentShader={fragmentShader}
            transparent
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  )
}

function InspectionStation({ timeMode, red = false }) {
  const workshop = useRef()
  useLayoutEffect(() => {
    if (!workshop.current) return
    const result = batchStaticScene(workshop.current)
    return () => result.restore()
  }, [timeMode, red])
  const lightColor = red ? '#73111d' : '#8bdcff'
  const glowColor = red ? '#a31624' : '#b7ecff'
  const signTexture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 256
    const context = canvas.getContext('2d')
    context.fillStyle = '#10171c'; context.fillRect(0, 0, 1024, 256)
    context.strokeStyle = lightColor; context.lineWidth = 18; context.strokeRect(10, 10, 1004, 236)
    context.textAlign = 'center'; context.fillStyle = '#eef8fb'; context.font = '900 78px Arial Narrow, Arial'
    context.fillText('INSPECTION', 512, 103)
    context.fillStyle = lightColor; context.font = '900 66px Microsoft YaHei, sans-serif'
    context.fillText('检 修 站', 512, 199)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    return map
  }, [lightColor])
  useEffect(() => () => signTexture.dispose(), [signTexture])
  const bays = Array.from({ length: 8 }, (_, index) => -24.5 + index * 7)
  // Separate entrance ramps leave the raised garage kerb visible between bays.
  // The outer access road stays at ground level.
  const apron = useMemo(() => {
    const positions = [], triangles = []
    const quad = (a, b, c, d) => {
      const n = positions.length / 3
      positions.push(...a, ...b, ...c, ...d)
      triangles.push(n, n + 2, n + 1, n, n + 3, n + 2)
    }
    // Continuous front ramp, including the spaces between every work bay.
    quad([-4.9, .014, -30.5], [-3.8, .36, -30.5], [-3.8, .36, 30.5], [-4.9, .014, 30.5])
    // Both longitudinal ends support the normal pit entry and exit direction.
    quad([-3.8, 0, -31.8], [6.8, 0, -31.8], [6.8, .36, -30.5], [-3.8, .36, -30.5])
    quad([-3.8, .36, 30.5], [6.8, .36, 30.5], [6.8, 0, 31.8], [-3.8, 0, 31.8])
    quad([6.8, .36, -30.5], [7.9, 0, -30.5], [7.9, 0, 30.5], [6.8, .36, 30.5])
    // Close the corner gaps between the end ramps and side approaches.
    quad([-4.9, .014, -31.8], [-3.8, .014, -31.8], [-3.8, .36, -30.5], [-4.9, .014, -30.5])
    quad([-4.9, .014, 30.5], [-3.8, .36, 30.5], [-3.8, .014, 31.8], [-4.9, .014, 31.8])
    const vertices = new Float32Array(positions)
    const indices = new Uint32Array(triangles)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3))
    geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    geometry.computeVertexNormals()
    return { vertices, indices, geometry }
  }, [])
  useEffect(() => () => apron.geometry.dispose(), [apron])
  return (
    <RigidBody type="fixed" colliders={false} position={[24, 0, -5]} scale={[1.35, 1, 1]}>
      <CuboidCollider args={[5.3, .18, 30.5]} position={[1.5, .18, 0]} friction={.7} />
      <TrimeshCollider args={[apron.vertices, apron.indices]} friction={.7} />
      <mesh geometry={apron.geometry} receiveShadow><meshStandardMaterial color="#a5a59c" roughness={.9} side={THREE.DoubleSide} /></mesh>
      <CuboidCollider args={[.35, 3.4, 30]} position={[6.4, 3.4, 0]} />
      <CuboidCollider args={[5.6, .28, 30.5]} position={[1.5, 7.05, 0]} />
      {bays.map((z, index) => <React.Fragment key={`collision-${z}`}>
        {index % 2 === 0 && <CuboidCollider args={[.2, 3.05, .19]} position={[-3.35, 3.45, z - 3.38]} />}
        <CuboidCollider args={[.55, .6, 1.6]} position={[5.35, .96, z]} />
        <CuboidCollider args={[.5, 1.05, .45]} position={[5.3, 1.41, z + 2.35]} />
      </React.Fragment>)}
      <group ref={workshop}>
        <mesh position={[1.5, .18, 0]} receiveShadow><boxGeometry args={[10.6, .36, 61]} /><meshStandardMaterial color="#424c50" roughness={.9} /></mesh>
        <mesh position={[6.4, 3.5, 0]} castShadow receiveShadow><boxGeometry args={[.55, 6.7, 60]} /><meshStandardMaterial color="#20292e" roughness={.74} /></mesh>
        <mesh position={[1.5, 7.05, 0]} castShadow><boxGeometry args={[11.2, .48, 62]} /><meshStandardMaterial color="#d8d9d2" metalness={.16} roughness={.54} /></mesh>
        <mesh position={[-3.62, 6.52, 0]} castShadow><boxGeometry args={[.34, .42, 60]} /><meshStandardMaterial color="#151b1f" metalness={.42} roughness={.36} /></mesh>
        {bays.map((z, index) => <React.Fragment key={z}>
          {index % 2 === 0 && <mesh position={[-3.35, 3.45, z - 3.38]} castShadow><boxGeometry args={[.4, 6.1, .38]} /><meshStandardMaterial color="#b7bdbe" metalness={.2} roughness={.48} /></mesh>}
          <mesh position={[6.08, 3.25, z]} rotation={[0, -Math.PI / 2, 0]}><planeGeometry args={[6.1, 5.7]} /><meshStandardMaterial color={index % 2 ? '#131a1e' : '#182126'} roughness={.88} /></mesh>
          <mesh position={[-3.62, 6.25, z]}><boxGeometry args={[.18, .18, 5.6]} /><meshStandardMaterial color={glowColor} emissive={lightColor} emissiveIntensity={red ? 3.2 : 4.5} toneMapped={false} /></mesh>
          {[-2.6, 1.1].map((x) => <mesh key={x} position={[x, .375, z]}><boxGeometry args={[.09, .015, 5.5]} /><meshStandardMaterial color="#ddd6ba" roughness={1} /></mesh>)}
          <mesh position={[-.75, .375, z + 2.75]}><boxGeometry args={[3.8, .015, .09]} /><meshStandardMaterial color="#ddd6ba" roughness={1} /></mesh>
          <group position={[3, .36, 0]}>
          <group position={[2.3, 0, z + 2.35]}>
            <mesh position={[0, .65, 0]}><boxGeometry args={[.9, 1.3, .8]} /><meshStandardMaterial color="#247896" metalness={.25} roughness={.5} /></mesh>
            <mesh position={[0, 1.65, 0]}><boxGeometry args={[1, .8, .9]} /><meshStandardMaterial color="#d0d7d7" metalness={.2} roughness={.55} /></mesh>
            <mesh position={[-.508, 1.7, 0]}><boxGeometry args={[.018, .32, .6]} /><meshStandardMaterial color="#102326" emissive="#508b70" emissiveIntensity={.25} /></mesh>
            <mesh position={[-.524, 1.7, 0]}><boxGeometry args={[.018, .035, .4]} /><meshBasicMaterial color="#9ed3b4" /></mesh>
            <mesh position={[-.05, 1.15, .52]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[.45, .045, 6, 18, Math.PI * 1.6]} /><meshStandardMaterial color="#191d20" roughness={.95} /></mesh>
            <mesh position={[-.3, 1.5, .52]} rotation={[.35, 0, .25]}><boxGeometry args={[.12, .3, .12]} /><meshStandardMaterial color="#e1ad38" roughness={.65} /></mesh>
          </group>
          <mesh position={[2.35, .55, z]}><boxGeometry args={[1.05, 1.1, 3.1]} /><meshStandardMaterial color="#344752" metalness={.25} roughness={.65} /></mesh>
          <mesh position={[2.3, 1.15, z]}><boxGeometry args={[1.3, .12, 3.3]} /><meshStandardMaterial color="#aaa99f" metalness={.45} roughness={.5} /></mesh>
          {[.3, .55, .8].map((y) => <mesh key={y} position={[1.81, y, z]}><boxGeometry args={[.025, .025, 2.7]} /><meshStandardMaterial color="#aab4b8" /></mesh>)}
          <mesh position={[3.04, 2.3, z]}><boxGeometry args={[.08, 1.5, 3.8]} /><meshStandardMaterial color="#6e7879" roughness={.85} /></mesh>
          {[-1.2, -.6, 0, .6, 1.2].map((dz) => <group key={dz} position={[2.96, 2.3, z + dz]}>
            <mesh><boxGeometry args={[.08, .6, .07]} /><meshStandardMaterial color="#c0c5c2" metalness={.65} roughness={.4} /></mesh>
            <mesh position={[-.01, -.25, 0]}><boxGeometry args={[.1, .19, .11]} /><meshStandardMaterial color="#b26938" roughness={.8} /></mesh>
          </group>)}
          </group>
        </React.Fragment>)}
        <mesh position={[-3.78, 8.55, -8]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[15, 3.75]} /><meshBasicMaterial map={signTexture} toneMapped={false} />
        </mesh>
        <pointLight position={[-4.7, 4.6, 0]} color={lightColor} intensity={red ? 150 : timeMode.id === 'night' ? 125 : 92} distance={38} decay={1.65} />
        {red && [-24, -8, 8, 24].map((z) => <mesh key={`alarm-${z}`} position={[-4.08, 7.5, z]}>
          <sphereGeometry args={[.34, 10, 8]} />
          <meshBasicMaterial color="#ff243d" toneMapped={false} />
        </mesh>)}
        <mesh position={[-4.05, 2.7, 27.5]} rotation={[0, -Math.PI / 2, 0]}><planeGeometry args={[4.4, 4.4]} /><meshBasicMaterial color={lightColor} transparent opacity={.8} toneMapped={false} /></mesh>
        <RedPitMist active={red} timeMode={timeMode} />
      </group>
    </RigidBody>
  )
}

function RaceCircuit({ track }) {
  const dashMesh = useRef()
  const { shoulderGeometry, roadGeometry, dashes } = useMemo(() => {
    const curve = track.curve
    const makeRibbon = (width, y) => {
      const segments = Math.max(420, Math.ceil(curve.getLength() / 3.4))
      const positions = []
      const uvs = []
      const indices = []
      for (let index = 0; index < segments; index += 1) {
        const t = index / segments
        const point = curve.getPointAt(t)
        const tangent = curve.getTangentAt(t).normalize()
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x)
        const left = point.clone().addScaledVector(normal, width / 2)
        const rightEdge = point.clone().addScaledVector(normal, -width / 2)
        positions.push(left.x, y, left.z, rightEdge.x, y, rightEdge.z)
        uvs.push(0, t * 30, 1, t * 30)
        const next = (index + 1) % segments
        indices.push(index * 2, next * 2, index * 2 + 1, next * 2, next * 2 + 1, index * 2 + 1)
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      return geometry
    }
    const dashCount = Math.max(80, Math.round(curve.getLength() / 15))
    const dashItems = Array.from({ length: dashCount }, (_, index) => {
      const point = curve.getPointAt(index / dashCount)
      const tangent = curve.getTangentAt(index / dashCount).normalize()
      return { point, rotation: Math.atan2(tangent.x, tangent.z) }
    })
    return { shoulderGeometry: makeRibbon(track.width + 5, .014), roadGeometry: makeRibbon(track.width, .026), dashes: dashItems }
  }, [track])

  useEffect(() => () => {
    shoulderGeometry.dispose()
    roadGeometry.dispose()
  }, [shoulderGeometry, roadGeometry])

  useEffect(() => {
    if (!dashMesh.current) return
    const dummy = new THREE.Object3D()
    dashes.forEach(({ point, rotation }, index) => {
      dummy.position.set(point.x, .042, point.z)
      dummy.rotation.set(0, rotation, 0)
      dummy.scale.set(.18, .025, 4.2)
      dummy.updateMatrix()
      dashMesh.current.setMatrixAt(index, dummy.matrix)
    })
    dashMesh.current.instanceMatrix.needsUpdate = true
  }, [dashes])

  return (
    <group>
      <mesh geometry={shoulderGeometry} receiveShadow><meshStandardMaterial color="#d9d5c8" roughness={1} /></mesh>
      <mesh geometry={roadGeometry} receiveShadow><meshStandardMaterial color="#252a2d" roughness={.91} /></mesh>
      <instancedMesh ref={dashMesh} args={[undefined, undefined, dashes.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#eee8cf" transparent opacity={.48} />
      </instancedMesh>
      {track.checkpoints.map((point, index) => (
        <group key={index} position={[point.x, 0, point.z]}>
          <mesh position={[0, .05, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[5.4, 5.65, 40]} /><meshBasicMaterial color="#e8ff47" transparent opacity={.42} /></mesh>
          <pointLight position={[0, 1.2, 0]} color="#e8ff47" intensity={4} distance={12} />
        </group>
      ))}
    </group>
  )
}

// Browser-playable blockout of the same centreline used by the Unreal Barcelona SSS map.
// The car, gearbox, tire, weather and lap systems remain the original game systems.
function RidgeLoopScenery({ track }) {
  const s = RIDGE_LAYOUT_SCALE
  const barrierMesh = useRef()
  const barriers = useMemo(() => {
    const result = []
    const count = Math.ceil(track.curve.getLength() / 7)
    for (let index = 0; index < count; index += 1) {
      const t = (index + .5) / count
      const point = track.curve.getPointAt(t)
      const start = track.curve.getPointAt(index / count)
      const end = track.curve.getPointAt((index + 1) / count)
      const startTangent = track.curve.getTangentAt(index / count).normalize()
      const endTangent = track.curve.getTangentAt((index + 1) / count).normalize()
      for (const side of [-1, 1]) {
        // The pit lane is a real continuous branch. Leave only its merge/diverge side open.
        if (side < 0 && (t > .95 || t < .09)) continue
        const edge = track.width / 2 + 2.2
        const ax = start.x - startTangent.z * side * edge
        const az = start.z + startTangent.x * side * edge
        const bx = end.x - endTangent.z * side * edge
        const bz = end.z + endTangent.x * side * edge
        result.push({
          position: [(ax + bx) / 2, .75, (az + bz) / 2],
          rotation: Math.atan2(-(bz - az), bx - ax),
          length: Math.hypot(bx - ax, bz - az) + .18,
        })
      }
    }
    return result
  }, [track])
  useEffect(() => {
    if (!barrierMesh.current) return
    const dummy = new THREE.Object3D()
    barriers.forEach((barrier, index) => {
      dummy.position.set(...barrier.position)
      dummy.rotation.set(0, barrier.rotation, 0)
      dummy.scale.set(barrier.length, 1.5, .32)
      dummy.updateMatrix()
      barrierMesh.current.setMatrixAt(index, dummy.matrix)
    })
    barrierMesh.current.instanceMatrix.needsUpdate = true
  }, [barriers])
  return (
    <group>
      <RaceCircuit track={track} />
      <StartingGrid track={track} />
      <instancedMesh ref={barrierMesh} args={[undefined, undefined, barriers.length]} castShadow={false} receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#a5aaa7" roughness={.85} />
      </instancedMesh>
      <RigidBody type="fixed" colliders={false}>
        {barriers.map((barrier, index) => (
          <CuboidCollider key={index} args={[barrier.length / 2, .75, .16]} position={barrier.position} rotation={[0, barrier.rotation, 0]} friction={.65} />
        ))}
      </RigidBody>
      <PitServiceComplex track={track} />
      <mesh position={[188, .018, 135]} rotation={[-Math.PI / 2, 0, 0]} scale={[34, 23, 1]} receiveShadow><circleGeometry args={[1, 48]} /><meshStandardMaterial color="#b99a6b" roughness={1} /></mesh>
      <mesh position={[-182, .018, 385]} rotation={[-Math.PI / 2, 0, 0]} scale={[36, 25, 1]} receiveShadow><circleGeometry args={[1, 48]} /><meshStandardMaterial color="#b99a6b" roughness={1} /></mesh>
      <RidgeLoopEnvironment track={track} />
    </group>
  )
}

function PitServiceComplex({ track }) {
  const layout = useMemo(() => {
    if (!track.pitCurve) return null
    const makeRibbon = (width, y) => {
      const segments = 72
      const positions = []
      const indices = []
      for (let index = 0; index <= segments; index += 1) {
        const t = index / segments
        const point = track.pitCurve.getPointAt(t)
        const tangent = track.pitCurve.getTangentAt(t).normalize()
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x)
        const left = point.clone().addScaledVector(normal, width / 2)
        const right = point.clone().addScaledVector(normal, -width / 2)
        positions.push(left.x, y, left.z, right.x, y, right.z)
        if (index < segments) {
          const next = index + 1
          indices.push(index * 2, next * 2, index * 2 + 1, next * 2, next * 2 + 1, index * 2 + 1)
        }
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      return geometry
    }
    const midpoint = track.pitCurve.getPointAt(.5)
    const tangent = track.pitCurve.getTangentAt(.5).normalize()
    const right = new THREE.Vector3(tangent.z, 0, -tangent.x)
    const building = midpoint.clone().addScaledVector(right, 12)
    return {
      shoulder: makeRibbon(track.pitLane.width + 3.2, .018),
      road: makeRibbon(track.pitLane.width, .031),
      line: makeRibbon(.14, .045),
      building,
      yaw: Math.atan2(-tangent.z, tangent.x),
    }
  }, [track])
  useEffect(() => () => {
    layout?.shoulder.dispose()
    layout?.road.dispose()
    layout?.line.dispose()
  }, [layout])
  if (!layout) return null
  return <group>
    <mesh geometry={layout.shoulder} receiveShadow><meshStandardMaterial color="#d2cec0" roughness={1} /></mesh>
    <mesh geometry={layout.road} receiveShadow><meshStandardMaterial color="#34393b" roughness={.93} /></mesh>
    <mesh geometry={layout.line}><meshBasicMaterial color="#d8eee9" transparent opacity={.7} /></mesh>
    <group position={[layout.building.x, 0, layout.building.z]} rotation={[0, layout.yaw, 0]}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[28, 3.2, 5]} position={[0, 3.2, 0]} friction={.7} />
        <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[56, 6.4, 10]} /><meshStandardMaterial color="#d4d0c3" roughness={.82} />
        </mesh>
        <mesh position={[0, 6.7, -2.2]} castShadow>
          <boxGeometry args={[60, .45, 15]} /><meshStandardMaterial color="#ba3e32" roughness={.72} />
        </mesh>
      </RigidBody>
      {[-22, -11, 0, 11, 22].map((x, index) => <group key={x} position={[x, 0, -5.05]}>
        <mesh position={[0, 2.45, 0]}><boxGeometry args={[8.5, 4.7, .18]} /><meshStandardMaterial color="#20282b" roughness={.5} /></mesh>
        <mesh position={[0, 4.95, -.1]}><boxGeometry args={[8.7, .36, .22]} /><meshBasicMaterial color={index % 2 ? '#e8ff47' : '#8ed8e4'} /></mesh>
      </group>)}
      <Html position={[0, 8.2, -5.5]} center distanceFactor={72} style={{ pointerEvents: 'none' }}>
        <div style={{ background: '#111b1df0', border: '2px solid #8ed8e4', color: '#e8ff47', padding: '8px 18px', font: 'bold 18px monospace', whiteSpace: 'nowrap' }}>PIT SERVICE · 检修站 · 30</div>
      </Html>
    </group>
  </group>
}

function RidgeLoopEnvironment({ track }) {
  const trunks = useRef()
  const crowns = useRef()
  const shrubs = useRef()
  const grassClumps = useRef()
  const rocks = useRef()
  const hills = useRef()
  const terrain = useMemo(() => {
    let seed = 7729
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    const at = (t, distance) => {
      const point = track.curve.getPointAt(t)
      const tangent = track.curve.getTangentAt(t).normalize()
      return [point.x - tangent.z * distance, point.z + tangent.x * distance]
    }
    const clearOfTrack = (x, z, distance) => track.surfaceSamples.every((sample) => Math.hypot(x - sample.x, z - sample.z) >= distance)
    const trees = []
    for (let attempt = 0; attempt < 360 && trees.length < 120; attempt += 1) {
      const t = random()
      const side = attempt % 2 ? -1 : 1
      const [x, z] = at(t, side * (30 + random() * 55))
      if (x > -15 && x < 230 && z > -90 && z < 10) continue
      if (!clearOfTrack(x, z, 17)) continue
      trees.push({ x, z, height: 7 + random() * 7, width: 2.1 + random() * 2.5 })
    }
    const undergrowth = []
    for (let attempt = 0; attempt < 520 && undergrowth.length < 190; attempt += 1) {
      const t = random()
      if (t > .94 || t < .095) continue
      const side = attempt % 2 ? -1 : 1
      const [x, z] = at(t, side * (14 + random() * 31))
      if (!clearOfTrack(x, z, track.width / 2 + 5.5)) continue
      undergrowth.push({ x, z, size: .7 + random() * 1.45, height: .55 + random() * 1.2, shade: random() })
    }
    const meadowGrass = []
    for (let attempt = 0; attempt < 420 && meadowGrass.length < 150; attempt += 1) {
      const t = random()
      if (t > .94 || t < .095) continue
      const side = attempt % 2 ? -1 : 1
      const [x, z] = at(t, side * (18 + random() * 46))
      if (!clearOfTrack(x, z, track.width / 2 + 8)) continue
      meadowGrass.push({ x, z, size: .45 + random() * .75, height: .65 + random() * 1.1, yaw: random() * Math.PI })
    }
    const grassPatches = Array.from({ length: 34 }, (_, index) => {
      const t = .1 + random() * .83
      const side = index % 2 ? -1 : 1
      const [x, z] = at(t, side * (25 + random() * 45))
      return { x, z, sx: 8 + random() * 17, sz: 5 + random() * 12, yaw: random() * Math.PI, tone: index % 3 }
    }).filter((patch) => clearOfTrack(patch.x, patch.z, 16))
    const stones = []
    for (let index = 0; index < 0 && stones.length < 0; index += 1) {
      const t = .1 + random() * .18
      const [x, z] = at(t, (index % 2 ? -1 : 1) * (24 + random() * 58))
      if (!clearOfTrack(x, z, 19)) continue
      stones.push({ x, z, size: 2 + random() * 8, angle: random() * Math.PI })
    }
    const hillShapes = []
    const markers = [
      { t: .045, side: 1, title: '01  PARC ASSISTENCIA', color: '#e8ff47' },
      { t: .21, side: -1, title: '02  PLAZA HAIRPIN', color: '#efb15e' },
      { t: .4, side: 1, title: '03  MONTJUIC GATE', color: '#f0caa0' },
      { t: .61, side: -1, title: '04  DOUBLE CHICANE', color: '#e1d9b8' },
      { t: .81, side: 1, title: '05  FOUNTAIN SPRINT', color: '#79cbd7' },
      { t: .94, side: -1, title: '06  STADIUM FINISH', color: '#df5364' },
    ].map((marker) => {
      const tangent = track.curve.getTangentAt(marker.t).normalize()
      return { ...marker, position: at(marker.t, marker.side * 24), yaw: Math.atan2(tangent.z * marker.side, -tangent.x * marker.side) }
    })
    const turbines = []
    const reservoir = at(.84, 82)
    const village = [.12, .16, .2, .3, .34, .38, .47, .51, .55, .66, .7, .74, .84, .88, .92].flatMap((t, index) => [-1, 1].map((side) => {
      const [x, z] = at(t, side * (31 + (index % 3) * 9))
      const tangent = track.curve.getTangentAt(t).normalize()
      return { x, z, yaw: Math.atan2(tangent.x, tangent.z), side, tone: index % 3 }
    })).filter((house) => clearOfTrack(house.x, house.z, 16))
    const cityBlocks = []
    for (let x = -255; x <= 335; x += 66) {
      for (let z = -55; z <= 535; z += 66) {
        const bx = x + (random() - .5) * 16
        const bz = z + (random() - .5) * 16
        if (bx > -25 && bx < 235 && bz > -78 && bz < 44) continue
        if (!clearOfTrack(bx, bz, 30) || random() < .34) continue
        cityBlocks.push({ x: bx, z: bz, width: 18 + random() * 16, depth: 17 + random() * 15, height: 9 + random() * 19, tone: cityBlocks.length % 4 })
      }
    }
    const tunnelT = .535
    const tunnelPoint = track.curve.getPointAt(tunnelT)
    const tunnelTangent = track.curve.getTangentAt(tunnelT).normalize()
    const tunnel = { x: tunnelPoint.x, z: tunnelPoint.z, yaw: Math.atan2(tunnelTangent.x, tunnelTangent.z) }
    const plaza = at(.21, -31)
    const viewpoint = at(.7, 38)
    const stadium = at(.94, -34)
    const chevrons = [
      { t: .105, side: 1 }, { t: .245, side: -1 }, { t: .535, side: 1 },
      { t: .685, side: -1 }, { t: .875, side: 1 },
    ].flatMap((bend) => [-.008, 0, .008].map((offset) => {
      const t = THREE.MathUtils.clamp(bend.t + offset, 0, 1)
      const tangent = track.curve.getTangentAt(t).normalize()
      return {
        position: at(t, bend.side * (track.width / 2 + 4.2)),
        yaw: Math.atan2(tangent.z * bend.side, -tangent.x * bend.side),
        direction: bend.side,
      }
    }))
    return { trees, undergrowth, meadowGrass, grassPatches, stones, hills: hillShapes, markers, turbines, reservoir, village, cityBlocks, tunnel, chevrons, plaza, viewpoint, stadium }
  }, [track])
  useEffect(() => {
    const dummy = new THREE.Object3D()
    terrain.trees.forEach((tree, index) => {
      dummy.position.set(tree.x, tree.height * .24, tree.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(.45, tree.height * .48, .45)
      dummy.updateMatrix()
      trunks.current?.setMatrixAt(index, dummy.matrix)
      dummy.position.set(tree.x, tree.height * .65, tree.z)
      dummy.scale.set(tree.width, tree.height * .64, tree.width)
      dummy.updateMatrix()
      crowns.current?.setMatrixAt(index, dummy.matrix)
    })
    terrain.undergrowth.forEach((plant, index) => {
      dummy.position.set(plant.x, plant.height * .42, plant.z)
      dummy.rotation.set(0, plant.shade * Math.PI * 2, 0)
      dummy.scale.set(plant.size, plant.height, plant.size * .86)
      dummy.updateMatrix()
      shrubs.current?.setMatrixAt(index, dummy.matrix)
    })
    terrain.meadowGrass.forEach((plant, index) => {
      dummy.position.set(plant.x, plant.height * .5, plant.z)
      dummy.rotation.set(0, plant.yaw, 0)
      dummy.scale.set(plant.size, plant.height, plant.size)
      dummy.updateMatrix()
      grassClumps.current?.setMatrixAt(index, dummy.matrix)
    })
    terrain.stones.forEach((stone, index) => {
      dummy.position.set(stone.x, stone.size * .28, stone.z)
      dummy.rotation.set(0, stone.angle, 0)
      dummy.scale.set(stone.size, stone.size * .65, stone.size * .8)
      dummy.updateMatrix()
      rocks.current?.setMatrixAt(index, dummy.matrix)
    })
    terrain.hills.forEach((hill, index) => {
      dummy.position.set(hill.x, hill.height * .1, hill.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(hill.radius, hill.height, hill.radius * .84)
      dummy.updateMatrix()
      hills.current?.setMatrixAt(index, dummy.matrix)
    })
    if (trunks.current) trunks.current.instanceMatrix.needsUpdate = true
    if (crowns.current) crowns.current.instanceMatrix.needsUpdate = true
    if (shrubs.current) shrubs.current.instanceMatrix.needsUpdate = true
    if (grassClumps.current) grassClumps.current.instanceMatrix.needsUpdate = true
    if (rocks.current) rocks.current.instanceMatrix.needsUpdate = true
    if (hills.current) hills.current.instanceMatrix.needsUpdate = true
  }, [terrain])
  return (
    <group>
      <instancedMesh ref={trunks} args={[undefined, undefined, terrain.trees.length]} castShadow={false}>
        <cylinderGeometry args={[1, 1.4, 1, 5]} /><meshStandardMaterial color="#594738" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[undefined, undefined, terrain.trees.length]} castShadow={false}>
        <icosahedronGeometry args={[1, 1]} /><meshStandardMaterial color="#526342" roughness={1} flatShading />
      </instancedMesh>
      <instancedMesh ref={shrubs} args={[undefined, undefined, terrain.undergrowth.length]} castShadow={false}>
        <dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color="#435d37" roughness={1} flatShading />
      </instancedMesh>
      <instancedMesh ref={grassClumps} args={[undefined, undefined, terrain.meadowGrass.length]} castShadow={false}>
        <coneGeometry args={[1, 1, 5]} /><meshStandardMaterial color="#718052" roughness={1} flatShading />
      </instancedMesh>
      {terrain.grassPatches.map((patch, index) => <mesh key={`grass-patch-${index}`} position={[patch.x, .007, patch.z]} rotation={[-Math.PI / 2, 0, patch.yaw]} scale={[patch.sx, patch.sz, 1]} receiveShadow>
        <circleGeometry args={[1, 18]} /><meshStandardMaterial color={patch.tone === 0 ? '#3f5738' : patch.tone === 1 ? '#5d704a' : '#6d7350'} roughness={1} transparent opacity={.52} />
      </mesh>)}
      <instancedMesh ref={rocks} args={[undefined, undefined, terrain.stones.length]} castShadow={false}>
        <dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color="#817662" roughness={1} flatShading />
      </instancedMesh>
      <instancedMesh ref={hills} args={[undefined, undefined, terrain.hills.length]} castShadow={false} receiveShadow>
        <sphereGeometry args={[1, 9, 5]} /><meshStandardMaterial color="#506954" roughness={1} flatShading />
      </instancedMesh>
      <group position={[106 * RIDGE_LAYOUT_SCALE, 0, 55 * RIDGE_LAYOUT_SCALE]}>
        <mesh position={[0, 2.2, 0]} receiveShadow><boxGeometry args={[84 * RIDGE_LAYOUT_SCALE, 4.4, 17 * RIDGE_LAYOUT_SCALE]} /><meshStandardMaterial color="#424b49" roughness={.9} /></mesh>
        {[0, 1, 2, 3, 4].map((row) => <mesh key={row} position={[0, 4.7 + row * 1.05, -6 + row * 2.7]}>
          <boxGeometry args={[79 * RIDGE_LAYOUT_SCALE, .45, 2.6 * RIDGE_LAYOUT_SCALE]} /><meshStandardMaterial color={row % 2 ? '#9dada6' : '#aeb9b0'} roughness={.86} />
        </mesh>)}
        <mesh position={[0, 10.5, 5]}><boxGeometry args={[90 * RIDGE_LAYOUT_SCALE, .5, 24 * RIDGE_LAYOUT_SCALE]} /><meshStandardMaterial color="#a44942" roughness={.8} /></mesh>
      </group>
      {terrain.village.map((house, index) => <group key={`house-${index}`} position={[house.x, 0, house.z]} rotation={[0, house.yaw, 0]}>
        <mesh position={[0, 2.6, 0]} castShadow receiveShadow><boxGeometry args={[8.5, 5.2, 7]} /><meshStandardMaterial color={house.tone === 0 ? '#d6d0bd' : house.tone === 1 ? '#aab3ad' : '#c4aa91'} roughness={.92} /></mesh>
        <mesh position={[0, 5.8, 0]} rotation={[0, 0, house.side * .08]} castShadow><boxGeometry args={[10, .75, 8.5]} /><meshStandardMaterial color={house.tone === 1 ? '#4c5557' : '#6b4540'} roughness={.78} /></mesh>
        <mesh position={[0, 2.7, house.side > 0 ? -3.54 : 3.54]}><planeGeometry args={[4.8, 2.5]} /><meshStandardMaterial color="#263236" emissive="#67563b" emissiveIntensity={.12} /></mesh>
      </group>)}
      {terrain.cityBlocks.map((block, index) => <group key={`city-${index}`} position={[block.x, 0, block.z]}>
        <mesh position={[0, block.height / 2, 0]} castShadow={false} receiveShadow>
          <boxGeometry args={[block.width, block.height, block.depth]} />
          <meshStandardMaterial color={block.tone === 0 ? '#b8a58c' : block.tone === 1 ? '#c7bda7' : block.tone === 2 ? '#9ca49e' : '#ad8f78'} roughness={.92} />
        </mesh>
        {[.28, .52, .76].map((height) => <mesh key={height} position={[0, block.height * height, block.depth / 2 + .03]}>
          <boxGeometry args={[block.width * .72, .42, .05]} /><meshStandardMaterial color="#42505a" emissive="#7a6849" emissiveIntensity={.08} roughness={.45} />
        </mesh>)}
      </group>)}
      {terrain.chevrons.map((chevron, index) => <group key={`chevron-${index}`} position={[chevron.position[0], 0, chevron.position[1]]} rotation={[0, chevron.yaw, 0]}>
        <mesh position={[0, 1.7, 0]}><boxGeometry args={[.16, 3.4, .16]} /><meshStandardMaterial color="#59605c" roughness={.86} /></mesh>
        <mesh position={[0, 3.35, 0]}><boxGeometry args={[3.2, 1.35, .18]} /><meshStandardMaterial color="#e8ff47" roughness={.7} /></mesh>
        <mesh position={[chevron.direction * -.48, 3.35, .11]} rotation={[0, 0, chevron.direction * -.78]}><boxGeometry args={[1.7, .28, .08]} /><meshBasicMaterial color="#182124" /></mesh>
        <mesh position={[chevron.direction * .48, 3.35, .11]} rotation={[0, 0, chevron.direction * .78]}><boxGeometry args={[1.7, .28, .08]} /><meshBasicMaterial color="#182124" /></mesh>
      </group>)}
      <group position={[terrain.tunnel.x, 0, terrain.tunnel.z]} rotation={[0, terrain.tunnel.yaw, 0]}>
        <mesh position={[-8.1, 4.2, 0]}><boxGeometry args={[2.4, 8.4, 4]} /><meshStandardMaterial color="#6d7470" roughness={.95} /></mesh>
        <mesh position={[8.1, 4.2, 0]}><boxGeometry args={[2.4, 8.4, 4]} /><meshStandardMaterial color="#6d7470" roughness={.95} /></mesh>
        <mesh position={[0, 8.1, 0]}><boxGeometry args={[18.6, 2.2, 4]} /><meshStandardMaterial color="#555e5b" roughness={.96} /></mesh>
        <mesh position={[0, 8.15, 2.05]}><planeGeometry args={[8, 1.2]} /><meshBasicMaterial color="#e8ff47" transparent opacity={.45} /></mesh>
      </group>
      <group position={[terrain.plaza[0], 0, terrain.plaza[1]]}>
        <mesh position={[0, .06, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><cylinderGeometry args={[13, 13, .12, 48]} /><meshStandardMaterial color="#c7b89e" roughness={.94} /></mesh>
        <mesh position={[0, 1.05, 0]}><cylinderGeometry args={[5.8, 6.5, 2.1, 28]} /><meshStandardMaterial color="#7c8580" roughness={.75} /></mesh>
        <mesh position={[0, 2.2, 0]}><cylinderGeometry args={[3.8, 4.4, .55, 28]} /><meshStandardMaterial color="#6fa0a7" metalness={.25} roughness={.3} /></mesh>
        <mesh position={[0, 5.2, 0]}><cylinderGeometry args={[.4, .8, 5.5, 12]} /><meshStandardMaterial color="#d1c6ab" roughness={.8} /></mesh>
        <pointLight position={[0, 4.4, 0]} color="#82d9ea" intensity={8} distance={22} />
      </group>
      <group position={[terrain.viewpoint[0], 0, terrain.viewpoint[1]]}>
        <mesh position={[0, 2.2, 0]}><cylinderGeometry args={[15, 18, 4.4, 8]} /><meshStandardMaterial color="#786f5f" roughness={1} flatShading /></mesh>
        <mesh position={[0, 4.5, 0]}><cylinderGeometry args={[11, 11, .35, 16]} /><meshStandardMaterial color="#d3c7ab" roughness={.9} /></mesh>
        {Array.from({ length: 8 }, (_, index) => <mesh key={index} position={[Math.cos(index * Math.PI / 4) * 9, 5.35, Math.sin(index * Math.PI / 4) * 9]}><boxGeometry args={[.35, 1.7, .35]} /><meshStandardMaterial color="#353e3d" /></mesh>)}
        <mesh position={[0, 7.1, 0]}><boxGeometry args={[6.8, 2.1, .4]} /><meshStandardMaterial color="#172124" /></mesh>
        <Html position={[0, 7.1, .25]} center distanceFactor={64} style={{ pointerEvents: 'none', color: '#e8ff47', font: '900 13px monospace', whiteSpace: 'nowrap' }}>MONTJUÏC VIEW</Html>
      </group>
      <group position={[terrain.stadium[0], 0, terrain.stadium[1]]}>
        {[-18, -9, 0, 9, 18].map((x, index) => <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 2.1, 0]}><boxGeometry args={[7.4, 4.2, 9]} /><meshStandardMaterial color={index % 2 ? '#333e43' : '#465157'} roughness={.88} /></mesh>
          {[0, 1, 2].map((row) => <mesh key={row} position={[0, 4.4 + row * 1.2, -2 + row * 2.1]}><boxGeometry args={[7.1, .55, 2.2]} /><meshStandardMaterial color={row % 2 ? '#d6d1bf' : '#a64542'} roughness={.78} /></mesh>)}
        </group>)}
        <mesh position={[0, 9.2, 3]}><boxGeometry args={[45, .65, 13]} /><meshStandardMaterial color="#b5423d" roughness={.8} /></mesh>
      </group>
      {terrain.markers.map((marker) => <RidgeZoneMarker key={marker.title} marker={marker} />)}
      {terrain.turbines.map((turbine, index) => <group key={index} position={[turbine.position[0], 0, turbine.position[1]]}>
        <mesh position={[0, turbine.height / 2, 0]}><cylinderGeometry args={[.45, 1, turbine.height, 7]} /><meshStandardMaterial color="#b9c3c2" roughness={.76} /></mesh>
        <mesh position={[0, turbine.height, 0]}><sphereGeometry args={[.9, 8, 6]} /><meshStandardMaterial color="#d7dddd" roughness={.75} /></mesh>
        {[0, 1, 2].map((blade) => <mesh key={blade} position={[0, turbine.height, .25]} rotation={[0, 0, blade * Math.PI * 2 / 3]}>
          <mesh position={[0, 5.6, 0]}><boxGeometry args={[.45, 10.4, .15]} /><meshStandardMaterial color="#d4dddc" roughness={.73} /></mesh>
        </mesh>)}
      </group>)}
      <mesh position={[terrain.reservoir[0], .011, terrain.reservoir[1]]} rotation={[-Math.PI / 2, 0, 0]} scale={[74, 50, 1]} receiveShadow>
        <circleGeometry args={[1, 64]} /><meshStandardMaterial color="#426c72" metalness={.23} roughness={.38} />
      </mesh>
    </group>
  )
}

function RidgeZoneMarker({ marker }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 256
    const context = canvas.getContext('2d')
    context.fillStyle = '#192326'
    context.fillRect(0, 0, 1024, 256)
    context.strokeStyle = marker.color
    context.lineWidth = 14
    context.strokeRect(8, 8, 1008, 240)
    context.fillStyle = marker.color
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = 'bold 66px monospace'
    context.fillText(marker.title, 512, 128)
    const result = new THREE.CanvasTexture(canvas)
    result.colorSpace = THREE.SRGBColorSpace
    return result
  }, [marker.title, marker.color])
  useEffect(() => () => texture.dispose(), [texture])
  return <group position={[marker.position[0], 0, marker.position[1]]} rotation={[0, marker.yaw, 0]}>
    <mesh position={[-3.5, 2.5, 0]}><boxGeometry args={[.24, 5, .24]} /><meshStandardMaterial color="#4c5352" roughness={.8} /></mesh>
    <mesh position={[3.5, 2.5, 0]}><boxGeometry args={[.24, 5, .24]} /><meshStandardMaterial color="#4c5352" roughness={.8} /></mesh>
    <mesh position={[0, 5.1, 0]}><boxGeometry args={[10, 2.4, .24]} /><meshStandardMaterial color="#20292b" roughness={.8} /></mesh>
    <mesh position={[0, 5.1, .15]}><planeGeometry args={[9.8, 2.2]} /><meshBasicMaterial map={texture} side={THREE.DoubleSide} /></mesh>
  </group>
}

function TrackObstacles({ track }) {
  const obstacles = useMemo(() => track.obstacleTs.flatMap((t, index) => {
    const point = track.curve.getPointAt(t)
    const tangent = track.curve.getTangentAt(t).normalize()
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x)
    const side = index % 2 ? -1 : 1
    const center = point.clone().addScaledVector(normal, side * (track.width / 2 + 3.1))
    const rotation = Math.atan2(-tangent.z, tangent.x)
    return [-2.3, 2.3].map((offset, pairIndex) => ({
      position: [center.x + tangent.x * offset, .8, center.z + tangent.z * offset],
      rotation,
      color: (index + pairIndex) % 3 === 0 ? '#e8ff47' : (index + pairIndex) % 2 ? '#f4efe2' : '#ff5c46',
    }))
  }), [track])
  return (
    <group>
      {obstacles.map((obstacle, index) => (
        <RigidBody key={index} type="fixed" position={obstacle.position} rotation={[0, obstacle.rotation, 0]} colliders={false}>
          <CuboidCollider args={[2.2, .8, .7]} friction={.8} restitution={.12} />
          <mesh castShadow receiveShadow><boxGeometry args={[4.4, 1.6, 1.4]} /><meshStandardMaterial color={obstacle.color} roughness={.72} /></mesh>
          {[[-1.45, .82], [1.45, .82]].map(([x, y]) => <mesh key={x} position={[x, y, .72]}><boxGeometry args={[.8, .18, .05]} /><meshBasicMaterial color="#15191c" /></mesh>)}
        </RigidBody>
      ))}
    </group>
  )
}

function BiomeZones() {
  const curbSegments = Array.from({ length: 30 }, (_, index) => index)
  const gravelRocks = useMemo(() => {
    let seed = 41
    const random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
    return Array.from({ length: 42 }, (_, index) => {
      const angle = random() * Math.PI * 2
      const radius = 22 + random() * 48
      return {
        index,
        x: 75 + Math.cos(angle) * radius,
        z: 110 + Math.sin(angle) * radius,
        scale: .45 + random() * 1.35,
        rotation: random() * Math.PI,
      }
    })
  }, [])

  return (
    <group>
      <mesh position={[-110, -.006, -95]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[76, 64]} />
        <meshStandardMaterial color="#284c3d" roughness={1} flatShading />
      </mesh>
      <mesh position={[110, -.004, -40]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[77, 64]} />
        <meshStandardMaterial color="#536454" roughness={1} flatShading />
      </mesh>
      <group position={[110, .026, -40]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.28, .82, 1]}>
        <mesh receiveShadow>
          <ringGeometry args={[32, 52, 96]} />
          <meshStandardMaterial color="#20262a" roughness={.9} />
        </mesh>
        {curbSegments.map((index) => {
          const step = (Math.PI * 2) / curbSegments.length
          return (
            <React.Fragment key={index}>
              <mesh rotation={[0, 0, index * step]}>
                <ringGeometry args={[50.3, 53.2, 8, 1, 0, step * .74]} />
                <meshBasicMaterial color={index % 2 ? '#f4efe2' : '#e95042'} />
              </mesh>
              <mesh rotation={[0, 0, index * step]}>
                <ringGeometry args={[30.7, 33.1, 8, 1, 0, step * .74]} />
                <meshBasicMaterial color={index % 2 ? '#e95042' : '#f4efe2'} />
              </mesh>
            </React.Fragment>
          )
        })}
      </group>
      <group position={[110, 0, -40]}>
        <mesh position={[0, .012, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[31, 48]} />
          <meshStandardMaterial color="#5d765b" roughness={1} />
        </mesh>
        <group position={[0, 3.2, -48]}>
          <mesh castShadow><boxGeometry args={[27, 5.8, 5]} /><meshStandardMaterial color="#c7c8bf" roughness={.8} /></mesh>
          <mesh position={[0, 3.25, 0]} castShadow><boxGeometry args={[30, .7, 6]} /><meshStandardMaterial color="#f4efe4" roughness={.65} /></mesh>
          {[-10, -5, 0, 5, 10].map((x) => <mesh key={x} position={[x, .2, 2.56]}><planeGeometry args={[3.2, 3]} /><meshBasicMaterial color={x % 10 ? '#e8ff47' : '#161b1e'} /></mesh>)}
        </group>
      </group>

      <mesh position={[75, -.002, 110]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[74, 64]} />
        <meshStandardMaterial color="#917957" roughness={1} flatShading />
      </mesh>
      <mesh position={[75, .006, 110]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[46, 63, 64]} />
        <meshBasicMaterial color="#b89a6b" transparent opacity={.24} />
      </mesh>
      {gravelRocks.map((rock) => (
        <mesh key={rock.index} position={[rock.x, rock.scale * .34, rock.z]} rotation={[0, rock.rotation, 0]} scale={[rock.scale * 1.3, rock.scale * .7, rock.scale]} castShadow>
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color={rock.index % 3 ? '#665747' : '#87715a'} roughness={1} flatShading />
        </mesh>
      ))}
    </group>
  )
}

function StartingGrid({ track }) {
  const tiles = Array.from({ length: 16 }, (_, index) => ({
    x: (index % 8 - 3.5) * 1.55,
    z: Math.floor(index / 8) * 1.45,
    light: (index + Math.floor(index / 8)) % 2 === 0,
  }))
  return (
    <group position={[track.finishPoint.x, .035, track.finishPoint.z]} rotation={[0, track.startYaw, 0]}>
      <mesh position={[0, -.018, 10]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[track.width, 22]} />
        <meshStandardMaterial color="#252a2d" roughness={.91} />
      </mesh>
      {tiles.map((tile, index) => (
        <mesh key={index} position={[tile.x, 0, tile.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.56, 1.46]} />
          <meshBasicMaterial color={tile.light ? '#f3f2e8' : '#171b1e'} />
        </mesh>
      ))}
      <mesh position={[0, .006, 5.3]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[4.8, 7.2]} />
        <meshBasicMaterial color="#e8ff47" transparent opacity={.16} />
      </mesh>
      <mesh position={[-2.55, .012, 5.3]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[.16, 7.2]} /><meshBasicMaterial color="#e8ff47" />
      </mesh>
      <mesh position={[2.55, .012, 5.3]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[.16, 7.2]} /><meshBasicMaterial color="#e8ff47" />
      </mesh>
      <mesh position={[0, .012, 8.85]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[5.2, .16]} /><meshBasicMaterial color="#e8ff47" />
      </mesh>
    </group>
  )
}

function WorldLabel({ title, number, color, region }) {
  return (
    <Html center distanceFactor={18} position={[0, 7, 0]} style={{ pointerEvents: 'none' }}>
      <div className="world-label" style={{ '--marker': color }}>
        <span>{number}</span><strong>{title}</strong><small>{region} · DRIVE CLOSER</small>
      </div>
    </Html>
  )
}

function Landmark({ item }) {
  const [x, , z] = item.position
  if (item.id === 'spire') {
    return (
      <group position={[x, 0, z]}>
        <group>
          <mesh position={[-2.1, 3.1, .6]} rotation={[0, .2, -.07]} castShadow><boxGeometry args={[2.7, 6.2, .5]} /><meshStandardMaterial color="#d9e54c" metalness={.1} roughness={.7} /></mesh>
          <mesh position={[0, 4, 0]} rotation={[0, 0, .03]} castShadow><boxGeometry args={[3, 8, .55]} /><meshStandardMaterial color="#f1f4dd" roughness={.62} /></mesh>
          <mesh position={[2.2, 3.2, .5]} rotation={[0, -.2, .08]} castShadow><boxGeometry args={[2.7, 6.4, .5]} /><meshStandardMaterial color="#498cff" roughness={.72} /></mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, .05, 0]}><ringGeometry args={[9, 9.6, 64]} /><meshBasicMaterial color={item.color} /></mesh>
          <pointLight color={item.color} intensity={28} distance={22} position={[0, 4, 2]} />
          <WorldLabel title={item.english} number={item.number} color={item.color} region={item.region} />
        </group>
      </group>
    )
  }
  if (item.id === 'food') {
    return (
      <group position={[x, 0, z]}>
        <group>
          <mesh position={[0, 2.2, 0]} castShadow><boxGeometry args={[8, 4.4, 6]} /><meshStandardMaterial color="#e6e2d4" roughness={.85} /></mesh>
          <mesh position={[0, 4.8, 0]} castShadow><boxGeometry args={[9, .8, 7]} /><meshStandardMaterial color={item.color} roughness={.7} /></mesh>
          <mesh position={[0, 2.1, 3.05]}><planeGeometry args={[4.8, 2.5]} /><meshStandardMaterial color="#12161b" emissive="#24130e" emissiveIntensity={.6} /></mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, .05, 0]}><ringGeometry args={[9, 9.6, 64]} /><meshBasicMaterial color={item.color} /></mesh>
          <pointLight color={item.color} intensity={24} distance={22} position={[0, 5, 2]} />
          <WorldLabel title={item.english} number={item.number} color={item.color} region={item.region} />
        </group>
      </group>
    )
  }
  return (
    <group position={[x, 0, z]}>
      <group>
        <mesh position={[0, 2, 0]} castShadow><boxGeometry args={[8, 4, 7]} /><meshStandardMaterial color="#16283e" metalness={.35} roughness={.58} /></mesh>
        <mesh position={[0, 6, 0]} rotation={[0, .35, 0]} castShadow><octahedronGeometry args={[3.3, 0]} /><meshStandardMaterial color={item.color} emissive={item.color} emissiveIntensity={.45} transparent opacity={.78} metalness={.25} roughness={.15} /></mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, .05, 0]}><ringGeometry args={[9, 9.6, 64]} /><meshBasicMaterial color={item.color} /></mesh>
        <pointLight color={item.color} intensity={38} distance={28} position={[0, 6, 0]} />
        <WorldLabel title={item.english} number={item.number} color={item.color} region={item.region} />
      </group>
    </group>
  )
}

function Mountains() {
  const mountains = [
    [-430, -330, 70], [-300, -430, 75], [-120, -445, 60], [100, -440, 68], [290, -410, 74],
    [430, -300, 70], [445, -120, 65], [440, 110, 72], [350, 330, 78], [170, 435, 64],
    [-40, 445, 70], [-250, 420, 78], [-420, 300, 70], [-445, 90, 64], [-440, -130, 72],
  ]
  return (
    <group>
      {mountains.map(([x, z, size], index) => (
        <RigidBody key={index} type="fixed" position={[x, size * .32 - .2, z]} rotation={[0, index * .61, 0]} colliders={false}>
          <CuboidCollider args={[size * .42, size * .32, size * .42]} friction={1.2} restitution={0} />
          <group>
            <mesh receiveShadow castShadow>
              <coneGeometry args={[size * .72, size, 5]} />
              <meshStandardMaterial color={index % 2 ? '#263a35' : '#303d38'} roughness={1} flatShading />
            </mesh>
            <mesh position={[0, size * .29, 0]} castShadow>
              <coneGeometry args={[size * .29, size * .42, 5]} />
              <meshStandardMaterial color={index % 2 ? '#66716a' : '#788078'} roughness={1} flatShading />
            </mesh>
          </group>
        </RigidBody>
      ))}
    </group>
  )
}

function VehicleHeadlights({ enabled, profile, weather, timeMode, importedAE86 }) {
  const leftLight = useRef(null)
  const rightLight = useRef(null)
  const leftTarget = useRef(null)
  const rightTarget = useRef(null)
  const diffusionTexture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 512
    const context = canvas.getContext('2d')
    context.save()
    context.translate(128, 315)
    context.scale(1, 1.75)
    const gradient = context.createRadialGradient(0, 0, 8, 0, 0, 112)
    gradient.addColorStop(0, 'rgba(255,255,255,.62)')
    gradient.addColorStop(.35, 'rgba(255,255,255,.35)')
    gradient.addColorStop(.72, 'rgba(255,255,255,.12)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient
    context.beginPath()
    context.arc(0, 0, 112, 0, Math.PI * 2)
    context.fill()
    context.restore()
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }, [])

  useEffect(() => {
    if (leftLight.current && leftTarget.current) leftLight.current.target = leftTarget.current
    if (rightLight.current && rightTarget.current) rightLight.current.target = rightTarget.current
  }, [])
  useEffect(() => () => diffusionTexture.dispose(), [diffusionTexture])

  const beamDistance = weather.kind === 'fog'
    ? profile.fogDistance
    : weather.rain > 0
      ? profile.rainDistance
      : timeMode.id === 'night' ? profile.nightDistance : profile.clearDistance
  const beamIntensity = profile.intensity * (weather.kind === 'fog' ? profile.fogIntensityScale : weather.rain > 0 ? profile.rainIntensityScale : 1)
  const penetrationScale = weather.kind === 'fog' ? profile.fogIntensityScale : weather.rain > 0 ? profile.rainIntensityScale : 1
  const diffusionLength = beamDistance * (weather.kind === 'fog' || weather.rain > 0 ? .9 : .58)
  const diffusionWidth = diffusionLength * .52
  const diffusionOpacity = enabled ? (weather.kind === 'fog' ? .2 : weather.rain > 0 ? .23 : .075) * penetrationScale : 0

  return (
    <>
      <object3D ref={leftTarget} position={[-.58, .05, -78]} />
      <object3D ref={rightTarget} position={[.58, .05, -78]} />
      <spotLight name="Left headlamp" visible={enabled} ref={leftLight} position={[-.58, importedAE86?.46:.84, importedAE86?-1.80:-2.08]} color={profile.color} intensity={enabled ? beamIntensity : 0} distance={beamDistance} angle={profile.angle} penumbra={profile.penumbra} decay={profile.decay} castShadow={false} />
      <spotLight name="Right headlamp" visible={enabled} ref={rightLight} position={[.58, importedAE86?.46:.84, importedAE86?-1.80:-2.08]} color={profile.color} intensity={enabled ? beamIntensity : 0} distance={beamDistance} angle={profile.angle} penumbra={profile.penumbra} decay={profile.decay} castShadow={false} />
      <mesh name="Headlamp beam" visible={enabled} position={[0, .034, -2.4 - diffusionLength / 2]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[diffusionWidth, diffusionLength]} />
        <meshBasicMaterial map={diffusionTexture} color={profile.color} transparent opacity={diffusionOpacity} depthWrite={false} fog blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
    </>
  )
}

function DeltaHFModel({ active, accent = '#ff4d3d' }) {
  return (
    <group scale={[1.06, 1.04, .98]}>
      <mesh position={[0, .42, 0]} castShadow><boxGeometry args={[2.38, .5, 4.08]} /><meshStandardMaterial color="#15181a" roughness={.5} /></mesh>
      <mesh position={[0, .74, -.02]} castShadow><boxGeometry args={[2.26, .72, 3.92]} /><meshStandardMaterial color="#f2f0e7" metalness={.18} roughness={.3} /></mesh>
      <mesh position={[0, 1.35, .28]} castShadow><boxGeometry args={[1.86, .82, 2.12]} /><meshStandardMaterial color="#ecebe4" metalness={.15} roughness={.32} /></mesh>
      <mesh position={[0, 1.8, .3]} castShadow><boxGeometry args={[1.91, .12, 2.2]} /><meshStandardMaterial color="#f5f2e8" roughness={.3} /></mesh>

      <mesh position={[0, 1.4, -.82]} rotation={[-.13, 0, 0]}><planeGeometry args={[1.7, .68]} /><meshStandardMaterial color="#18262d" metalness={.42} roughness={.1} /></mesh>
      <mesh position={[0, 1.4, 1.39]} rotation={[.08, Math.PI, 0]}><planeGeometry args={[1.7, .68]} /><meshStandardMaterial color="#1b292f" metalness={.42} roughness={.1} /></mesh>
      {[-.941, .941].map((x) => (
        <group key={`windows-${x}`} position={[x, 1.42, .28]} rotation={[0, x < 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
          <mesh position={[-.58, 0, 0]}><planeGeometry args={[.82, .58]} /><meshStandardMaterial color="#1a2930" metalness={.38} roughness={.1} side={THREE.DoubleSide} /></mesh>
          <mesh position={[.48, 0, 0]}><planeGeometry args={[.82, .58]} /><meshStandardMaterial color="#1a2930" metalness={.38} roughness={.1} side={THREE.DoubleSide} /></mesh>
        </group>
      ))}
      {[-.48, .48].map((x) => <mesh key={`cage-${x}`} position={[x, 1.36, .24]} rotation={[0, 0, x < 0 ? -.45 : .45]}><boxGeometry args={[.055, .72, .055]} /><meshStandardMaterial color="#df362b" roughness={.45} /></mesh>)}

      <mesh position={[0, 1.03, -1.48]} castShadow><boxGeometry args={[2.18, .22, .98]} /><meshStandardMaterial color="#f3f1e8" roughness={.28} /></mesh>
      <mesh position={[0, 1.13, -1.33]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[1.56, .18]} /><meshBasicMaterial color="#17395f" /></mesh>
      <mesh position={[0, 1.136, -1.08]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[1.56, .1]} /><meshBasicMaterial color={accent} /></mesh>
      <mesh position={[0, .7, -2.02]} castShadow><boxGeometry args={[2.32, .48, .18]} /><meshStandardMaterial color="#171a1c" roughness={.42} /></mesh>
      <mesh position={[0, .66, -2.13]}><boxGeometry args={[.82, .2, .05]} /><meshStandardMaterial color="#080a0b" roughness={.8} /></mesh>
      {[-.72, -.25, .25, .72].map((x) => (
        <group key={`lamp-${x}`} position={[x, .91, -2.135]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh><cylinderGeometry args={[.19, .19, .08, 24]} /><meshStandardMaterial color={active ? '#fff4b6' : '#d8d2b0'} emissive="#ffe89a" emissiveIntensity={active ? 1.6 : .18} /></mesh>
        </group>
      ))}
      <mesh position={[0, .4, -2.16]}><boxGeometry args={[1.48, .16, .06]} /><meshStandardMaterial color="#24282a" roughness={.7} /></mesh>

      {[-1.17, 1.17].flatMap((x) => [-1.28, 1.28].map((z) => (
        <group key={`wheel-${x}-${z}`} position={[x, .36, z]} rotation={[0, 0, -Math.sign(x) * Math.PI / 2]}>
          <mesh castShadow><cylinderGeometry args={[.47, .47, .4, 20]} /><meshStandardMaterial color="#090b0c" roughness={.9} /></mesh>
          <mesh position={[0, .215, 0]}><cylinderGeometry args={[.29, .29, .035, 14]} /><meshStandardMaterial color="#ecebe5" metalness={.55} roughness={.22} /></mesh>
          <mesh position={[0, .236, 0]}><cylinderGeometry args={[.08, .08, .04, 12]} /><meshStandardMaterial color={accent} metalness={.5} roughness={.3} /></mesh>
        </group>
      )))}
      {[-1.13, 1.13].flatMap((x) => [-1.28, 1.28].map((z) => <mesh key={`flare-${x}-${z}`} position={[x, .72, z]} castShadow><boxGeometry args={[.26, .36, .92]} /><meshStandardMaterial color="#f4f1e7" roughness={.3} /></mesh>))}

      {[-1.135, 1.135].map((x) => (
        <group key={`stripe-${x}`} position={[x, .91, .18]} rotation={[0, x < 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
          <mesh position={[0, .12, .006]}><planeGeometry args={[2.45, .12]} /><meshBasicMaterial color="#193e70" side={THREE.DoubleSide} /></mesh>
          <mesh position={[0, 0, .008]}><planeGeometry args={[2.45, .09]} /><meshBasicMaterial color="#4fb4df" side={THREE.DoubleSide} /></mesh>
          <mesh position={[0, -.105, .01]}><planeGeometry args={[2.45, .1]} /><meshBasicMaterial color={accent} side={THREE.DoubleSide} /></mesh>
          <mesh position={[.05, .28, .012]}><circleGeometry args={[.3, 32]} /><meshBasicMaterial color="#f7f5ec" side={THREE.DoubleSide} /></mesh>
          <mesh position={[.05, .28, .014]}><ringGeometry args={[.22, .26, 32]} /><meshBasicMaterial color="#151719" side={THREE.DoubleSide} /></mesh>
        </group>
      ))}

      <mesh position={[0, .88, 2.01]}><boxGeometry args={[2.18, .54, .16]} /><meshStandardMaterial color="#f1efe6" roughness={.32} /></mesh>
      {[-.68, .68].map((x) => <mesh key={`tail-${x}`} position={[x, .91, 2.105]}><boxGeometry args={[.48, .21, .06]} /><meshStandardMaterial color="#b51d19" emissive="#ff2e23" emissiveIntensity={.55} /></mesh>)}
      <mesh position={[0, 1.83, 1.6]} castShadow><boxGeometry args={[2.04, .1, .46]} /><meshStandardMaterial color="#171a1b" roughness={.32} /></mesh>
      {[-.78, .78].map((x) => <mesh key={`spoiler-${x}`} position={[x, 1.68, 1.55]}><boxGeometry args={[.09, .34, .12]} /><meshStandardMaterial color="#171a1b" roughness={.35} /></mesh>)}
      <mesh position={[0, .42, 2.12]}><boxGeometry args={[.74, .22, .05]} /><meshStandardMaterial color="#f3f0db" roughness={.55} /></mesh>
    </group>
  )
}

function GhostVehicleModel({ model, accent, opacity = .5 }) {
  if(model==='ae86')return <group position={[0,-.12,0]}><ImportedAE86 ghostOpacity={opacity}/></group>
  const rally = model === 'rally1'
  const formula = model === 'fe'
  const bodyColor = formula ? '#e63232' : rally ? accent : '#e9e8df'
  const darkColor = formula ? '#f5f2e9' : rally ? '#17262d' : '#11181c'
  const transparent = opacity < 1
  const depthWrite = opacity >= 1
  return (
    <group>
      <mesh position={[0, .62, 0]} renderOrder={2}>
        <boxGeometry args={formula ? [1.08, .36, 3.62] : rally ? [2.08, .58, 3.72] : [1.68, .52, 3.56]} />
        <meshStandardMaterial color={bodyColor} emissive={bodyColor} emissiveIntensity={transparent ? .16 : .025} transparent={transparent} opacity={opacity} depthWrite={depthWrite} roughness={.35} />
      </mesh>
      <mesh position={[0, 1.12, .05]} renderOrder={2}>
        <boxGeometry args={formula ? [.72, .38, 1.08] : rally ? [1.64, .65, 1.76] : [1.38, .58, 1.7]} />
        <meshStandardMaterial color={darkColor} emissive={bodyColor} emissiveIntensity={transparent ? .08 : .01} transparent={transparent} opacity={opacity} depthWrite={depthWrite} roughness={.25} />
      </mesh>
      <mesh position={[0, .53, -1.83]} renderOrder={2}>
        <boxGeometry args={formula ? [2.5, .1, .42] : rally ? [2.2, .18, .32] : [1.72, .16, .28]} />
        <meshStandardMaterial color={bodyColor} emissive={bodyColor} emissiveIntensity={transparent ? .2 : .03} transparent={transparent} opacity={opacity} depthWrite={depthWrite} roughness={.35} />
      </mesh>
      {(rally || formula) && <mesh position={[0, formula ? 1.15 : 1.56, 1.67]} rotation={[.1, 0, 0]} renderOrder={2}>
        <boxGeometry args={[formula ? 2.12 : 2.32, .1, .4]} />
        <meshStandardMaterial color={darkColor} transparent={transparent} opacity={opacity} depthWrite={depthWrite} roughness={.28} />
      </mesh>}
      {[-1, 1].flatMap((side) => [-1.22, 1.22].map((axle) => (
        <group key={`${side}-${axle}`} position={[side * (formula ? 1.13 : rally ? 1.03 : .82), .36, axle]} rotation={[0, 0, Math.PI / 2]}>
          <mesh renderOrder={2}>
            <cylinderGeometry args={[rally ? .46 : .42, rally ? .46 : .42, rally ? .34 : .3, 14]} />
            <meshStandardMaterial color="#11161a" transparent={transparent} opacity={opacity} depthWrite={depthWrite} roughness={.8} />
          </mesh>
        </group>
      )))}
    </group>
  )
}

function RallyCar({ active, controls, resetSignal, instrumentMotion, onTelemetry, carSetup, driveConfig, track, cameraMode, graphics, weather, timeMode, tireWearInit, fuelInit, anomalyType }) {
  const body = useRef()
  const wheelMotion=useRef({distance:0,steer:0,forwardAccel:0,rightAccel:0,rearLeftOffset:0,rearRightOffset:0})
  const previousWheels = useRef({ ...wheelMotion.current })
  const visibleWheels = useRef({ ...wheelMotion.current })
  const physicsRemainder = useRef(0)
  const previousVelocity=useRef({x:0,z:0})
  const visualBody=useRef()
  const ghostGroup = useRef()
  const grassDustMesh = useRef()
  const asphaltDustMesh = useRef()
  const gravelDustMesh = useRef()
  const snowDustMesh = useRef()
  const snowMaps = useMemo(() => track.id === 'alpine_snow' ? makeSnowWheelMaps() : null, [track.id])
  useEffect(() => () => { if (snowMaps) Object.values(snowMaps).forEach(map => map.dispose()) }, [snowMaps])
  const snowSkid = useRef(), iceSkid = useRef()
  const skidMesh = useRef()
  const markMeshes = useMemo(() => ({ rubber: skidMesh, snow: snowSkid, ice: iceSkid }), [])
  const effectsDirty = useRef(true)
  const { camera } = useThree()
  const forward = useMemo(() => new THREE.Vector3(), [])
  const right = useMemo(() => new THREE.Vector3(), [])
  const quaternion = useMemo(() => new THREE.Quaternion(), [])
  const camPosition = useMemo(() => new THREE.Vector3(), [])
  const cameraForward = useMemo(() => new THREE.Vector3(), [])
  const renderOrigin = useMemo(() => new THREE.Vector3(), [])
  const previousOrigin = useMemo(() => new THREE.Vector3(), [])
  const snapView = useRef(true)
  const cameraGrade = useRef(0)
  const windMotion = useRef({speed:0, accelerating:false, boosting:false})
  const lookTarget = useMemo(() => new THREE.Vector3(), [])
  const lastReport = useRef(0)
  const gearState = useRef({ mode: 1, locked: false, backPulse: 0, downshiftPulse: 0, upshiftPulse: 0, gearLockPulse: 0, headlightsPulse: 0, lastBackTap: -10, enteredAt: 0, manualUntil: 0, shiftUntil: 0 })
  const [headlightsOn, setHeadlightsOn] = useState(false)
  const [brakeLightsOn, setBrakeLightsOn] = useState(false)
  const anomalyBrakeGroup = useRef()
  const [anomalyLensesOn, setAnomalyLensesOn] = useState(false)
  const lastSpeed = useRef(0)
  const brakeLightsRef = useRef(false)
  const tireWear = useRef(0)
  const fuel = useRef(1)
  const wasActive = useRef(false)
  const yawState = useRef(0)
  const steerState = useRef(0)
  const feSteerHold = useRef(createFeSteerHold())
  const feLineSteering = useRef(createFeLineSteering())
  const handbrakeState = useRef(0)
  const brakePedalState = useRef(0)
  const wheelBrakeState = useRef(createWheelBrakeState(0, driveConfig.model))
  const wheelBrakeResult = useRef(null)
  const brakeCorneringBlend = useRef(0)
  const feBrakeGuidanceAmount = useRef(0)
  const brakeSlideRecovery = useRef(0)
  const brakeSteeringAngle = useRef(0)
  const brakeLateralLoad = useRef({ valid: false, x: 0, z: 0, acceleration: 0 })
  const throttleSteerState = useRef(0)
  const motionState = useRef({ accel: 0, brake: 0 })
  const drivingClock = useRef(0)
  const cameraFeedbackState = useRef(1)
  const cameraLookState = useRef(0)
  const launchState = useRef({ charge: 0, power: 0, armed: false, activeUntil: 0 })
  const lapState = useRef({ running: false, start: 0, checkpoint: 0, laps: 0, circuitLaps: 0, best: null, last: null, prevFinishProgress: -16, currentPath: [], lastSample: -1, sectorIndex: 0, sectorStart: 0, sectorTimes: [], bestSectors: [null, null, null], lastSectors: [], delta: null, bestRefIndex: 0, finishSerial: 0, personalBest: false })
  const progressSampleIndex = useRef(0)
  const ghostRecord = useRef(null)
  const ghostPlayback = useRef({ active: false, start: 0, index: 0 })
  const dustParticles = useMemo(() => Array.from({ length: 420 }, () => ({ life: 0, maxLife: 1, position: new THREE.Vector3(), velocity: new THREE.Vector3(), size: 0, surface: 'grass' })), [])
  const skidMarks = useMemo(() => Array.from({ length: 720 }, () => ({ life: 0, maxLife: 6, length: .2, position: new THREE.Vector3(), quaternion: new THREE.Quaternion() })), [])
  const effectState = useRef({ dustIndex: 0, skidIndex: 0, dustTimer: 0, side: 1, lastSkid: [null, null, null, null] })
  const effectObject = useMemo(() => new THREE.Object3D(), [])
  const liveDust = useMemo(() => [], [])
  const liveSkids = useMemo(() => [], [])
  const dustMeshRefs = useMemo(() => ({ grass: grassDustMesh, asphalt: asphaltDustMesh, gravel: gravelDustMesh, snow: snowDustMesh }), [])

  useEffect(() => {
    camera.far = graphics.renderDistance
    camera.updateProjectionMatrix()
  }, [camera, graphics.renderDistance])

  useEffect(() => {
    if (!body.current) return
    body.current.setTranslation({ x: track.startPosition[0], y: track.startPosition[1], z: track.startPosition[2] }, true)
    const startRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), track.startYaw)
    body.current.setRotation({ x: startRotation.x, y: startRotation.y, z: startRotation.z, w: startRotation.w }, true)
    body.current.setLinvel({ x: 0, y: 0, z: 0 }, true)
    body.current.setAngvel({ x: 0, y: 0, z: 0 }, true)
    Object.assign(instrumentMotion.current,{previousSpeed:0,speed:0,previousRevs:0,revs:0})
    instrumentMotion.current.paint?.(0,0)
    gearState.current = { mode: 1, locked: false, backPulse: controls.current.backPulse, downshiftPulse: controls.current.downshiftPulse, upshiftPulse: controls.current.upshiftPulse, gearLockPulse: controls.current.gearLockPulse, headlightsPulse: controls.current.headlightsPulse, lastBackTap: -10, enteredAt: 0, manualUntil: 0, shiftUntil: 0 }
    yawState.current = 0
    steerState.current = 0
    feSteerHold.current = createFeSteerHold()
    feLineSteering.current = createFeLineSteering()
    handbrakeState.current = 0
    brakePedalState.current = 0
    wheelBrakeState.current = createWheelBrakeState(0, driveConfig.model)
    wheelBrakeResult.current = null
    brakeCorneringBlend.current = 0
    feBrakeGuidanceAmount.current = 0
    brakeSlideRecovery.current = 0
    brakeSteeringAngle.current = 0
    brakeLateralLoad.current.valid = false
    throttleSteerState.current = 0
    motionState.current = { accel: 0, brake: 0 }
    lastSpeed.current = 0
    brakeLightsRef.current = false
    setAnomalyLensesOn(false)
    setBrakeLightsOn(false)
    tireWear.current = tireWearInit
    fuel.current = fuelInit
    cameraFeedbackState.current = driveConfig.tuning.cameraFeedback * graphics.cameraFeedback / 100
    cameraLookState.current = 0
    snapView.current = true
    launchState.current = { charge: 0, power: 0, armed: false, activeUntil: 0 }
    let savedGhost = null
    try {
      const stored = localStorage.getItem(`ae86-rally-ghost-v3:${track.recordId || track.id}:${driveConfig.id}`)
      const parsed = stored ? JSON.parse(stored) : null
      if (parsed?.lapTime > 0 && Array.isArray(parsed.points) && parsed.points.length > 1) savedGhost = parsed
    } catch { /* Ignore unavailable or invalid local records. */ }
    if (savedGhost?.points) {
      savedGhost.points = savedGhost.points.map((point) => ({ ...point, p: Number.isFinite(point.p) ? point.p : getTrackProgressAt(point.x, point.z, track) }))
    }
    ghostRecord.current = savedGhost
    ghostPlayback.current = { active: false, start: 0, index: 0 }
    if (ghostGroup.current) ghostGroup.current.visible = false
    lapState.current = { running: false, start: 0, checkpoint: 0, laps: 0, circuitLaps: 0, best: savedGhost?.lapTime ?? null, last: null, prevFinishProgress: -16, currentPath: [], lastSample: -1, sectorIndex: 0, sectorStart: 0, sectorTimes: [], bestSectors: savedGhost?.sectors || [null, null, null], lastSectors: [], delta: null, bestRefIndex: 0, finishSerial: 0, personalBest: false }
    progressSampleIndex.current = 0
    dustParticles.forEach((particle) => { particle.life = 0 })
    skidMarks.forEach((mark) => { mark.life = 0 })
    liveDust.length = liveSkids.length = 0
    effectsDirty.current = true
    effectState.current = { dustIndex: 0, skidIndex: 0, dustTimer: 0, side: 1, lastSkid: [null, null, null, null] }
  // Changing cars in the pit keeps the current world position. A full reset
  // still runs when the track changes or the player explicitly resets the car.
  }, [resetSignal, track])

  useEffect(() => {
    tireWear.current = tireWearInit
  }, [tireWearInit])

  useEffect(() => {
    fuel.current = fuelInit
  }, [fuelInit])

  useEffect(() => {
    if (typeof gearState.current.mode === 'number' && gearState.current.mode > driveConfig.maxGear) gearState.current.mode = driveConfig.maxGear
  }, [driveConfig.maxGear])

  useLayoutEffect(() => {
    snapView.current = true
  }, [cameraMode])

  useLayoutEffect(() => {
    if (!active) {
      wasActive.current = false
      feSteerHold.current = createFeSteerHold()
      feLineSteering.current = createFeLineSteering()
      windMotion.current.speed = 0
    }
  }, [active])

  // Rapier has now interpolated the rendered body for this frame. Read that pose
  // for both the lens and the visible pitch, immediately before the scene is drawn.
  useFrame((_,delta)=>{
    const shell=visualBody.current
    if(!shell?.parent)return
    const root=shell.parent, pos=root.getWorldPosition(renderOrigin)
    root.getWorldQuaternion(quaternion)
    forward.set(0,0,-1).applyQuaternion(quaternion)
    right.set(1,0,0).applyQuaternion(quaternion)
    const lookAngle=cameraLookState.current*1.12
    cameraForward.copy(forward).multiplyScalar(Math.cos(lookAngle)).addScaledVector(right,Math.sin(lookAngle))
    const cameraFeedback = cameraFeedbackState.current
    const groundHeight=track.groundAt || track.elevation
    const cameraDistance = (driveConfig.model === 'ae86' ? 7.85 : 9.2) - motionState.current.accel * .62 * cameraFeedback + motionState.current.brake * .48 * cameraFeedback
    if (cameraMode === 'cockpit') {
      const cleanEyeHeight = driveConfig.model === 'fe' ? .92 : 1.48
      camPosition.set(pos.x, pos.y + cleanEyeHeight, pos.z).addScaledVector(forward, 1.12)
      lookTarget.copy(camPosition).addScaledVector(cameraForward,18)
      lookTarget.y-=.8
    } else {
      camPosition.copy(pos).addScaledVector(cameraForward,-cameraDistance)
      camPosition.y+=driveConfig.model === 'rally1' ? 3.05 : driveConfig.model === 'ae86' ? 3.10 : 3.65
      if (groundHeight) camPosition.y = Math.max(camPosition.y, groundHeight(camPosition.x, camPosition.z) + 1.15)
    }
    if (cameraMode === 'cockpit' || snapView.current) camera.position.copy(camPosition)
    else {
      camera.position.sub(previousOrigin).add(pos)
      camera.position.lerp(camPosition, 1 - Math.exp(-(7 + cameraFeedback * 1.1) * delta))
    }
    if (cameraMode !== 'cockpit') {
      // Aim along the actual chase offset. Using the new heading while the
      // camera is still rounding the bend pulls the car sideways on screen.
      cameraForward.set(pos.x - camera.position.x, 0, pos.z - camera.position.z).normalize()
      const aimHeight = driveConfig.model === 'rally1' ? .64 : .9
      lookTarget.set(pos.x, pos.y + aimHeight, pos.z).addScaledVector(cameraForward, 3.8)
    }
    if(groundHeight){
      // Follow the elevation along the sightline; keep the chase camera above the bank at hairpins.
      // Average the grade across the car and the road ahead. A one-sided
      // sample on a single terrain triangle makes the horizon judder at seams.
      const span = 3.2
      const ahead = groundHeight(pos.x + cameraForward.x * span, pos.z + cameraForward.z * span)
      const behind = groundHeight(pos.x - cameraForward.x * span, pos.z - cameraForward.z * span)
      const grade = (ahead - behind) / (2 * span)
      cameraGrade.current = snapView.current ? grade : THREE.MathUtils.lerp(cameraGrade.current, grade, 1 - Math.exp(-delta * 8))
      lookTarget.y += cameraGrade.current * (cameraMode === 'cockpit' ? 18 : 3.8)
    }
    snapView.current=false
    previousOrigin.copy(pos)
    if(groundHeight && cameraMode!=='cockpit')camera.position.y=Math.max(camera.position.y,groundHeight(camera.position.x,camera.position.z)+.85)
    if (camera.isPerspectiveCamera) {
      const baseFov = cameraMode === 'cockpit' ? Math.min(82, graphics.fieldOfView + 8) : graphics.fieldOfView
      const targetFov = baseFov + motionState.current.accel * (cameraMode === 'cockpit' ? 2 : 3) * cameraFeedback - motionState.current.brake * 1.4 * cameraFeedback
      const nextFov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-delta * 4.5))
      const zoom = cameraMode === 'chase' && driveConfig.model === 'rally1' ? 1.10 : 1
      if (Math.abs(nextFov - camera.fov) > .002 || camera.zoom !== zoom) {
        camera.fov = nextFov
        camera.zoom = zoom
        camera.updateProjectionMatrix()
      }
    }
    camera.lookAt(lookTarget)

    if(groundHeight){
      const grade=(dir,span)=>(groundHeight(pos.x+dir.x*span,pos.z+dir.z*span)-groundHeight(pos.x-dir.x*span,pos.z-dir.z*span))/(2*span)
      const blend = 1 - Math.exp(-delta * 14)
      shell.rotation.x = THREE.MathUtils.lerp(shell.rotation.x,Math.atan(grade(forward,1.28)),blend)
      shell.rotation.z = THREE.MathUtils.lerp(shell.rotation.z,Math.atan(grade(right,.92)),blend)
    }else shell.rotation.set(0,0,0)
  },.5)

  useBeforePhysicsStep(() => {
    if (!body.current) return
    const delta = DRIVE_STEP
    physicsRemainder.current -= delta
    Object.assign(previousWheels.current, wheelMotion.current)
    drivingClock.current = advanceDrivingClock(drivingClock.current,delta,active)
    const state = { clock: { elapsedTime: drivingClock.current } }
    const rigid = body.current
    const pos = rigid.translation()
    const rot = rigid.rotation()
    const velocity = rigid.linvel()
    const input = controls.current
    const tuning = driveConfig.tuning
    const gearRatio = carSetup.gearRatio
    const ratioTopSpeedScale = getRatioTopSpeedScale(gearRatio)
    const ratioGearTopScale = getRatioGearTopScale(gearRatio, driveConfig)
    const ratioAccelerationScale = getRatioAccelerationScale(gearRatio, driveConfig)
    const ratioShiftScale = getRatioShiftSpeedScale(gearRatio, driveConfig)
    const maxGear = driveConfig.maxGear
    const tireCompound = TIRE_COMPOUNDS[carSetup.tireCompound] || TIRE_COMPOUNDS.mediumSoft
    const tireShiftScale = getTireShiftScale(tireCompound, maxGear)
    const rainInstability = weather.rain > 0 ? (1 - tireCompound.wetRecovery) : 0
    const roadId = getSurfaceAt(pos.x, pos.z, track)
    const surfaceId = surfaceFamily(roadId)
    const surface = SURFACE_TUNING[surfaceId]
    const weatherGrip = getWeatherTireScale(weather, tireCompound, surfaceId, 'grip')
    const weatherAcceleration = getWeatherTireScale(weather, tireCompound, surfaceId, 'acceleration')
    const weatherSpeed = getWeatherTireScale(weather, tireCompound, surfaceId, 'speed')
    const currentSpeedKmhForService = Math.hypot(velocity.x, velocity.z) * 3.6
    const insidePitLane = isInsidePitServiceZone(pos.x, pos.z, track)
    const pitServiceActive = RESOURCE_SYSTEM_ENABLED && active && insidePitLane && currentSpeedKmhForService <= PIT_SERVICE.maxSpeedKmh
    const surfaceTraction = surfaceId === 'gravel' ? (tuning.gravelTraction || 1) : surfaceId === 'grass' ? (tuning.grassTraction || 1) : 1
    const wearGripScale = RESOURCE_SYSTEM_ENABLED ? getWearGripScale(tireWear.current) : 1
    const wearPerformanceScale = RESOURCE_SYSTEM_ENABLED ? getWearPerformanceScale(tireWear.current) : 1
    const fuelPerformanceScale = RESOURCE_SYSTEM_ENABLED ? getFuelPerformanceScale(fuel.current) : 1
    const surfaceSpeed = (tuning.surfaceSpeedScale?.[roadId] ?? surface.speed) * tireCompound.speed[surfaceId] * weatherSpeed * wearPerformanceScale * fuelPerformanceScale
    const surfaceAcceleration = (tuning.surfaceAccelerationScale?.[roadId] ?? surface.acceleration) * tireCompound.acceleration[surfaceId] * weatherAcceleration * wearPerformanceScale * fuelPerformanceScale
    // 抓地统一口径：surfaceGripScale 直接表示"相对柏油路面基准的抓地保留"，
    // 与加速/极速同一套递减顺序（草地 > 砂石）。base lateralGrip/traction 已折进 surfaceGripScale。
    const offroadTireGripScale = getOffroadTireGripScale(tireWear.current, tireCompound)
    const effectiveSurfaceGrip = (tuning.surfaceGripScale?.[roadId] ?? (surface.lateralGrip * surfaceTraction)) * tireCompound.grip[surfaceId] * weatherGrip * wearGripScale * offroadTireGripScale
    quaternion.set(rot.x, rot.y, rot.z, rot.w)
    forward.set(0, 0, -1).applyQuaternion(quaternion).normalize()
    right.set(1, 0, 0).applyQuaternion(quaternion).normalize()
    const launch = launchState.current
    let launchCharging = false
    let launchActive = false

    const justActivated = active && !wasActive.current
    if (justActivated) {gearState.current.enteredAt = state.clock.elapsedTime; snapView.current = true}
    wasActive.current = active
    const brakeSignalTime = state.clock.elapsedTime % 4.2
    const anomalousBrakeSignal = active && anomalyType === 'brakelights' && (
      brakeSignalTime < .34
      || (brakeSignalTime > .55 && brakeSignalTime < .89)
      || (brakeSignalTime > 1.1 && brakeSignalTime < 1.44)
      || (brakeSignalTime > 1.78 && brakeSignalTime < 2.72)
    )
    if (anomalyBrakeGroup.current && anomalyBrakeGroup.current.visible !== anomalousBrakeSignal) {
      anomalyBrakeGroup.current.visible = anomalousBrakeSignal
      setAnomalyLensesOn(anomalousBrakeSignal)
    }
    if (active) {
      const gear = gearState.current
      const currentForward = velocity.x * forward.x + velocity.z * forward.z
      const currentLateral = velocity.x * right.x + velocity.z * right.z
      const currentSpeedKmh = Math.hypot(velocity.x, velocity.z) * 3.6
      const isBraking = Boolean(input.back && gear.mode !== 'R')
      const isDrifting = Boolean(input.drift && currentSpeedKmh > 4)
      const isAccelerating = Boolean(input.forward && gear.mode !== 'R')
      const isDecelerating = currentSpeedKmh < lastSpeed.current - .12
      lastSpeed.current = currentSpeedKmh
      const nextBrakeLights = (currentSpeedKmh < .8) ? false : (isBraking || isDrifting) ? true : isAccelerating ? false : (isDecelerating ? true : brakeLightsRef.current)
      if (nextBrakeLights !== brakeLightsRef.current) {
        brakeLightsRef.current = nextBrakeLights
        setBrakeLightsOn(nextBrakeLights)
      }
      const fuelAvailable = !RESOURCE_SYSTEM_ENABLED || fuel.current > .0001
      const boostRequested = Boolean(fuelAvailable && input.boost && input.forward && gear.mode !== 'R')
      const changeGear = (nextMode) => {
        if (nextMode === gear.mode) return
        gear.mode = nextMode
        gear.enteredAt = state.clock.elapsedTime
        gear.shiftUntil = state.clock.elapsedTime + (boostRequested ? tuning.boostShiftDuration : .1)
      }
      const backPressed = input.backPulse !== gear.backPulse
      const downshiftCount = Math.max(0, input.downshiftPulse - gear.downshiftPulse)
      const upshiftCount = Math.max(0, input.upshiftPulse - gear.upshiftPulse)
      const gearLockPressed = input.gearLockPulse !== gear.gearLockPulse
      const headlightsPressed = input.headlightsPulse !== gear.headlightsPulse
      gear.backPulse = input.backPulse
      gear.downshiftPulse = input.downshiftPulse
      gear.upshiftPulse = input.upshiftPulse
      gear.gearLockPulse = input.gearLockPulse
      gear.headlightsPulse = input.headlightsPulse
      if (gearLockPressed) {
        gear.locked = !gear.locked
        gear.manualUntil = gear.locked ? Number.POSITIVE_INFINITY : state.clock.elapsedTime + BASE_AUTO_SHIFT.manualHoldSeconds
      }
      if (headlightsPressed) setHeadlightsOn((value) => !value)
      if (!gear.locked && input.forward && gear.mode === 'R') {
        changeGear(1)
      }
      if (!gear.locked && (upshiftCount || downshiftCount) && gear.mode !== 'R') {
        changeGear(THREE.MathUtils.clamp(gear.mode + upshiftCount - downshiftCount, 1, maxGear))
        gear.manualUntil = state.clock.elapsedTime + BASE_AUTO_SHIFT.manualHoldSeconds
      }
      if (!gear.locked && backPressed && Math.abs(currentForward) < .8) {
        if (state.clock.elapsedTime - gear.lastBackTap <= .45) {
          changeGear('R')
          gear.lastBackTap = -10
          gear.manualUntil = state.clock.elapsedTime + BASE_AUTO_SHIFT.manualHoldSeconds
        } else {
          gear.lastBackTap = state.clock.elapsedTime
        }
      }
      if (!gear.locked && gear.mode !== 'R' && state.clock.elapsedTime >= gear.manualUntil) {
        const timeInGear = state.clock.elapsedTime - gear.enteredAt
        const minimumGearTime = getMinimumGearTime(BASE_AUTO_SHIFT.minGearTime[gear.mode], gearRatio, driveConfig, tireShiftScale, boostRequested ? tuning.boostShiftTimeScale : 1)
        if (gear.mode < maxGear && input.forward && currentSpeedKmh >= getUpshiftSpeedKmh(gear.mode, BASE_AUTO_SHIFT, BASE_GEAR_TUNING, surfaceId) * tuning.topSpeedScale * surfaceSpeed * ratioShiftScale && timeInGear >= minimumGearTime) {
          changeGear(gear.mode + 1)
        } else if (gear.mode > 1 && currentSpeedKmh < getDownshiftSpeedKmh(gear.mode, BASE_AUTO_SHIFT, BASE_GEAR_TUNING) * tuning.topSpeedScale * surfaceSpeed * ratioShiftScale && timeInGear >= .32) {
          changeGear(gear.mode - 1)
        }
      }
      if (shouldRestoreFeLaunchGear({ model: driveConfig.model, mode: gear.mode, locked: gear.locked,
        forward: input.forward, back: input.back, drift: input.drift, speedKmh: currentSpeedKmh,
        manualShift: Boolean(upshiftCount || downshiftCount), fuelAvailable })) {
        changeGear(1)
        gear.shiftUntil = state.clock.elapsedTime
        gear.manualUntil = state.clock.elapsedTime
      }
      const forwardThrottle = Boolean(fuelAvailable && input.forward && gear.mode !== 'R')
      const reverseThrottle = Boolean(fuelAvailable && input.back && gear.mode === 'R')
      const braking = Boolean(input.back && gear.mode !== 'R')
      const throttleSteerRate = forwardThrottle ? (tuning.throttleSteerBuildRate ?? 8) : (tuning.throttleSteerReleaseRate ?? 10)
      throttleSteerState.current = THREE.MathUtils.lerp(throttleSteerState.current, forwardThrottle ? 1 : 0, Math.min(1, delta * throttleSteerRate))
      const brakePedalRate = braking ? (tuning.brakeInputRate ?? 12) : (tuning.brakeReleaseRate ?? 15)
      brakePedalState.current = THREE.MathUtils.lerp(brakePedalState.current, braking ? 1 : 0, driveConfig.model === 'fe' ? 1 - Math.exp(-delta * brakePedalRate) : Math.min(1, delta * brakePedalRate))
      const brakePedal = brakePedalState.current
      const throttle = Number(forwardThrottle) - Number(reverseThrottle)
      const rawSteer = Number(input.left) - Number(input.right)
      const steerRate = rawSteer === 0 ? tuning.steerReturnRate : tuning.steerInputRate
      steerState.current += THREE.MathUtils.clamp(rawSteer - steerState.current, -delta * steerRate, delta * steerRate)
      const steer = steerState.current
      const boosting = boostRequested && forwardThrottle
      const handbrakeTarget = input.drift ? 1 : 0
      const handbrakeRate = handbrakeTarget ? (tuning.handbrakeEngageRate ?? 8.5) : (tuning.handbrakeReleaseRate ?? 11.5)
      handbrakeState.current = THREE.MathUtils.lerp(handbrakeState.current, handbrakeTarget, Math.min(1, delta * handbrakeRate))
      const handbrakeThreshold = tuning.handbrakeEngageThreshold ?? 0
      const handbrakeRange = Math.max(.01, 1 - handbrakeThreshold)
      const handbrakeAmount = Math.pow(THREE.MathUtils.clamp((handbrakeState.current - handbrakeThreshold) / handbrakeRange, 0, 1), tuning.handbrakeSnapExponent ?? 1)
      const drifting = handbrakeAmount > .06 && Math.abs(currentForward) > 4
      const traveledMeters = Math.hypot(velocity.x, velocity.z) * delta
      const lapMeters = Math.max(1, track.lengthKm * 1000)
      if (RESOURCE_SYSTEM_ENABLED && !pitServiceActive && traveledMeters > 0) {
        // Medium is the distance reference; braking and drifting add time-based wear.
        const rollingWear = traveledMeters / (lapMeters * TIRE_LIFE_LAPS) * tireCompound.wearRate / TIRE_COMPOUNDS.mediumSoft.wearRate
        const extraWear = ((drifting ? .7 : 0) + (braking ? .4 : 0)) * tireCompound.wearRate * delta * .002
        if (graphics.tireConsumption) tireWear.current = Math.min(1, tireWear.current + rollingWear + extraWear)
        if (graphics.fuelConsumption) fuel.current = Math.max(0, fuel.current - traveledMeters / (lapMeters * FUEL_RANGE_LAPS) * (boosting ? 1.25 : 1))
      }
      launchCharging = Boolean(forwardThrottle && input.drift && currentSpeedKmh < LAUNCH_CONTROL.stationarySpeedKmh)
      if (launchCharging) {
        launch.charge = Math.min(1, launch.charge + delta / LAUNCH_CONTROL.chargeSeconds)
        launch.armed = true
        launch.activeUntil = 0
      } else if (launch.armed && forwardThrottle && !input.drift) {
        launch.power = launch.charge
        launch.activeUntil = state.clock.elapsedTime + LAUNCH_CONTROL.releaseDuration
        launch.armed = false
        launch.charge = 0
      } else if (!forwardThrottle || braking || input.drift) {
        launch.armed = false
        launch.charge = 0
        launch.activeUntil = 0
      }
      launchActive = Boolean(forwardThrottle && !input.drift && launch.power > 0 && state.clock.elapsedTime < launch.activeUntil)
      if (!launchActive && !launchCharging && state.clock.elapsedTime >= launch.activeUntil) launch.power = 0
      const highSpeedManeuverRatio = THREE.MathUtils.clamp((currentSpeedKmh - 62) / 88, 0, 1)
      feSteerHold.current = stepFeSteerHold(feSteerHold.current, rawSteer, delta, driveConfig.model === 'fe' && !drifting)
      let feLineRequest = null
      if (driveConfig.model === 'fe' && !drifting) {
        feLineRequest = stepFeLineSteering(feLineSteering.current, {
          speed: currentForward, steer, braking, brakePedal, throttle: forwardThrottle,
          delta, tuning, wheelbase: getWheelBrakeProfile('fe').wheelbase,
          authority: (tuning.surfaceSteerScale?.[surfaceId] ?? 1) * (boosting ? tuning.boostSteerScale : 1),
          holdGain: feSteerHold.current.gain,
        })
        feLineSteering.current = feLineRequest.state
        brakeSteeringAngle.current = feLineRequest.rackAngle
      } else feLineSteering.current = createFeLineSteering()
      const maneuverLoad = Math.abs(steer) * highSpeedManeuverRatio
      const baseGearTuning = gear.mode === 'R' ? null : BASE_GEAR_TUNING[gear.mode]
      const gearTuning = baseGearTuning && {
        topSpeed: Math.min(tuning.vehicleSpeedCapKmh * ratioTopSpeedScale / 3.6, baseGearTuning.topSpeed * tuning.topSpeedScale * ratioGearTopScale) * surfaceSpeed,
        acceleration: baseGearTuning.acceleration * tuning.accelerationScale * surfaceAcceleration * ratioAccelerationScale * hardTireDriveScale(tireCompound.id, driveConfig.model, weather.id, currentSpeedKmh),
      }
      const gearWorkingSpeedKmh = gear.mode === 'R' || gear.mode === 1
        ? 0
        : getDownshiftSpeedKmh(gear.mode, BASE_AUTO_SHIFT, BASE_GEAR_TUNING) * tuning.topSpeedScale * surfaceSpeed * ratioShiftScale
      const lowRpmRatio = gearWorkingSpeedKmh > 0
        ? THREE.MathUtils.clamp(Math.abs(currentForward) * 3.6 / gearWorkingSpeedKmh, 0, 1)
        : 1
      const lowRpmCurve = lowRpmRatio ** 4
      const lowRpmPowerScale = gear.mode === 'R'
        ? 1
        : THREE.MathUtils.lerp(LOW_RPM_POWER_FLOOR[gear.mode], 1, lowRpmCurve)
      const shifting = state.clock.elapsedTime < gear.shiftUntil
      const maneuverSpeedScale = 1 - maneuverLoad * tuning.cornerTopSpeedLoss * (drifting ? 1.18 : 1)
      const cornerPowerScale = Math.max(.45, 1 - Math.abs(steer) * tuning.cornerPowerLoss)
      const target = launchCharging ? 0 : forwardThrottle ? gearTuning.topSpeed * maneuverSpeedScale : reverseThrottle ? -tuning.reverseSpeed : 0
      const aboveTurnTarget = forwardThrottle && currentForward > target && maneuverLoad > .04
      const response = forwardThrottle
        ? aboveTurnTarget
          ? tuning.cornerThrottleDrag * (.35 + maneuverLoad * .65)
          : gearTuning.acceleration * lowRpmPowerScale * cornerPowerScale * (launchActive ? 1 + launch.power * LAUNCH_CONTROL.maxAccelerationBonus : boosting ? tuning.boostMultiplier : 1)
        : reverseThrottle ? tuning.reverseResponse : 0
      const engineBraking = !braking && throttle === 0 && gear.mode !== 'R' && currentForward > gearTuning.topSpeed
      const coastSpeedKmh = Math.hypot(velocity.x, velocity.z) * 3.6
      const tailRatio = Math.min(1, coastSpeedKmh / 20)
      const coastHighSpeedRatio = Math.min(1, Math.max(0, (coastSpeedKmh - 20) / 45))
      const coastDrag = coastSpeedKmh <= 20
        ? THREE.MathUtils.lerp(tuning.coastLowDrag, .065, tailRatio * tailRatio)
        : THREE.MathUtils.lerp(.065, tuning.coastHighDrag, coastHighSpeedRatio)
      let nextForward = braking
        ? currentForward
        : engineBraking
          ? THREE.MathUtils.lerp(currentForward, gearTuning.topSpeed, Math.min(1, delta * 1.4))
        : throttle === 0
          ? currentForward * Math.max(0, 1 - delta * coastDrag)
          : forwardThrottle && !aboveTurnTarget
            ? stepGearedDrive(currentForward, target, baseGearTuning.topSpeed * tuning.topSpeedScale * ratioGearTopScale * surfaceSpeed, response, delta, driveConfig)
            : THREE.MathUtils.lerp(currentForward, target, Math.min(1, delta * response))
      if (launchCharging) nextForward = 0
      if (applyShiftCoast(shifting, forwardThrottle, braking, driveConfig.model)) nextForward = currentForward * Math.max(.96, 1 - delta * (boosting ? tuning.boostShiftDrag : .38))
      let axleYawAcceleration = 0
      if (driveConfig.model === 'ae86' && forwardThrottle && !drifting && !braking && !shifting && !launchCharging && nextForward > currentForward && delta > 0) {
        const axle = rearDriveAxle(currentForward, rigid.angvel().y, -brakeLateralLoad.current.acceleration,
          (nextForward - currentForward) / delta, effectiveSurfaceGrip, carSetup.powerLock, getWheelBrakeProfile('ae86'))
        // Blend back from the locked-tyre recovery solver as rolling grip returns.
        const rollingShare = (1 - brakeSlideRecovery.current) * (1 - brakeCorneringBlend.current)
        nextForward += (currentForward + axle.acceleration * delta - nextForward) * rollingShare
        axleYawAcceleration = axle.yawAcceleration * rollingShare
        wheelMotion.current.rearLeftOffset += (axle.leftSpeed - currentForward) * delta
        wheelMotion.current.rearRightOffset += (axle.rightSpeed - currentForward) * delta
      }
      // Keep the old pedal curve as a hydraulic TORQUE request, not a command
      // to remove chassis speed. Only tyre forces can now slow a braking car.
      // Grip includes compound, road, rain and wear once; rain never silently
      // reduces the pedal request, and bias now distributes real axle torque.
      const demandStep = .001
      const requestedVelocity = tuning.brakeDeceleration
        ? formulaBrakeVelocity(currentForward, demandStep, {
            deceleration: tuning.brakeDeceleration, lowSpeedScale: tuning.lowSpeedBrakeScale,
            force: carSetup.brakeForce, pedal: brakePedal, speedKmh: currentSpeedKmh,
          })
        : roadBrakeVelocity(currentForward, demandStep, tuning.roadBrakeDeceleration, carSetup.brakeForce)
      const brakeProfile = getWheelBrakeProfile(driveConfig.model)
      // Use actual change in travel velocity, not body yaw: a sliding/spinning
      // car is not necessarily following the curve implied by its heading.
      const lateralLoad = brakeLateralLoad.current
      const measuredLateralAcceleration = lateralLoad.valid && delta > 0
        ? ((velocity.x - lateralLoad.x) * right.x + (velocity.z - lateralLoad.z) * right.z) / delta : 0
      lateralLoad.acceleration += (THREE.MathUtils.clamp(measuredLateralAcceleration, -60, 60) - lateralLoad.acceleration) * (1 - Math.exp(-delta * 15))
      lateralLoad.x = velocity.x
      lateralLoad.z = velocity.z
      lateralLoad.valid = true
      const aeroLoadScale = 1 + (brakeProfile.downforceAt50 || 0) * Math.min(2.5, (Math.abs(currentForward) / 50) ** 2)
      const lateralCapacity = brakeProfile.peakMu * (brakeProfile.lateralMuScale ?? 1) * 9.81 * Math.max(.06, effectiveSurfaceGrip) * aeroLoadScale
      // Reserve grip for the line the driver is asking for BEFORE the brakes
      // consume it. Reserving only measured acceleration creates a deadlock:
      // brake first -> no turning -> no measured lateral load -> no grip left.
      const requestedCornerAcceleration = driveConfig.model === 'fe' && !drifting
        ? Math.abs(currentForward ** 2 * Math.tan(brakeSteeringAngle.current) / brakeProfile.wheelbase) : 0
      const tireBrakes = stepWheelBrakes(wheelBrakeState.current, {
        speed: braking ? currentForward : nextForward, delta,
        requestedDeceleration: braking ? Math.max(0, (Math.abs(currentForward) - Math.abs(requestedVelocity)) / demandStep) : 0,
        bias: carSetup.brakeBias, absStrength: carSetup.absIntervention,
        grip: effectiveSurfaceGrip, model: driveConfig.model, braking,
        lateralSpeed: currentLateral, yawRate: rigid.angvel().y,
        steeringAngle: brakeSteeringAngle.current,
        lateralDemand: THREE.MathUtils.clamp(Math.max(Math.abs(lateralLoad.acceleration), requestedCornerAcceleration) / lateralCapacity, 0, brakeProfile.corneringReserveLimit ?? .8),
      })
      wheelBrakeState.current = tireBrakes.state
      wheelBrakeResult.current = tireBrakes
      if (braking) nextForward = tireBrakes.speed
      if (launchCharging) nextForward = 0
      // Lockup wear is proportional to energy dissipated by the contact patch.
      if (RESOURCE_SYSTEM_ENABLED && graphics.tireConsumption && !pitServiceActive) {
        tireWear.current = Math.min(1, tireWear.current + tireBrakes.slipEnergy / 60000000 * tireCompound.wearRate)
      }
      if ((braking && Math.abs(nextForward) < .18) || (throttle === 0 && Math.abs(nextForward) < .015)) nextForward = 0
      nextForward *= Math.max(.76, 1 - delta * surface.rollingDrag * tireCompound.rollingDrag / surfaceTraction)
      if (drifting) nextForward *= Math.max(.82, 1 - delta * tuning.handbrakeDrag * handbrakeAmount * (1 + highSpeedManeuverRatio * .85))
      if (maneuverLoad > 0) nextForward *= Math.max(.9, 1 - delta * maneuverLoad * surface.cornerDrag * tuning.cornerRollingLoss * (drifting ? 1.3 : 1))
      const highSpeedRatio = THREE.MathUtils.clamp((coastSpeedKmh - 45) / 105, 0, 1)
      const cornerLoad = Math.abs(steer) * THREE.MathUtils.clamp((coastSpeedKmh - 58) / 102, 0, 1)
      const slipRatio = THREE.MathUtils.clamp(Math.abs(currentLateral) / (Math.abs(nextForward) + 2), 0, 1)
      const driftSaturation = 1 - THREE.MathUtils.clamp((slipRatio - .35) / .5, 0, .38)
      const driftGripScale = tuning.surfaceDriftGripScale?.[surfaceId] ?? 1
      const boostGripScale = boosting ? tuning.boostGripScale : 1
      const roadGrip = THREE.MathUtils.lerp(tuning.roadGrip, tuning.highSpeedGrip, cornerLoad * cornerLoad) * effectiveSurfaceGrip
      const handbrakeGrip = tuning.driftGrip * effectiveSurfaceGrip * driftGripScale * (1 + Math.max(0, slipRatio - .55) * .7)
      // Retain the old DEFAULT rolling-brake calibration. ABS and bias no
      // longer fake grip/steer multipliers; slip forces below cause instability.
      const brakeGripScale = braking ? .93 * (tuning.brakeGripBoost ?? 1) : 1
      const grip = THREE.MathUtils.lerp(roadGrip, handbrakeGrip, handbrakeAmount) * boostGripScale * brakeGripScale
      let nextLateral = currentLateral * Math.max(0, 1 - delta * grip)
      const moving = Math.abs(nextForward) > .35
      const direction = nextForward < 0 ? -1 : 1
      const driftPowerScale = tuning.surfaceDriftPowerScale?.[surfaceId] ?? 1
      const turnGain = THREE.MathUtils.lerp(1, tuning.driftTurnBoost * driftPowerScale * driftSaturation, handbrakeAmount)
      const surfaceSteerAuthority = tuning.surfaceSteerScale?.[surfaceId] ?? 1
      const boostSteerScale = boosting ? tuning.boostSteerScale : 1
      const steerAuthority = (1 - highSpeedRatio * tuning.highSpeedSteerLoss) * surfaceSteerAuthority * boostSteerScale
      const originalTurn = (1.15 + Math.min(Math.abs(nextForward) / 12, 1) * .85) * turnGain
      const availableLowSpeedTurn = THREE.MathUtils.lerp(tuning.lowSpeedTurnBoost ?? 1, 1, THREE.MathUtils.clamp(currentSpeedKmh / (tuning.lowSpeedTurnEndKmh ?? 70), 0, 1))
      const lowSpeedTurnScale = drifting
        ? 1
        : THREE.MathUtils.lerp(availableLowSpeedTurn, 1, throttleSteerState.current)
      const driftRecoveryScale = tuning.surfaceDriftRecoveryScale?.[surfaceId] ?? 1
      const recoveryYawBase = drifting
        ? -Math.sign(currentLateral) * Math.max(0, slipRatio - .62) * .38 * driftRecoveryScale
        : -Math.sign(currentLateral) * slipRatio * tuning.recoveryAssist * (1 - rainInstability * .78)
      const recoveryYaw = recoveryYawBase * (boosting ? tuning.boostRecoveryScale : 1)
      const handbrakeYaw = drifting ? steer * direction * tuning.handbrakeYawKick * driftPowerScale * handbrakeAmount * driftSaturation * Math.min(Math.abs(nextForward) / 13, 1) : 0
      const normalTurnScale = drifting ? 1 : braking ? (tuning.brakeTurnBaseScale ?? tuning.normalTurnScale ?? 1) : (tuning.normalTurnScale || 1)
      const pedalTurnScale = drifting || braking
        ? 1
        : THREE.MathUtils.lerp(tuning.coastTurnBoost ?? 1, tuning.throttleTurnScale ?? 1, throttleSteerState.current)
      const brakeSteerScale = braking ? .93 * (tuning.brakeSteerBoost ?? 1) : 1
      const holdTurnScale = feSteerHold.current.gain
      const drivingYaw = steer * direction * originalTurn * steerAuthority * normalTurnScale * lowSpeedTurnScale * pedalTurnScale * brakeSteerScale * holdTurnScale
      const yawLimit = tuning.maxYawRateLow
        ? THREE.MathUtils.lerp(tuning.maxYawRateLow, tuning.maxYawRateHigh ?? tuning.maxYawRateLow, highSpeedRatio) * (braking ? (tuning.brakeYawLimitScale ?? 1) : 1) * holdTurnScale
        : Infinity
      // At walking speed extra brake steering must not pivot a full-length
      // formula chassis around a sub-metre radius. Respect the rack stop.
      const rackYawLimit = driveConfig.model === 'fe' && !drifting ? Math.abs(nextForward) * Math.tan(.62) / brakeProfile.wheelbase : Infinity
      const supportedYawLimit = Math.min(yawLimit, rackYawLimit)
      const balance = braking && !drifting
        ? rollingBrakeBalance(tireBrakes.front, tireBrakes.rear) : 1
      const limitedDrivingYaw = feLineRequest
        ? THREE.MathUtils.clamp(nextForward * feLineRequest.curvature * balance, -rackYawLimit, rackYawLimit)
        : THREE.MathUtils.clamp(drivingYaw * balance, -supportedYawLimit, supportedYawLimit)
      const targetYaw = moving ? limitedDrivingYaw + recoveryYaw + handbrakeYaw : 0
      const normalYaw = THREE.MathUtils.lerp(yawState.current, targetYaw, Math.min(1, delta * tuning.yawResponse))
      if (!feLineRequest) brakeSteeringAngle.current = THREE.MathUtils.clamp(Math.atan(brakeProfile.wheelbase * limitedDrivingYaw / ((nextForward < 0 ? -1 : 1) * Math.max(2.5, Math.abs(nextForward)))), -.62, .62)
      const excessiveSlip = Math.max(tireBrakes.front.slip, tireBrakes.rear.slip)
      const lockDynamics = !drifting && Math.abs(nextForward) > 2.2
        ? THREE.MathUtils.clamp((excessiveSlip - (driveConfig.model === 'fe' ? .32 : .18)) / (driveConfig.model === 'fe' ? .5 : .44), 0, 1) : 0
      const sideAngle = Math.atan2(Math.abs(currentLateral), Math.max(1, Math.abs(nextForward)))
      // AE86/Rally may retain a real brake-induced slide after pedal release.
      // This memory requires actual rear lock + sideslip; ABS settings alone
      // cannot grant it. Wheel forces, not a free drift impulse, recover the car.
      if (driveConfig.model !== 'fe' && !drifting && tireBrakes.rear.slidingWeight > .35 && tireBrakes.rear.slip > tireBrakes.front.slip + .12 && sideAngle > .035) brakeSlideRecovery.current = 1
      else brakeSlideRecovery.current *= Math.exp(-delta * (sideAngle < .06 || Math.abs(nextForward) < 3 ? 16 : driveConfig.model === 'rally1' ? 1.5 : 2.3))
      const recoveryBlend = driveConfig.model !== 'fe' && !braking && !drifting
        ? brakeSlideRecovery.current * THREE.MathUtils.clamp((sideAngle - .035) / .13, 0, 1) : 0
      const slideTarget = Math.max(lockDynamics, recoveryBlend)
      brakeCorneringBlend.current += (slideTarget - brakeCorneringBlend.current) * (1 - Math.exp(-delta * (slideTarget > brakeCorneringBlend.current ? 24 : 12)))
      feBrakeGuidanceAmount.current = driveConfig.model === 'fe' && !drifting
        ? braking || Math.abs(steer) > .015 || sideAngle > .02 ? 1 : feBrakeGuidanceAmount.current * Math.exp(-delta * 9) : 0
      let rollingYaw = normalYaw
      const preGuidanceForward = nextForward
      if (feBrakeGuidanceAmount.current > .001 && Math.abs(nextForward) > .35) {
        const line = stepFeBrakeGuidance({
          speed: nextForward, lateralSpeed: currentLateral, yawRate: rigid.angvel().y,
          normalTargetYaw: limitedDrivingYaw, delta, profile: brakeProfile,
          front: tireBrakes.front, rear: tireBrakes.rear,
        })
        nextLateral = THREE.MathUtils.lerp(nextLateral, line.lateralSpeed, feBrakeGuidanceAmount.current)
        nextForward = THREE.MathUtils.lerp(nextForward, line.speed, feBrakeGuidanceAmount.current)
        rollingYaw = THREE.MathUtils.lerp(normalYaw, line.yawRate, feBrakeGuidanceAmount.current)
      }
      if (brakeCorneringBlend.current > .001 && !drifting && Math.abs(nextForward) > .35) {
        // Front and rear contact forces act at real axle lever arms. A symmetric
        // straight stop has no yaw source; a rear lock can destabilise a turn.
        const cornering = stepBrakeCornering({
          speed: preGuidanceForward, lateralSpeed: currentLateral, yawRate: rigid.angvel().y,
          normalTargetYaw: limitedDrivingYaw, delta, profile: brakeProfile,
          front: tireBrakes.front, rear: tireBrakes.rear,
        })
        nextLateral = THREE.MathUtils.lerp(nextLateral, cornering.lateralSpeed, brakeCorneringBlend.current)
        nextForward = THREE.MathUtils.lerp(nextForward, cornering.speed, brakeCorneringBlend.current)
        yawState.current = THREE.MathUtils.lerp(rollingYaw, cornering.yawRate, brakeCorneringBlend.current)
      } else {
        yawState.current = rollingYaw
      }
      yawState.current += axleYawAcceleration * delta
      rigid.setLinvel({
        x: forward.x * nextForward + right.x * nextLateral,
        y: velocity.y,
        z: forward.z * nextForward + right.z * nextLateral,
      }, true)
      rigid.setAngvel({ x: 0, y: yawState.current, z: 0 }, true)
    }
    const cameraAccelerating = active && fuel.current > .0001 && input.forward && !launchState.current.armed && gearState.current.mode !== 'R'
    const cameraBraking = active && input.back && gearState.current.mode !== 'R'
    motionState.current.accel = THREE.MathUtils.lerp(motionState.current.accel, cameraAccelerating ? 1 : 0, Math.min(1, delta * 3.8))
    motionState.current.brake = THREE.MathUtils.lerp(motionState.current.brake, cameraBraking ? 1 : 0, Math.min(1, delta * 5.2))
    const cameraLookInput = Number(input.lookRight) - Number(input.lookLeft)
    cameraLookState.current = THREE.MathUtils.lerp(cameraLookState.current, cameraLookInput, Math.min(1, delta * (cameraLookInput ? 8 : 5.5)))
    const targetCameraFeedback = tuning.cameraFeedback * Math.min(200, graphics.cameraFeedback) / 100
    cameraFeedbackState.current = THREE.MathUtils.lerp(cameraFeedbackState.current, targetCameraFeedback, 1 - Math.exp(-delta * 4.2))
    const groundHeight = track.groundAt || track.elevation
    const signedSpeed = velocity.x * forward.x + velocity.z * forward.z
    wheelMotion.current.distance += active?signedSpeed*delta:0
    wheelMotion.current.steer = steerState.current*.48
    if (driveConfig.model !== 'fe') {
      const rate = active && !justActivated && delta > 0 ? 1 / delta : 0
      const ax = (velocity.x - previousVelocity.current.x) * rate
      const az = (velocity.z - previousVelocity.current.z) * rate
      wheelMotion.current.forwardAccel = ax * forward.x + az * forward.z
      wheelMotion.current.rightAccel = ax * right.x + az * right.z
      previousVelocity.current.x = velocity.x
      previousVelocity.current.z = velocity.z
    }
    const speedKmh = Math.hypot(velocity.x, velocity.z) * 3.6
    windMotion.current.speed = active ? speedKmh : 0
    windMotion.current.accelerating = cameraAccelerating
    windMotion.current.boosting = cameraAccelerating && input.boost
    const effectDrifting = active && input.drift && Math.abs(signedSpeed) > 4
    const effectLateralSpeed = velocity.x * right.x + velocity.z * right.z
    const effectHandbrake = Math.pow(THREE.MathUtils.clamp((handbrakeState.current - (tuning.handbrakeEngageThreshold ?? 0)) / Math.max(.01, 1 - (tuning.handbrakeEngageThreshold ?? 0)), 0, 1), tuning.handbrakeSnapExponent ?? 1)
    const effects = effectState.current
    effects.dustTimer -= delta
    if (active && speedKmh > 6 && effects.dustTimer <= 0) {
      const turningDust = Boolean(input.left || input.right || effectDrifting)
      const frontAxle = driveConfig.model === 'fe' ? 1.38 : driveConfig.model === 'rally1' ? -rallyWheelLayout.frontZ : 1.32
      const rearAxle = driveConfig.model === 'fe' ? -1.36 : driveConfig.model === 'rally1' ? -rallyWheelLayout.rearZ : -1.34
      const frontTrack = driveConfig.model === 'fe' ? 1.12 : driveConfig.model === 'rally1' ? rallyWheelLayout.frontWheelX : .76
      const rearTrack = driveConfig.model === 'fe' ? 1.12 : driveConfig.model === 'rally1' ? rallyWheelLayout.rearWheelX : .78
      const wheels = [
        { axle: frontAxle, side: -frontTrack, rear: false, strength: turningDust ? .7 : .55, count: turningDust ? 2 : 1 },
        { axle: frontAxle, side: frontTrack, rear: false, strength: turningDust ? .7 : .55, count: turningDust ? 2 : 1 },
        { axle: rearAxle, side: -rearTrack, rear: true, strength: 1, count: effectDrifting ? 4 : 3 },
        { axle: rearAxle, side: rearTrack, rear: true, strength: 1, count: effectDrifting ? 4 : 3 },
      ]
      effects.dustTimer = .016
      wheels.forEach((wheel) => {
        const x = pos.x + forward.x * wheel.axle + right.x * wheel.side
        const z = pos.z + forward.z * wheel.axle + right.z * wheel.side
        const contact = wheelEffectSurface(track, surfaceId, x, z)
        const loose = contact === 'looseSnow', powder = loose || contact === 'packedSnow', ice = contact === 'ice'
        const surfaceDust = loose || contact === 'gravel' ? 1 : powder || contact === 'asphalt' ? .64 : .34
        const height = groundHeight ? groundHeight(x, z) : 0
        const smoke = tireSmokeAmount({
          surface: ice ? 'asphalt' : contact, speed: speedKmh, forwardSpeed: signedSpeed,
          lateralSpeed: effectLateralSpeed, handbrake: effectHandbrake, rear: wheel.rear,
          slip: (wheel.rear ? wheelBrakeResult.current?.rear.slip : wheelBrakeResult.current?.front.slip) || 0,
        })
        if (smoke <= 0) return
        for (let index = 0; index < wheel.count; index += 1) {
          if (Math.random() > smoke * (ice ? .25 : powder && !loose && !turningDust ? .54 : 1)) continue
          const particle = dustParticles[effects.dustIndex]
          if (!particle.life) liveDust.push(effects.dustIndex)
          effects.dustIndex = (effects.dustIndex + 1) % dustParticles.length
          const jitterSide = (Math.random() - .5) * (.22 + surfaceDust * .18)
          const jitterRear = Math.random() * (.18 + surfaceDust * .22)
          particle.life = (.58 + surfaceDust * .62 + Math.random() * .25) * (.88 + wheel.strength * .12)
          particle.maxLife = particle.life
          particle.size = (.11 + surfaceDust * .2 + Math.random() * .12) * wheel.strength * (effectDrifting ? 1.18 : 1) * (.45 + smoke * .55)
          if (powder || ice) {
            particle.size *= ice ? .42 : loose ? 1.12 : .90
            particle.life *= ice ? .28 : loose ? .90 : .72
            particle.maxLife = particle.life
          }
          particle.surface = powder || ice ? 'snow' : contact
          particle.position.set(
            pos.x + forward.x * (wheel.axle - jitterRear) + right.x * (wheel.side + jitterSide),
            height + .025 + Math.random() * .065,
            pos.z + forward.z * (wheel.axle - jitterRear) + right.z * (wheel.side + jitterSide),
          )
          const outward = Math.sign(wheel.side) * (.08 + surfaceDust * .16) + (Math.random() - .5) * .16
          particle.velocity.set(-forward.x * (.28 + Math.random() * .5) + right.x * outward, .09 + surfaceDust * .27, -forward.z * (.28 + Math.random() * .5) + right.z * outward)
          if (powder || ice) particle.velocity.y = (ice ? .18 : loose ? .60 : .36) + Math.random() * .3
        }
      })
    }
    let dustCount=0
    for(const index of liveDust){
      const particle=dustParticles[index]
      particle.life=Math.max(0,particle.life-delta)
      if(!particle.life)continue
      liveDust[dustCount++]=index
      particle.position.addScaledVector(particle.velocity,delta)
    }
    liveDust.length=dustCount
    const frontLockMark = (wheelBrakeResult.current?.front.slip || 0) > .65
    const rearLockMark = (wheelBrakeResult.current?.rear.slip || 0) > .65
    const slidingOnSnow = snowMaps && Math.abs(effectLateralSpeed) > Math.max(2.4, Math.abs(signedSpeed)*.23)
    if (active && (effectDrifting || frontLockMark || rearLockMark || slidingOnSnow) && speedKmh > 12) {
      const axleDistance = driveConfig.model === 'fe' ? 1.36 : 1.28
      ;[-1, 1, -1, 1].forEach((side, sideIndex) => {
        const isFront = sideIndex >= 2
        const rubberMark = isFront ? frontLockMark : effectDrifting || rearLockMark
        if (!rubberMark && !slidingOnSnow) { effects.lastSkid[sideIndex] = null; return }
        const axle = driveConfig.model === 'rally1' ? -(isFront ? rallyWheelLayout.frontZ : rallyWheelLayout.rearZ) : (isFront ? axleDistance : -axleDistance)
        const trackHalf = driveConfig.model === 'rally1' ? (isFront ? rallyWheelLayout.frontWheelX : rallyWheelLayout.rearWheelX) : driveConfig.model === 'fe' ? 1.12 : .72
        const currentPoint = new THREE.Vector3(pos.x + forward.x * axle + right.x * side * trackHalf, track.visual === 'shanghai_training' ? .055 : .025, pos.z + forward.z * axle + right.z * side * trackHalf)
        if(groundHeight)currentPoint.y=groundHeight(currentPoint.x,currentPoint.z)+.046
        const contact = wheelEffectSurface(track, surfaceId, currentPoint.x, currentPoint.z)
        const style = contact === 'ice' ? 'ice' : contact === 'packedSnow' || contact === 'looseSnow' ? 'snow' : 'rubber'
        if (style === 'rubber' && !rubberMark) { effects.lastSkid[sideIndex] = null; return }
        const previous = effects.lastSkid[sideIndex]
        if (previous && previous.style === style) {
          const previousPoint = previous.point
          const dx = currentPoint.x - previousPoint.x
          const dz = currentPoint.z - previousPoint.z
          const distance = Math.hypot(dx, dz)
          if (validSkidSpan(distance, speedKmh / 3.6, delta)) {
            const mark = skidMarks[effects.skidIndex]
            if (!mark.life) liveSkids.push(effects.skidIndex)
            effects.skidIndex = (effects.skidIndex + 1) % skidMarks.length
            mark.style = style
            mark.life = style === 'ice' ? 3 : 6
            mark.maxLife = mark.life
            mark.length = distance + .16
            mark.position.copy(previousPoint).lerp(currentPoint, .5)
            effectObject.rotation.set(-Math.atan2(currentPoint.y - previousPoint.y, distance), Math.atan2(dx, dz), 0, 'YXZ')
            if (style !== 'rubber') effectObject.rotateX(-Math.PI/2)
            mark.quaternion.copy(effectObject.quaternion)
          }
        }
        effects.lastSkid[sideIndex] = { point: currentPoint, style }
      })
    } else {
      effects.lastSkid.fill(null)
    }
    let skidCount=0
    for(const index of liveSkids){
      const mark=skidMarks[index]
      mark.life = Math.max(0, mark.life - delta)
      if(!mark.life)continue
      liveSkids[skidCount++]=index
    }
    liveSkids.length=skidCount
    effectsDirty.current = true
    const lap = lapState.current
    const noseX = pos.x + forward.x * 2.2
    const noseZ = pos.z + forward.z * 2.2
    const currentHeading = Math.atan2(forward.x, -forward.z)
    progressSampleIndex.current = getTrackProgressNear(pos.x, pos.z, track, progressSampleIndex.current)
    const rawTrackProgress = progressSampleIndex.current / track.surfaceSamples.length
    const trackProgress = (track.id === 'shanghai_training' || track.elevation) ? timingProgress(rawTrackProgress,lap.checkpoint,lap.running) : rawTrackProgress
    if (lap.running) {
      const lapElapsed = state.clock.elapsedTime - lap.start
      if (lapElapsed - lap.lastSample >= 1 / 60) {
        lap.currentPath.push({ t: lapElapsed, p: trackProgress, x: pos.x, y: pos.y, z: pos.z, heading: currentHeading })
        lap.lastSample = lapElapsed
      }
      const sectorThresholds = [1 / 3, 2 / 3]
      if (lap.sectorIndex < 2 && trackProgress >= sectorThresholds[lap.sectorIndex]) {
        const split = lapElapsed - lap.sectorStart
        lap.sectorTimes.push(split)
        lap.bestSectors[lap.sectorIndex] = lap.bestSectors[lap.sectorIndex] === null ? split : Math.min(lap.bestSectors[lap.sectorIndex], split)
        lap.sectorIndex += 1
        lap.sectorStart = lapElapsed
      }
      const reference = ghostRecord.current
      // Do not compare the few stationary samples at the start line. Those
      // points all have p=0, so comparing the current elapsed time against
      // their t=0 incorrectly reports "slower than best" as soon as timing
      // starts. Wait until both cars have genuinely left the start zone.
      if (reference?.points?.length > 1 && trackProgress > .012 && trackProgress < .985 && lapElapsed > .75) {
        while (lap.bestRefIndex < reference.points.length - 2 && (reference.points[lap.bestRefIndex + 1].p ?? 0) < trackProgress) lap.bestRefIndex += 1
        const from = reference.points[lap.bestRefIndex]
        const to = reference.points[Math.min(lap.bestRefIndex + 1, reference.points.length - 1)]
        const span = (to.p ?? 0) - (from.p ?? 0)
        if (span > .00002 && to.t > from.t) {
          const mix = THREE.MathUtils.clamp((trackProgress - (from.p ?? 0)) / span, 0, 1)
          lap.delta = lapElapsed - THREE.MathUtils.lerp(from.t, to.t, mix)
        } else lap.delta = null
      } else lap.delta = null
    }
    const nextCheckpoint = track.checkpoints[lap.checkpoint]
    if (lap.running && nextCheckpoint && Math.hypot(pos.x - nextCheckpoint.x, pos.z - nextCheckpoint.z) < 19) lap.checkpoint += 1
    const finishOffsetX = noseX - track.finishPoint.x
    const finishOffsetZ = noseZ - track.finishPoint.z
    const finishProgress = finishOffsetX * track.finishTangent.x + finishOffsetZ * track.finishTangent.z
    const finishLateral = Math.abs(finishOffsetX * track.finishNormal.x + finishOffsetZ * track.finishNormal.z)
    const crossedFinish = active && lap.prevFinishProgress < 0 && finishProgress >= 0 && finishLateral < track.width / 2 + 2 && forward.dot(track.finishTangent) > .25
    if (crossedFinish) {
      if (!lap.running) {
        lap.running = true
        lap.start = state.clock.elapsedTime
        lap.checkpoint = 0
        lap.currentPath = [{ t: 0, p: 0, x: pos.x, y: pos.y, z: pos.z, heading: currentHeading }]
        lap.lastSample = 0
        lap.sectorIndex = 0
        lap.sectorStart = 0
        lap.sectorTimes = []
        lap.delta = null
        lap.bestRefIndex = 0
        if (ghostRecord.current?.points?.length > 1) {
          ghostPlayback.current = { active: true, start: state.clock.elapsedTime, index: 0 }
        }
      } else if (state.clock.elapsedTime - lap.start > 10) {
        const completed = state.clock.elapsedTime - lap.start
        const completedPath = [...lap.currentPath, { t: completed, p: 1, x: pos.x, y: pos.y, z: pos.z, heading: currentHeading }]
        lap.circuitLaps += 1
        if (lap.checkpoint === track.checkpoints.length) {
          const finalSector = completed - lap.sectorStart
          const completedSectors = [...lap.sectorTimes, finalSector].slice(0, 3)
          while (completedSectors.length < 3) completedSectors.push(null)
          if (Number.isFinite(finalSector)) lap.bestSectors[2] = lap.bestSectors[2] === null ? finalSector : Math.min(lap.bestSectors[2], finalSector)
          lap.last = completed
          lap.lastSectors = completedSectors
          lap.personalBest = lap.best === null || completed < lap.best
          if (lap.best === null || completed < lap.best) {
            lap.best = completed
            const nextGhost = { lapTime: completed, trackLength: track.lengthKm, sectors: [...lap.bestSectors], vehicleId: driveConfig.id, model: driveConfig.model, accent: driveConfig.color, points: completedPath }
            ghostRecord.current = nextGhost
            try { localStorage.setItem(`ae86-rally-ghost-v3:${track.recordId || track.id}:${driveConfig.id}`, JSON.stringify(nextGhost)) } catch { /* Keep the session record when storage is unavailable. */ }
          }
          lap.laps += 1
          lap.finishSerial += 1
        }
        lap.start = state.clock.elapsedTime
        lap.checkpoint = 0
        lap.currentPath = [{ t: 0, p: 0, x: pos.x, y: pos.y, z: pos.z, heading: currentHeading }]
        lap.lastSample = 0
        lap.sectorIndex = 0
        lap.sectorStart = 0
        lap.sectorTimes = []
        lap.delta = null
        lap.bestRefIndex = 0
        if (ghostRecord.current?.points?.length > 1) {
          ghostPlayback.current = { active: true, start: state.clock.elapsedTime, index: 0 }
        }
      }
    }
    lap.prevFinishProgress = finishProgress

    const reportGear = gearState.current.mode
    const reportTopSpeed = reportGear === 'R'
        ? tuning.reverseSpeed * surfaceSpeed
        : Math.min(tuning.vehicleSpeedCapKmh * ratioTopSpeedScale / 3.6, BASE_GEAR_TUNING[reportGear].topSpeed * tuning.topSpeedScale * ratioGearTopScale) * surfaceSpeed
    const revs=launchCharging ? THREE.MathUtils.lerp(.62,1,launch.charge) : THREE.MathUtils.clamp(Math.abs(signedSpeed)/reportTopSpeed,0,1)
    const dial=instrumentMotion.current
    dial.previousSpeed=dial.speed
    dial.previousRevs=dial.revs
    dial.speed=speedKmh
    dial.revs=revs
    if (state.clock.elapsedTime - lastReport.current > .09) {
      lastReport.current = state.clock.elapsedTime
      const oversteering = !input.drift && speedKmh >= tuning.oversteerThresholdKmh && Math.abs(velocity.x * right.x + velocity.z * right.z) > Math.max(1.2, Math.abs(signedSpeed) * .12)
      onTelemetry({
        x: pos.x,
        z: pos.z,
        heading: Math.atan2(forward.x, -forward.z) * 180 / Math.PI,
        speed: Math.round(speedKmh),
        gear: reportGear,
        gearMode: reportGear === 'R' ? 'R' : gearState.current.locked ? 'L' : state.clock.elapsedTime < gearState.current.manualUntil ? 'M' : 'A',
        gearLocked: gearState.current.locked,
        shifting: state.clock.elapsedTime < gearState.current.shiftUntil,
        rpm: revs,
        boosting: Boolean(fuel.current > .0001 && input.boost && input.forward && gearState.current.mode !== 'R'),
        accelerating: Boolean(fuel.current > .0001 && input.forward && !launchCharging && gearState.current.mode !== 'R'),
        braking: Boolean(input.back && gearState.current.mode !== 'R'),
        inputForward: Boolean(input.forward),
        forwardBlock: !input.forward ? 'no-input' : fuel.current <= .0001 ? 'fuel'
          : reportGear === 'R' ? 'reverse' : input.back ? 'brake'
          : launchCharging ? 'launch' : state.clock.elapsedTime < gearState.current.shiftUntil ? 'shift' : 'none',
        frontBrakeSlip: wheelBrakeResult.current?.front.slip || 0,
        rearBrakeSlip: wheelBrakeResult.current?.rear.slip || 0,
        frontWheelLocked: Boolean(wheelBrakeResult.current?.front.locked),
        rearWheelLocked: Boolean(wheelBrakeResult.current?.rear.locked),
        absRegulating: Boolean(input.back && gearState.current.mode !== 'R' && carSetup.absIntervention > 0 && (wheelBrakeResult.current?.absActive || (wheelBrakeResult.current?.front.pressure ?? 1) < .98 || (wheelBrakeResult.current?.rear.pressure ?? 1) < .98)),
        frontBrakePressure: wheelBrakeResult.current?.front.pressure ?? 1,
        rearBrakePressure: wheelBrakeResult.current?.rear.pressure ?? 1,
        brakeDeceleration: wheelBrakeResult.current?.deceleration || 0,
        drifting: Boolean(input.drift && Math.abs(signedSpeed) > 4),
        headlights: headlightsOn,
        horn: Boolean(input.horn),
        launchCharging,
        launchCharge: launchCharging ? launch.charge : 0,
        launching: launchActive,
        oversteering,
        surface: roadId,
        roadSection: insidePitLane ? '检修区' : track.roadSections[progressSampleIndex.current],
        roadSector: Math.min(3,1+Math.floor(rawTrackProgress*3)),
        reversing: signedSpeed < -.5,
        reverseThrottle: reportGear==='R' && input.back && fuel.current>.0001,
        handbrake: Boolean(input.drift),
        tyreSideSlip: THREE.MathUtils.smoothstep(Math.atan2(Math.abs(effectLateralSpeed),Math.max(2,Math.abs(signedSpeed))),.055,.34),
        tireWear: tireWear.current,
        tireCompound: carSetup.tireCompound,
        fuel: fuel.current,
        fuelEmpty: fuel.current <= .0001,
        pitLane: insidePitLane,
        pitService: pitServiceActive,
        timing: lap.running,
        currentLap: lap.running ? state.clock.elapsedTime - lap.start : 0,
        lapCount: lap.laps,
        circuitLaps: lap.circuitLaps,
        checkpoint: lap.checkpoint,
        bestLap: lap.best,
        lastLap: lap.last,
        trackProgress,
        raceProgress: lap.running ? lap.laps + trackProgress : (trackProgress > .8 ? trackProgress - 1 : trackProgress),
        currentSector: Math.min(3, lap.sectorIndex + 1),
        sectorTimes: [...lap.sectorTimes],
        bestSectors: [...lap.bestSectors],
        lastSectors: [...lap.lastSectors],
        lapDelta: lap.delta,
        finishSerial: lap.finishSerial,
        personalBest: lap.personalBest,
      })
    }

    const [worldCenterX, worldCenterZ] = track.worldCenter || [0, 0]
    if (pos.y < -5 || Math.abs(pos.x - worldCenterX) > track.worldHalfSize + 3 || Math.abs(pos.z - worldCenterZ) > track.worldHalfSize + 3) {
      rigid.setTranslation({ x: track.startPosition[0], y: track.startPosition[1], z: track.startPosition[2] }, true)
      const startRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), track.startYaw)
      rigid.setRotation({ x: startRotation.x, y: startRotation.y, z: startRotation.z, w: startRotation.w }, true)
      rigid.setLinvel({ x: 0, y: 0, z: 0 }, true)
      wheelBrakeState.current = createWheelBrakeState(0, driveConfig.model)
      wheelBrakeResult.current = null
      brakeCorneringBlend.current = 0
      feBrakeGuidanceAmount.current = 0
      feSteerHold.current = createFeSteerHold()
      feLineSteering.current = createFeLineSteering()
      brakeSlideRecovery.current = 0
      brakeSteeringAngle.current = 0
      brakeLateralLoad.current.valid = false
    }
  })

  // Match Rapier's interpolated body on refreshes between physics ticks.
  // The stored ghost samples are read at the beginning of each tick.
  useFrame((_, delta) => {
    if (active) physicsRemainder.current += Math.min(.5, Math.max(0, delta))
    const alpha = THREE.MathUtils.clamp(physicsRemainder.current / DRIVE_STEP, 0, 1)
    const dial=instrumentMotion.current
    if(active && dial.paint) dial.paint(THREE.MathUtils.lerp(dial.previousSpeed,dial.speed,alpha),THREE.MathUtils.lerp(dial.previousRevs,dial.revs,alpha))

    for (const key in wheelMotion.current) {
      visibleWheels.current[key] = THREE.MathUtils.lerp(previousWheels.current[key], wheelMotion.current[key], alpha)
    }
    const ghost = ghostPlayback.current
    const recordedGhost = ghostRecord.current
    if (graphics.ghostEnabled && ghost.active && recordedGhost?.points?.length > 1 && ghostGroup.current) {
      const elapsed = drivingClock.current + physicsRemainder.current - ghost.start
      if (elapsed >= recordedGhost.lapTime) {
        ghost.active = false
        ghostGroup.current.visible = false
      } else {
        while (ghost.index < recordedGhost.points.length - 2 && recordedGhost.points[ghost.index + 1].t <= elapsed) ghost.index += 1
        const from = recordedGhost.points[ghost.index]
        const to = recordedGhost.points[Math.min(ghost.index + 1, recordedGhost.points.length - 1)]
        const mix = THREE.MathUtils.clamp((elapsed - from.t) / Math.max(.001, to.t - from.t), 0, 1)
        const headingDelta = Math.atan2(Math.sin(to.heading - from.heading), Math.cos(to.heading - from.heading))
        ghostGroup.current.visible = true
        ghostGroup.current.position.set(
          THREE.MathUtils.lerp(from.x, to.x, mix),
          THREE.MathUtils.lerp(from.y, to.y, mix) + .04,
          THREE.MathUtils.lerp(from.z, to.z, mix),
        )
        ghostGroup.current.rotation.y = from.heading + headingDelta * mix
      }
    } else if (ghostGroup.current) ghostGroup.current.visible = false
  }, -1)

  // Several physics ticks can occur before one picture. Build instance
  // matrices once, using the final camera orientation for snow billboards.
  useFrame(() => {
    if (!effectsDirty.current) return
    effectsDirty.current = false
    const meshes = [...Object.values(dustMeshRefs), ...Object.values(markMeshes)]
    for (const ref of meshes) if (ref.current) ref.current.count = 0
    for (const index of liveDust) {
      const particle = dustParticles[index]
      const mesh = dustMeshRefs[particle.surface].current
      if (!mesh) continue
      const lifeRatio = particle.life / particle.maxLife
      const size = particle.size * (.78 + (1 - lifeRatio) * 1.05) * Math.min(1, lifeRatio * 6)
      effectObject.position.copy(particle.position)
      if (particle.surface === 'snow') {
        effectObject.quaternion.copy(camera.quaternion)
        effectObject.rotateZ(index * 2.4)
        effectObject.scale.set(size * 3, size * 2.2, 1)
      } else {
        effectObject.rotation.set(index * .37, index * .61, index * .23)
        effectObject.scale.set(size * 1.25, size * .72, size)
      }
      effectObject.updateMatrix()
      mesh.setMatrixAt(mesh.count++, effectObject.matrix)
    }
    for (const index of liveSkids) {
      const mark = skidMarks[index]
      const mesh = markMeshes[mark.style].current
      if (!mesh) continue
      const fade = Math.min(1, mark.life * 1.5)
      effectObject.position.copy(mark.position)
      effectObject.quaternion.copy(mark.quaternion)
      if (mark.style === 'rubber') effectObject.scale.set(fade, fade, mark.length / .92)
      else effectObject.scale.set(fade, mark.length / .92, 1)
      effectObject.updateMatrix()
      mesh.setMatrixAt(mesh.count++, effectObject.matrix)
    }
    for (const ref of meshes) if (ref.current?.count) {
      const attribute = ref.current.instanceMatrix
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, ref.current.count * 16)
      attribute.needsUpdate = true
    }
  }, .55)

  return (
    <>
      <SpeedWind motion={windMotion}/>
      <group ref={ghostGroup} name="LapGhost" visible={false}>
        <GhostVehicleModel model={driveConfig.model} />
      </group>
      <RigidBody ref={body} position={track.startPosition} rotation={[0, track.startYaw, 0]} colliders={false} mass={driveConfig.model === 'fe' ? 1.32 : driveConfig.model === 'rally1' ? 1.58 : 1.4} linearDamping={.003} angularDamping={driveConfig.tuning.chassisAngularDamping ?? 4.5} enabledRotations={[false, true, false]} canSleep={false} ccd>
        <RoundCuboidCollider args={driveConfig.model === 'fe' ? [1.08, .28, 1.95, .12] : driveConfig.model === 'rally1' ? [1, .4, 1.8, .16] : [.8, .36, 1.78, .16]} position={[0, driveConfig.model === 'fe' ? .3 : .4, 0]} friction={0} restitution={.02} />
        <group ref={visualBody} name="PlayerShadowPose"><VehicleOpacity key={driveConfig.model} percent={graphics.vehicleOpacity}>{driveConfig.model === 'fe' ? <FERaceModel motion={visibleWheels} headlightsOn={headlightsOn} brakeLightsOn={brakeLightsOn} /> : driveConfig.model === 'rally1' ? <RallyHatch rally motion={visibleWheels} headlightsOn={headlightsOn} brakeLightsOn={brakeLightsOn || (anomalyType === 'brakelights' && anomalyLensesOn)} /> : <group position={[0,-.12,0]}><ImportedAE86 motion={visibleWheels} headlightsOn={headlightsOn} brakeLightsOn={brakeLightsOn || (anomalyType === 'brakelights' && anomalyLensesOn)}/></group>}</VehicleOpacity></group>
        {anomalyType === 'brakelights' && <group ref={anomalyBrakeGroup} visible={false}>
          {[-.58, .58].map((x) => <React.Fragment key={`brake-source-${x}`}>
            <pointLight position={[x, .62, 2.38]} color="#ff1734" intensity={7.5} distance={4.6} decay={1.8} />
            {driveConfig.model === 'fe' && <mesh position={[x, .68, 2.19]}>
              <boxGeometry args={[.38, .13, .055]} />
              <meshBasicMaterial color="#ff1734" toneMapped={false} />
            </mesh>}
          </React.Fragment>)}
        </group>}
        <VehicleHeadlights enabled={headlightsOn} profile={driveConfig.headlights} weather={weather} timeMode={timeMode} importedAE86={driveConfig.model==='ae86'}/>
      </RigidBody>
      <instancedMesh ref={grassDustMesh} args={[null, null, 420]} frustumCulled={false} renderOrder={3}>
        <sphereGeometry args={[1, 7, 5]} />
        <meshBasicMaterial color="#c5b071" transparent opacity={.025} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={asphaltDustMesh} args={[null, null, 420]} frustumCulled={false} renderOrder={3}>
        <sphereGeometry args={[1, 7, 5]} />
        <meshBasicMaterial color="#aeb5b9" transparent opacity={.035} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={gravelDustMesh} args={[null, null, 420]} frustumCulled={false} renderOrder={3}>
        <sphereGeometry args={[1, 7, 5]} />
        <meshBasicMaterial color="#d9ad59" transparent opacity={.12} depthWrite={false} />
      </instancedMesh>
      {snowMaps && <>
        <instancedMesh name="Snow spray" ref={snowDustMesh} args={[null,null,420]} frustumCulled={false} renderOrder={3}>
          <planeGeometry args={[1,1]}/><meshBasicMaterial map={snowMaps.powder} color="#f5faff" transparent opacity={.56} depthWrite={false}/>
        </instancedMesh>
        <instancedMesh name="Compressed snow tracks" ref={snowSkid} args={[null,null,720]} frustumCulled={false} renderOrder={1}>
          <planeGeometry args={[.24,.92]}/><meshBasicMaterial map={snowMaps.rut} color="#91adc1" transparent opacity={.55} depthWrite={false}/>
        </instancedMesh>
        <instancedMesh name="Ice scuffs" ref={iceSkid} args={[null,null,720]} frustumCulled={false} renderOrder={1}>
          <planeGeometry args={[.13,.92]}/><meshBasicMaterial map={snowMaps.scratch} color="#e7f7ff" transparent opacity={.65} depthWrite={false}/>
        </instancedMesh>
      </>}
      <instancedMesh ref={skidMesh} args={[null, null, 720]} frustumCulled={false} renderOrder={1}>
        <boxGeometry args={[.21, .012, .92]} />
        <meshBasicMaterial color="#070807" transparent opacity={.82} depthWrite={false} />
      </instancedMesh>
    </>
  )
}

function SceneExposure({ value }) {
  const { gl } = useThree()
  useEffect(() => { gl.toneMappingExposure = value }, [gl, value])
  return null
}

function LightningField({ weather }) {
  const flash = useRef(0)
  const wait = useRef(3 + Math.random() * 4)
  const patch = useRef()
  const light = useRef()
  const group = useRef()
  const { camera } = useThree()
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 160
    const context = canvas.getContext('2d')
    const gradient = context.createRadialGradient(128, 82, 2, 128, 82, 116)
    gradient.addColorStop(0, 'rgba(220,235,255,.95)')
    gradient.addColorStop(.34, 'rgba(185,210,240,.42)')
    gradient.addColorStop(1, 'rgba(150,180,215,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, canvas.width, canvas.height)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    return map
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  useEffect(() => {
    flash.current = 0
    wait.current = weather.id === 'medium' ? 12 + Math.random() * 15 : 3 + Math.random() * 4
  }, [weather.id])
  useFrame((_, delta) => {
    if (!patch.current || !light.current || !group.current) return
    const forward = new THREE.Vector3()
    camera.getWorldDirection(forward)
    forward.y = 0
    forward.normalize().multiplyScalar(145)
    group.current.position.set(camera.position.x + forward.x, camera.position.y + 66, camera.position.z + forward.z)
    if (weather.id !== 'heavy' && weather.id !== 'medium') {
      patch.current.opacity = 0
      light.current.intensity = 0
      return
    }
    wait.current -= delta
    if (wait.current <= 0 && flash.current <= 0) {
      flash.current = weather.id === 'heavy' ? .2 + Math.random() * .12 : .1 + Math.random() * .08
      wait.current = weather.id === 'heavy' ? 4.5 + Math.random() * 8 : 18 + Math.random() * 18
    }
    flash.current = Math.max(0, flash.current - delta)
    const strength = Math.min(1, flash.current * (weather.id === 'heavy' ? 7 : 9)) * (.72 + Math.random() * .28)
    patch.current.opacity = strength * (weather.id === 'heavy' ? .42 : .18)
    light.current.intensity = strength * (weather.id === 'heavy' ? 155 : 62)
  })
  return (
    <group ref={group}>
      <sprite scale={[138, 84, 1]} renderOrder={5}><spriteMaterial ref={patch} map={texture} color="#dbeaff" transparent opacity={0} depthWrite={false} toneMapped={false} /></sprite>
      <pointLight ref={light} color="#c9ddff" intensity={0} distance={360} decay={1.15} />
    </group>
  )
}

function SunsetDisc({ timeMode }) {
  const group = useRef()
  const { camera } = useThree()
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 192
    canvas.height = 192
    const context = canvas.getContext('2d')
    const gradient = context.createRadialGradient(96, 96, 2, 96, 96, 88)
    gradient.addColorStop(0, 'rgba(255,246,194,1)')
    gradient.addColorStop(.42, 'rgba(255,220,125,1)')
    gradient.addColorStop(.53, 'rgba(255,171,77,.96)')
    gradient.addColorStop(.61, 'rgba(255,132,55,.18)')
    gradient.addColorStop(1, 'rgba(255,110,45,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, canvas.width, canvas.height)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    return map
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  useFrame(() => {
    if (!group.current) return
    const direction = new THREE.Vector3(...timeMode.sun).normalize().multiplyScalar(360)
    group.current.position.copy(camera.position).add(direction)
  })
  if (timeMode.id !== 'sunset') return null
  return (
    <group ref={group}>
      <sprite scale={[17, 17, 1]} renderOrder={4}><spriteMaterial map={texture} transparent depthWrite={false} toneMapped={false} /></sprite>
    </group>
  )
}

function RivalCar({ profile, active, resetSignal, track, onUpdate }) {
  const body = useRef()
  const distance = useRef(-profile.startGap)
  const speed = useRef(0)
  const lap = useRef(0)
  const lastUpdate = useRef(0)
  const quaternion = useMemo(() => new THREE.Quaternion(), [])
  const position = useMemo(() => new THREE.Vector3(), [])

  useEffect(() => {
    distance.current = -profile.startGap
    speed.current = 0
    lap.current = 0
  }, [profile.startGap, resetSignal, track])

  useFrame((state, delta) => {
    if (!body.current) return
    const length = track.lengthKm * 1000
    const wrappedDistance = ((distance.current % length) + length) % length
    const progress = wrappedDistance / length
    const tangent = track.curve.getTangentAt(progress).normalize()
    const nearTangent = track.curve.getTangentAt((progress + .009) % 1).normalize()
    const farTangent = track.curve.getTangentAt((progress + .024) % 1).normalize()
    const nearCurve = Math.acos(THREE.MathUtils.clamp(tangent.dot(nearTangent), -1, 1))
    const farCurve = Math.acos(THREE.MathUtils.clamp(tangent.dot(farTangent), -1, 1))
    const cornerLoad = THREE.MathUtils.clamp(Math.max(nearCurve * 1.9, farCurve * 1.25) / .72, 0, 1)
    const targetKmh = THREE.MathUtils.lerp(profile.maxSpeed, profile.cornerSpeed, cornerLoad ** .72)
    const targetSpeed = targetKmh / 3.6
    const response = speed.current > targetSpeed ? profile.braking : profile.acceleration
    if (active) speed.current += THREE.MathUtils.clamp(targetSpeed - speed.current, -response * delta, response * delta)
    else speed.current = Math.max(0, speed.current - profile.braking * delta)
    const previousDistance = distance.current
    distance.current += speed.current * delta
    if (previousDistance < 0 && distance.current >= 0) lap.current = 0
    if (Math.floor(Math.max(0, distance.current) / length) > lap.current) lap.current += 1

    const nextWrapped = ((distance.current % length) + length) % length
    const nextProgress = nextWrapped / length
    const point = track.curve.getPointAt(nextProgress)
    const nextTangent = track.curve.getTangentAt(nextProgress).normalize()
    const normal = new THREE.Vector3(-nextTangent.z, 0, nextTangent.x)
    const laneWander = Math.sin(distance.current * .012 + profile.startGap) * .34
    position.copy(point).addScaledVector(normal, profile.lane + laneWander).setY(.76)
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-nextTangent.x, -nextTangent.z))
    // Rivals are visual race actors rather than Rapier kinematic bodies. A
    // forced kinematic transform can inject an enormous collision impulse at
    // low browser frame rates, launching the player's car past 100 km/h.
    body.current.position.copy(position)
    body.current.quaternion.copy(quaternion)

    if (state.clock.elapsedTime - lastUpdate.current > .12) {
      lastUpdate.current = state.clock.elapsedTime
      onUpdate(profile.id, {
        id: profile.id, name: profile.name, role: profile.role, color: profile.color,
        x: position.x, z: position.z, heading: Math.atan2(nextTangent.x, -nextTangent.z) * 180 / Math.PI,
        speed: Math.round(speed.current * 3.6), progress: distance.current / length,
      })
    }
  })

  return <group ref={body} position={track.startPosition}>
    <GhostVehicleModel model="rally1" accent={profile.color} opacity={1} />
  </group>
}

function RivalField({ active, resetSignal, track, onRivals }) {
  const reports = useRef({})
  const lastReport = useRef(0)
  const updateRival = useCallback((id, report) => { reports.current[id] = report }, [])
  useFrame((state) => {
    if (state.clock.elapsedTime - lastReport.current < .14) return
    lastReport.current = state.clock.elapsedTime
    onRivals(RIVAL_PROFILES.map((profile) => reports.current[profile.id]).filter(Boolean))
  })
  return <>{RIVAL_PROFILES.map((profile) => <RivalCar key={profile.id} profile={profile} active={active} resetSignal={resetSignal} track={track} onUpdate={updateRival} />)}</>
}

const World = React.memo(function World({ active, controls, resetSignal, instrumentMotion, onTelemetry, onRivals, onReady, courseWarmKey, carSetup, driveConfig, track, cameraMode, graphics, weather, timeMode, tireWearInit, fuelInit, lapNumber, anomalyType, inspectionRed, lowPower = false }) {
  const {gl,scene,camera}=useThree()
  const warmedCourse=useRef(null)
  useEffect(()=>{
    let mounted=true
    // ANGLE/D3D11 can defer native shader work until the first actual draw.
    // Exercise the alternate lights AND their beam texture on the game framebuffer.
    const lamps = [scene.getObjectByName('Left headlamp'), scene.getObjectByName('Right headlamp'),
      scene.getObjectByName('Headlamp beam')]
    const drawAlternate = work => {
      const visibility = lamps.map(light => light.visible)
      try {
        lamps.forEach((light, i) => { light.visible = !visibility[i] })
        return work()
      } finally {
        lamps.forEach((light, i) => { light.visible = visibility[i] })
      }
    }
    const fullCourse = warmedCourse.current !== courseWarmKey
    const target = fullCourse ? scene : scene.getObjectByName('PlayerShadowPose')
    const nextFrame = async () => {
      do { await new Promise(resolve=>requestAnimationFrame(resolve)) }
      while(mounted && showroomWait()>0)
    }
    nextFrame().then(() => mounted && drawAlternate(() => gl.compileAsync(target, camera, scene))).then(async () => {
      await nextFrame()
      if (!mounted) return
      if (fullCourse) drawAlternate(() => warmTrackGeometry(gl, scene, camera, true))
      return gl.compileAsync(target, camera, scene)
    }).then(async () => {
      await nextFrame()
      if (!mounted) return
      if (fullCourse) warmTrackGeometry(gl, scene, camera)
      warmedCourse.current = courseWarmKey
      onReady(courseWarmKey + '/' + driveConfig.model)
    })
    return ()=>{mounted=false}
  },[gl,scene,camera,courseWarmKey,driveConfig.model,onReady])
  const [worldCenterX, worldCenterZ] = track.worldCenter || [0, 0]
  const frozen = track.id === alpine.id
  const atmosphere = STAGE_ATMOSPHERE[track.id] || STAGE_ATMOSPHERE.countryside
  const lighting = WEATHER_LIGHTING[weather.id]
  const morning = timeMode.id === 'morning'
  const day = morning || timeMode.id === 'day', night = timeMode.id === 'night'
  const paintedDay = day && !lighting
  const skyColor = timeMode.sky
  let fogColor = morning ? timeMode.fog : paintedDay ? (frozen ? '#d8e3e9' : '#e3e6d8') : timeMode.sky
  let zenith = skyColor
  let fogNear = paintedDay ? (frozen ? 94 : 92) : Math.min(165,graphics.renderDistance*.3)
  let fogFar = paintedDay ? Math.min(graphics.renderDistance*.94,frozen?530:420) : graphics.renderDistance*.92
  if (lighting) {
    const horizon = new THREE.Color(atmosphere.horizon).lerp(new THREE.Color('#475965'),lighting.shade)
    const top = new THREE.Color(atmosphere.zenith).lerp(new THREE.Color('#283848'),lighting.shade)
    if (!day) {
      horizon.lerp(new THREE.Color(timeMode.fog),night ? .98 : .45)
      top.lerp(new THREE.Color(timeMode.sky),night ? .995 : .32)
    }
    fogColor = '#' + horizon.getHexString()
    zenith = '#' + top.getHexString()
    const sight = atmosphere.sight ?? STAGE_ATMOSPHERE.fir_pass.sight
    fogFar = Math.min(graphics.renderDistance*.94,sight*lighting.range)
    fogNear = fogFar * lighting.onset
  }
  const wetRoad = weather.rain * atmosphere.wetRoad
  return (
    <>
      {weather.kind === 'rain' && <TrackRain atmosphere={atmosphere} mode={weather.id} night={night} />}
      <SceneExposure value={timeMode.exposure * (lighting?.exposure ?? 1)} />
      <color attach="background" args={[lighting ? fogColor : skyColor]} />
      <fog attach="fog" args={[fogColor, fogNear, fogFar]} />
      {lighting && <PaintedSky horizon={fogColor} zenith={zenith} softHorizon={track.id===countryside.id || track.id==='monza_stylized'}/>}
      {paintedDay && <PaintedSky frozen={frozen} horizon={morning ? timeMode.fog : undefined} zenith={morning ? timeMode.sky : undefined} fieldClouds={track.id===countryside.id}/>}
      {!paintedDay && timeMode.id !== 'night' && weather.kind === 'clear' && <Sky distance={450000} sunPosition={timeMode.sun} turbidity={(timeMode.id === 'day' ? 4.5 : 8) + weather.rain * 7} rayleigh={(timeMode.id === 'day' ? 1.7 : 2.8) + weather.rain * 2.4} mieCoefficient={(timeMode.id === 'sunset' ? .0032 : timeMode.id === 'day' ? .005 : .009) + weather.rain * .012} mieDirectionalG={timeMode.id === 'sunset' ? .72 : timeMode.id === 'day' ? .83 : .88} />}
      {!lighting && <SunsetDisc timeMode={timeMode} />}
      {(!lighting || anomalyType === 'redmoon') && <NightMoon timeMode={timeMode} red={anomalyType === 'redmoon'} />}
      <hemisphereLight args={[timeMode.id === 'sunset' ? '#e1a47f' : timeMode.id === 'day' ? (frozen?'#dcebf8':'#fff4dc') : '#c5d5d5', timeMode.id === 'night' ? '#020407' : timeMode.id === 'day' ? (frozen?'#a0b6c3':'#b5a083') : '#24372f', (paintedDay?(frozen?1.41:1.54):timeMode.hemi) * (1 - weather.rain * .28)]} />
      <ambientLight intensity={timeMode.ambient * (1 - weather.rain * .22)} color={timeMode.id === 'sunset' ? '#d4a08c' : timeMode.id === 'night' ? '#58708a' : '#c4d2d8'} />
      <directionalLight position={morning ? [117, 51, -75] : timeMode.id==='day' ? [-48,150,37.5] : [-90, 130, 80]} intensity={(paintedDay?(frozen?1.95:2.30):timeMode.sunLight) * (lighting?.sunlight ?? 1)} color={morning && !lighting ? '#ffe1b5' : timeMode.id === 'sunset' ? '#ff9a55' : timeMode.id === 'night' ? '#647d9b' : lighting?'#dae4eb':timeMode.id==='day'?'#fff8ed':frozen?'#fff1d7':'#ffedc3'} castShadow={!lowPower} shadow-mapSize={lowPower ? [256, 256] : [1024, 1024]} shadow-camera-left={-155} shadow-camera-right={155} shadow-camera-top={155} shadow-camera-bottom={-155} shadow-camera-near={1} shadow-camera-far={330} shadow-bias={-.0008} shadow-normalBias={.035} />
      {(weather.id === 'heavy' || weather.id === 'medium') && <LightningField weather={weather} />}
      <Physics gravity={[0, -22, 0]} timeStep={DRIVE_STEP} updatePriority={-2} interpolate paused={!active}>
        <RigidBody type="fixed" colliders={false}>
          {!track.elevation && <>
          <CuboidCollider args={[track.worldHalfSize, .12, track.worldHalfSize]} position={[worldCenterX, -.12, worldCenterZ]} friction={.08} />
          <mesh position={[worldCenterX, track.visual === 'monza_stylized' ? -1 : 0, worldCenterZ]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[track.visual === 'shanghai_training' ? 2400 : track.worldHalfSize * 2, track.visual === 'shanghai_training' ? 2400 : track.worldHalfSize * 2]} />
            <meshStandardMaterial color={track.groundColor || '#3e6047'} roughness={.92} />
          </mesh>
          </>}
          {track.visual!=='monza_stylized'&&<>
          <CuboidCollider args={[track.worldHalfSize + 2, 4, 1]} position={[worldCenterX, 4, worldCenterZ - track.worldHalfSize - 1]} />
          <CuboidCollider args={[track.worldHalfSize + 2, 4, 1]} position={[worldCenterX, 4, worldCenterZ + track.worldHalfSize + 1]} />
          <CuboidCollider args={[1, 4, track.worldHalfSize + 2]} position={[worldCenterX - track.worldHalfSize - 1, 4, worldCenterZ]} />
          <CuboidCollider args={[1, 4, track.worldHalfSize + 2]} position={[worldCenterX + track.worldHalfSize + 1, 4, worldCenterZ]} />
          </>}
        </RigidBody>
        {track.visual === 'monza_stylized' ? (
          <>
            <MountainScene track={track} weathered={Boolean(lighting)} wetRoad={wetRoad} lowPower={lowPower} gray={new URLSearchParams(location.search).has('clay')}/>
            <TrainingStand showCrowd={anomalyType !== 'audience'}/>
          </>
        ) : track.visual === 'shanghai_training' ? (
          <ShanghaiScenery track={track}>
            <StartingGrid track={track} />
            <ShanghaiWorkshop track={track}><InspectionStation timeMode={timeMode} /></ShanghaiWorkshop>
          </ShanghaiScenery>
        ) : [countryside.id,alpine.id,sample.id].includes(track.id) ? (
          <EnvironmentStage track={track} lowPower={lowPower} wetRoad={wetRoad} flurries={weather.kind==='clear'}/>
        ) : track.visual === 'fir_pass' ? (
          <MountainScene track={track} wetRoad={wetRoad} lowPower={lowPower} gray={new URLSearchParams(location.search).has('clay')}/>
        ) : track.visual === 'ridge_loop' ? (
          <RidgeLoopScenery track={track} />
        ) : (
          <>
            <GravelInfield track={track} />
            <RaceCircuit track={track} />
            <StartingGrid track={track} />
            <TrackObstacles track={track} />
            <Mountains />
          </>
        )}
        {AVAILABLE_TRACKS.includes(TRACK_CONFIGS[track.id]) && <CourseBarrels key={track.id} track={track} />}
        {track.visual === 'monza_stylized' && <LapNumberBoard lapNumber={lapNumber} flipped={anomalyType === 'lap'} />}
        {track.visual === 'monza_stylized' && <InspectionStation timeMode={timeMode} red={inspectionRed || anomalyType === 'redpit'} />}
        <RallyCar active={active} controls={controls} resetSignal={resetSignal} instrumentMotion={instrumentMotion} onTelemetry={onTelemetry} carSetup={carSetup} driveConfig={driveConfig} track={track} cameraMode={cameraMode} graphics={graphics} weather={weather} timeMode={timeMode} tireWearInit={tireWearInit} fuelInit={fuelInit} anomalyType={anomalyType} />
      </Physics>
    </>
  )
})

function MiniMap({ telemetry, track, rivals = [] }) {
  const trackPath = useMemo(() => `${track.points.map(([x, z]) => `${x},${z}`).join(' ')} ${track.points[0][0]},${track.points[0][1]}`, [track])
  const padding = 28
  const viewBox = `${track.bounds.minX - padding} ${track.bounds.minZ - padding} ${track.bounds.maxX - track.bounds.minX + padding * 2} ${track.bounds.maxZ - track.bounds.minZ + padding * 2}`
  const finishLeft = track.finishPoint.clone().addScaledVector(track.finishNormal, track.width / 2)
  const finishRight = track.finishPoint.clone().addScaledVector(track.finishNormal, -track.width / 2)
  return (
    <LayoutItem name="map"><div className="rally-map circuit-map" aria-label="赛道地图">
      <svg viewBox={viewBox} role="img" aria-label={`${track.name}赛道和车辆位置`}>
        <polyline className="map-track-edge" points={trackPath} />
        <polyline className="map-track" points={trackPath} />
        {track.checkpoints.map((point, index) => <circle key={index} className={telemetry.checkpoint > index ? 'map-check passed' : 'map-check'} cx={point.x} cy={point.z} r="7" />)}
        <line className="map-finish" x1={finishLeft.x} y1={finishLeft.z} x2={finishRight.x} y2={finishRight.z} />
        {rivals.map((rival) => <g key={rival.id} className="map-rival-svg" style={{ color: rival.color }} transform={`translate(${rival.x} ${rival.z}) rotate(${rival.heading || 0})`}><circle r="8" /><path d="M 0 -6 L 4 5 L 0 3 L -4 5 Z" /></g>)}
        <g className="map-car-svg" transform={`translate(${telemetry.x} ${telemetry.z}) rotate(${telemetry.heading || 0})`}><path d="M 0 -10 L 7 8 L 0 5 L -7 8 Z" /></g>
      </svg>
    </div></LayoutItem>
  )
}

const showroomModels=Object.fromEntries(Object.values(DRIVE_CONFIGS).map(car=>[car.id,car.model]))

const VehiclePreview=React.memo(function VehiclePreview({ driveConfig, opacity = 100, zoom = true }) {
  return (
    <Canvas frameloop="demand" shadows dpr={[1, 1.6]} camera={{ position: [-4.8, 2.6, -4.8], fov: 33, near: .1, far: 80 }} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}>
      <color attach="background" args={['#12181c']} />
      <ambientLight intensity={1.25} color="#dce8ec" />
      <directionalLight position={[-4, 7, -5]} intensity={4.5} color="#fff0c9" castShadow />
      <directionalLight position={[4, 3, 4]} intensity={2.2} color="#85b9ff" />
      <group position={[0,-.05,0]}><VehicleOpacity key={driveConfig.model} percent={opacity}><Suspense fallback={null}><DisplayCar model={driveConfig.model}/></Suspense></VehicleOpacity></group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.2, 0]} receiveShadow><circleGeometry args={[5.2, 48]} /><meshStandardMaterial color="#283138" roughness={.82} /></mesh>
      <OrbitControls makeDefault target={[0, .72, 0]} rotateSpeed={.35} enablePan={false} enableZoom={zoom} enableDamping={false} minDistance={4.8} maxDistance={9} maxPolarAngle={Math.PI * .49} />
    </Canvas>
  )
})

function CarShowroom({ onClose, driveConfig, carSetup, weather, snowStage, onSetupChange, onSelectDriveConfig, onResetSetup, tireWear, onTireWearChange, fuel, onFuelChange, onStrategyAction, strategyCompleted, graphics, updateGraphics }) {
  const tuning = driveConfig.tuning
  const tireCompound = TIRE_COMPOUNDS[carSetup.tireCompound] || TIRE_COMPOUNDS.mediumSoft
  const asphaltGrip = (tuning.surfaceGripScale?.asphalt ?? 1) * tireCompound.grip.asphalt
    * getWeatherTireScale(weather, tireCompound, 'asphalt', 'grip') * getWearGripScale(tireWear) * getOffroadTireGripScale(tireWear, tireCompound)
  const stoppingDistance = useMemo(() => estimateBrakeDistance(driveConfig, carSetup, asphaltGrip),
    [driveConfig, carSetup.brakeBias, carSetup.brakeForce, carSetup.absIntervention, asphaltGrip])
  const surfaceEstimates = useMemo(() => Object.entries(snowStage ? SNOW_SURFACE_LABELS : { asphalt: '柏油路', grass: '草地', gravel: '砂石' }).map(([id, name]) => ({
    id, name,
    ...estimateStraightLine(driveConfig, carSetup, weather, tireWear, fuel, id),
    grip: Math.round((tuning.surfaceGripScale?.[id] ?? SURFACE_TUNING[surfaceFamily(id)].lateralGrip) * tireCompound.grip[surfaceFamily(id)] * getWearGripScale(tireWear) * getOffroadTireGripScale(tireWear, tireCompound) * getWeatherTireScale(weather, tireCompound, id, 'grip') * 100),
  })), [snowStage, driveConfig, tireCompound, carSetup.gearRatio, weather, tireWear, fuel])
  const { acceleration: estimatedAcceleration, topSpeed: estimatedTopSpeed } = surfaceEstimates.find(row => row.id === 'asphalt')
  return (
    <div className="car-showroom-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="car-showroom" role="dialog" aria-modal="true" aria-labelledby="car-showroom-title">
        <header>
          <div><span>VEHICLE GARAGE</span><h3 id="car-showroom-title">{driveConfig.name} · 车辆中心</h3></div>
          <button aria-label="关闭车辆预览" onClick={onClose}>×</button>
        </header>
        {RESOURCE_SYSTEM_ENABLED && <section className="maintenance-panel" aria-label="车辆调校与路况表现">
          <div className="maintenance-heading"><strong>车辆调校与路况表现</strong><span>当前天气 · 不使用加速</span></div>
          <section className="tire-compound-setting" aria-label="轮胎配方">
            <div className="tire-compound-heading"><strong>轮胎配方</strong><span>{tireCompound.name} · {tireCompound.description}</span></div>
            <div className="tire-compound-options">
              {Object.values(TIRE_COMPOUNDS).map((compound) => <button
                key={compound.id}
                type="button"
                className={compound.id === tireCompound.id ? 'active' : ''}
                aria-pressed={compound.id === tireCompound.id}
                style={{ '--tire-color': compound.color }}
                onClick={() => { onSetupChange('tireCompound', compound.id); if (compound.id !== tireCompound.id) onStrategyAction(`换装${compound.name}`) }}
              ><i>{compound.code}</i><span>{compound.name}</span></button>)}
            </div>
          </section>
          <div className="maintenance-grid">
            <ResourceCard title="燃油" code="01 / FUEL" percent={Math.round(fuel * 100)} enabled={graphics.fuelConsumption} action="加满燃油"
              onToggle={value => updateGraphics('fuelConsumption', value)}
              onFill={() => { onFuelChange(1); onStrategyAction('加满燃油') }}
              onAdjust={value => { onFuelChange(value / 100); onStrategyAction('手动加油') }} />
            <ResourceCard title="轮胎" code="02 / TIRES" percent={Math.round((1 - tireWear) * 100)} enabled={graphics.tireConsumption} action="修复轮胎"
              onToggle={value => updateGraphics('tireConsumption', value)}
              onFill={() => { onTireWearChange(0); onStrategyAction('修复轮胎') }}
              onAdjust={value => { onTireWearChange(1 - value / 100); onStrategyAction('手动补胎') }} />
          </div>
          <SurfacePerformance rows={surfaceEstimates} />
        </section>}
        <nav className="showroom-vehicle-selector" aria-label="更换车辆">
          {Object.values(DRIVE_CONFIGS).map((config) => <button
            key={config.id}
            type="button"
            className={config.id === driveConfig.id ? 'active' : ''}
            aria-pressed={config.id === driveConfig.id}
            style={{ '--vehicle-color': config.color }}
            onClick={() => { onSelectDriveConfig(config.id); if (config.id !== driveConfig.id) onStrategyAction('更换车辆') }}
          ><i>{config.badge}</i><span>{config.name}<small>{config.performance.role} · {config.maxGear} 档</small></span></button>)}
        </nav>
        <div className="car-showroom-body">
          <div className="car-showroom-stage">
            <VehiclePreview driveConfig={driveConfig} opacity={graphics.vehicleOpacity} />
            <span className="showroom-orbit-hint">拖动旋转 · 滚轮缩放</span>
          </div>
          <aside className="showroom-specs">
            <div className="showroom-stat-grid">
              <article><small>0—100 km/h</small><strong>{estimatedAcceleration == null ? '无法达到' : estimatedAcceleration.toFixed(1)}{estimatedAcceleration != null && <em>s</em>}</strong><span>预估</span></article>
              <article><small>柏油极速</small><strong>{fuel <= 0 ? 0 : Math.round(estimatedTopSpeed)}<em>km/h</em></strong><span>当前齿比</span></article>
              <article><small>传动 / 变速箱</small><strong className="text-stat">{driveConfig.performance.drivetrain}</strong><span>{driveConfig.maxGear} 速</span></article>
              <article><small>大灯系统</small><strong className="text-stat" style={{ color: driveConfig.headlights.color }}>{driveConfig.headlights.name}</strong><span>{driveConfig.headlights.id === 'halogen' ? '雨雾穿透优先' : '夜间照明优先'}</span></article>
            </div>
            <p className="showroom-intro">{driveConfig.performance.intro}</p>
            <p className="showroom-intro"><strong>灯光特性：</strong>{driveConfig.headlights.summary}</p>
          </aside>
        </div>
        <section className="showroom-tuning" aria-label="车辆调教">
          <header><div><small>VEHICLE SETUP</small><strong>车辆调教</strong></div><button onClick={onResetSetup}>恢复基准</button></header>
          <div className="setup-controls">
            <label className="setup-control">
              <span><b>制动平衡</b><em>前 {Math.round(carSetup.brakeBias * 100)} / 后 {100 - Math.round(carSetup.brakeBias * 100)}</em></span>
              <input aria-label="制动平衡" type="range" min="0.45" max="0.7" step="0.01" value={carSetup.brakeBias} onChange={(event) => onSetupChange('brakeBias', event.target.value)} />
              <small>更多后轴制动 <i>基准 前 60 / 后 40</i> 更多前轴制动</small>
              <span className="setup-tradeoffs"><span><b>偏前</b> 更多力矩送往前轴；前轮先锁时，转向能力下降、容易推头。</span><span><b>偏后</b> 更多力矩送往后轴；重刹载荷前移，后轮先锁时更容易在转弯中甩尾。不是固定的转向加成。</span></span>
            </label>
            <label className="setup-control">
              <span><b>齿轮比</b><em>{carSetup.gearRatio.toFixed(2)}</em></span>
              <input aria-label="齿轮比" type="range" min={GEAR_RATIO_LIMITS.min} max={GEAR_RATIO_LIMITS.max} step="0.025" value={carSetup.gearRatio} onChange={(event) => onSetupChange('gearRatio', event.target.value)} />
              <small>短齿·快加速 <i>0–100：{estimatedAcceleration == null ? '无法达到' : `${estimatedAcceleration.toFixed(1)} 秒`} · 极速 {fuel <= 0 ? 0 : Math.round(estimatedTopSpeed)} km/h</i> 长齿·高极速</small>
              <span className="setup-tradeoffs"><span><b>低比</b> 提速更快，代价是极速降低。</span><span><b>高比</b> 极速更高，代价是出弯再加速更慢。</span></span>
            </label>
            {driveConfig.model === 'ae86' && <label className="setup-control">
              <span><b>加速差速锁 · 后轴</b><em>{Math.round(carSetup.powerLock * 100)}%</em></span>
              <input aria-label="加速差速锁" type="range" min="0" max="1" step="0.05" value={carSetup.powerLock} onChange={event => onSetupChange('powerLock', event.target.value)} />
              <small>开放 <i>基准 30%</i> 强锁止</small>
              <span className="setup-tradeoffs">出弯给油时，较高锁止可抑制内侧后轮空转。在抓地充足的窄弯里，较低锁止让左右轮更容易按各自的路线转动。</span>
            </label>}
            <label className="setup-control">
              <span><b>ABS</b></span>
              <select aria-label="ABS 介入" value={carSetup.absIntervention} onChange={event => onSetupChange('absIntervention', event.target.value)}>
                <option value={0}>关</option><option value={.25}>低</option><option value={.75}>标准</option>
              </select>
              <span className="setup-tradeoffs">低档允许更多轮胎滑移，标准档更积极地调节刹车压力。</span>
            </label>
            <details className="setup-advanced"><summary>高级调校 · 制动力度</summary>
            <label className="setup-control">
              <span><b>制动力度</b><em>{Math.round(carSetup.brakeForce * 100)}%</em></span>
              <input aria-label="制动力度" type="range" min="0.6" max="1.4" step="0.05" value={carSetup.brakeForce} onChange={(event) => onSetupChange('brakeForce', event.target.value)} />
              <small>轻刹 <i>柏油直线 100→0 km/h 约 {stoppingDistance} m</i> 重刹</small>
              <span className="setup-tradeoffs">估算使用当前胎况、天气、制动平衡和 ABS。重刹超过抓地极限时，停车距离可能增加。</span>
            </label>
            </details>
          </div>
        </section>
      </section>
    </div>
  )
}

function TouchButton({label,name,touch,onActivate,pressed}){
  const release=event=>touch(name,false,`touch:${event.pointerId}:${name}`)
  const {x,y}=DEFAULT_TOUCH_LAYOUT[name]
  const input=onActivate?{onClick:onActivate}:{onPointerDown:event=>{
      event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId)
      touch(name,true,`touch:${event.pointerId}:${name}`)
    },onPointerUp:release,onPointerCancel:release,onLostPointerCapture:release}
  return <LayoutItem name={name}><button type="button" className={`touch-key ${name}`} aria-label={label} aria-pressed={pressed}
    style={{'--touch-x':x+'%','--touch-y':y+'%'}} {...input}>{label}</button></LayoutItem>
}

function EnvironmentControls({ timeId, weatherId, onTimeChange, onWeatherChange, compact = false }) {
  return (
    <section className={compact ? 'launch-environment-settings' : 'environment-settings'} aria-label={compact ? '出发环境选择' : '训练场环境设置'}>
      {!compact && <header><strong>训练场环境</strong><span>{TIME_MODES[timeId].label} · {WEATHER_MODES[weatherId].label}</span></header>}
      {!compact && <p>点击立即切换，关闭设置后继续驾驶。时间与天气独立选择。</p>}
      <div className="environment-control-row">
        <span>时间</span>
        <div>{Object.values(TIME_MODES).map((mode) => <button type="button" key={mode.id} aria-label={mode.label} className={timeId === mode.id ? 'active' : ''} aria-pressed={timeId === mode.id} onClick={() => onTimeChange(mode.id)}><small>{mode.code}</small>{mode.label}</button>)}</div>
      </div>
      <div className="environment-control-row">
        <span>天气</span>
        <div>{Object.values(WEATHER_MODES).map((mode) => <button type="button" key={mode.id} aria-label={mode.label} className={weatherId === mode.id ? 'active' : ''} aria-pressed={weatherId === mode.id} onClick={() => onWeatherChange(mode.id)}><small>{mode.code}</small>{mode.label}</button>)}</div>
      </div>
      {!compact && <small>雨雾会影响能见度和抓地；车灯只照亮车前区域。</small>}
    </section>
  )
}

function CourseChoices({activeId,trackRuntimes,pending,applyTrack,onConfirm}){
  const [picked,setPicked]=useState(activeId)
  useEffect(()=>{
    if(picked===activeId)return
    const install=()=>{
      const wait=showroomWait()
      if(wait>0)timer=setTimeout(install,wait+1)
      else applyTrack(picked)
    }
    let timer=setTimeout(install,160)
    return ()=>clearTimeout(timer)
  },[activeId,picked,applyTrack])
  return (
    <div className="course-grid">
      {AVAILABLE_TRACKS.map(config => (
        <button type="button" key={config.id} className="course-tile"
          onClick={()=>{
            pending.current=config.id
            flushSync(()=>setPicked(config.id))
          }} onDoubleClick={onConfirm}
          aria-pressed={config.id === picked}>
          <img src={courseCovers[config.id]} alt="" width="896" height="504" />
          <span><strong>{config.name}</strong><small>{trackRuntimes.get(config.id).lengthKm.toFixed(2)} km · {config.difficulty}</small></span>
        </button>
      ))}
    </div>
  )
}

function RallyGame() {
  const [wheatStudy]=useState(()=>{
    const params=new URLSearchParams(location.search)
    return params.get('track')==='countryside' && params.get('preview')==='wheat-A'
  })
  const [started, setStarted] = useState(false)
  const [preparedTrack,setPreparedTrack]=useState(null)
  const [launchPhase, setLaunchPhase] = useState(wheatStudy?'red':'select')
  const [lightsStaged,setLightsStaged]=useState(false)
  const [mapConfirmed, setMapConfirmed] = useState(wheatStudy)
  const [selectedTrackId, setSelectedTrackId] = useState(() => [...AVAILABLE_TRACKS,sample].find(t=>t.id===new URLSearchParams(window.location.search).get('track'))?.id || 'monza_stylized')
  const pickedTrack=useRef(selectedTrackId)
  const [weatherId, setWeatherId] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('weather')
    return TRACK_CONFIGS[selectedTrackId].environmentControls && Object.hasOwn(WEATHER_MODES,requested) ? requested : 'clear'
  })
  const [timeId, setTimeId] = useState('morning')
  const trackRuntimes = useMemo(() => new Map([...AVAILABLE_TRACKS,sample].map(config => {
    const runtime=createTrackRuntime(config)
    if(wheatStudy && config.id==='countryside'){
      const t=8/runtime.curve.getLength(),p=runtime.curve.getPointAt(t),v=runtime.curve.getTangentAt(t)
      const x=p.x+v.z*4.2,z=p.z-v.x*4.2
      runtime.startPosition=[x,config.elevation(x,z)+.75,z]
      runtime.startYaw=Math.atan2(-v.x,-v.z)+.49
    }
    return [config.id,runtime]
  })), [wheatStudy])
  const track = trackRuntimes.get(selectedTrackId)
  useEffect(() => {
    if(mapConfirmed)return
    const prepare = id => {
      if(id===MOUNTAIN.id || id==='monza_stylized') preloadMountain(trackRuntimes.get(id))
      else preloadEnvironmentStage(id)
    }
    prepare(selectedTrackId)
    const other = AVAILABLE_TRACKS.filter(config=>config.id!==selectedTrackId)
    const idle = window.requestIdleCallback || (fn=>setTimeout(fn,40))
    const cancel = window.cancelIdleCallback || clearTimeout
    let task
    const next = () => {
      prepare(other.shift().id)
      if(other.length)task=idle(next,{timeout:700})
    }
    task=idle(next,{timeout:700})
    return ()=>cancel(task)
  },[selectedTrackId,trackRuntimes,mapConfirmed])
  const timeMode = TIME_MODES[timeId]
  const [resetSignal, setResetSignal] = useState(0)
  const instrumentMotion=useRef({speed:0,revs:0,previousSpeed:0,previousRevs:0,paint:null})
  const [telemetry, setTelemetry] = useState({ x: track.startPosition[0], z: track.startPosition[2], heading: track.startYaw * 180 / Math.PI, speed: 0, gear: 1, gearMode: 'A', gearLocked: false, shifting: false, rpm: 0, boosting: false, accelerating: false, braking: false, drifting: false, headlights: false, horn: false, launchCharging: false, launchCharge: 0, launching: false, oversteering: false, surface: 'asphalt', timing: false, currentLap: 0, lapCount: 0, circuitLaps: 0, checkpoint: 0, bestLap: null, lastLap: null, trackProgress: 0, raceProgress: -.01, currentSector: 1, sectorTimes: [], bestSectors: [null, null, null], lastSectors: [], lapDelta: null, finishSerial: 0, personalBest: false })
  const [rivals, setRivals] = useState([])
  const [finishResult, setFinishResult] = useState(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [carPreviewOpen, setCarPreviewOpen] = useState(false)
  const [strategyStop, setStrategyStop] = useState({ completed: false, actions: [], stops: 0 })
  const [strategyWeatherPlan, setStrategyWeatherPlan] = useState(null)
  const [capturing, setCapturing] = useState(null)
  const [layoutEditing, setLayoutEditing] = useState(false)
  const [selectedTouch, setSelectedTouch] = useState(null)
  const [editorAtTop,setEditorAtTop]=useState(false)
  const [cameraMode, setCameraMode] = useState(wheatStudy?'cockpit':'chase')
  const [driveConfigId, setDriveConfigId] = useState(() => {
    const requested=new URLSearchParams(location.search).get('car')
    return Object.hasOwn(DRIVE_CONFIGS, requested) ? requested : 'ae86'
  })
  const showroomSelect=useRef(null)
  const requestedCar=useRef(driveConfigId)
  const [gridCarId,setGridCarId]=useState(driveConfigId)
  const stagedCar=DRIVE_CONFIGS[mapConfirmed?driveConfigId:gridCarId]
  const courseWarmKey=selectedTrackId+'/'+weatherId+'/'+timeId
  const gridReady=preparedTrack===courseWarmKey+'/'+stagedCar.model
  const ready=gridReady && stagedCar.id===driveConfigId
  const [carSetup, setCarSetup] = useState(() => {
    const saved = readPreference('gm-ae86-beginner-setup-v1', DEFAULT_CAR_SETUP)
    const setup = Object.fromEntries(Object.keys(DEFAULT_CAR_SETUP).map(key => [key, saved[key]]))
    for (const [key, low, high] of [['brakeForce', .6, 1.4], ['brakeBias', .45, .70], ['gearRatio', GEAR_RATIO_LIMITS.min, GEAR_RATIO_LIMITS.max], ['powerLock', 0, 1]]) {
      setup[key] = Number.isFinite(saved[key]) ? THREE.MathUtils.clamp(saved[key], low, high) : DEFAULT_CAR_SETUP[key]
    }
    setup.absIntervention = saved.absIntervention === 0 ? 0 : saved.absIntervention < .5 ? .25 : .75
    return setup
  })
  const [tireWearInit, setTireWearInit] = useState(0)
  const [fuelInit, setFuelInit] = useState(1)
  const [bindings, setBindings] = useState(readBindingsPreference)
  const [touchLayout, setTouchLayout] = useState(() => {
    const saved=readPreference('gm-rally-touch-layout-v1', defaultLayout)
    // Older versions saved default anchors as explicit coordinates, even before a drag.
    for(const [key,anchor] of Object.entries(DEFAULT_TOUCH_LAYOUT)){
      const item=saved[key]
      if(item?.x===anchor.x && item.y===anchor.y){
        const {x,y,...appearance}=item
        saved[key]=appearance
      }
    }
    return saved
  })
  const [showTouch,setShowTouch]=useState(()=>usesTouchDriving(navigator,matchMedia(touchOnlyQuery).matches))
  useEffect(()=>{
    const query=matchMedia(touchOnlyQuery)
    const update=()=>setShowTouch(usesTouchDriving(navigator,query.matches))
    query.addEventListener('change',update)
    return ()=>query.removeEventListener('change',update)
  },[])
  const [instrumentId,setInstrumentId] = useState(()=>{
    const saved=localStorage.getItem('gm-rally-instrument')
    return Object.hasOwn(instrumentNames,saved)?saved:'D'
  })
  const instrumentItem=instrumentId==='D'?'speed':'instrument-'+instrumentId
  const gearLabel=telemetry.gear==='R'?'R':telemetry.gearMode+String(telemetry.gear)
  const gaugeData={speed:telemetry.speed,gear:gearLabel,motion:instrumentMotion,compound:TIRE_COMPOUNDS[telemetry.tireCompound]?.code||'M',
    tire:Math.round((1-(telemetry.tireWear||0))*100),fuel:Math.round((telemetry.fuel??1)*100)}
  const surfaceLabel=(track.id===alpine.id?SNOW_SURFACE_LABELS[telemetry.surface]:SURFACE_TUNING[telemetry.surface]?.label)||'柏油'
  const driveAction=telemetry.handbrake?'手刹':telemetry.braking?'制动':telemetry.launchCharging?'弹射蓄力'
    :telemetry.launching?'弹射起步':telemetry.boosting?'加速给油':telemetry.reverseThrottle?'倒车给油'
    :telemetry.accelerating?'给油':telemetry.speed>0?'滑行':'停车'
  const direction=telemetry.reversing?'倒车':telemetry.gear==='R'?'倒挡':''
  const lockedAxle = telemetry.frontWheelLocked
    ? (telemetry.rearWheelLocked ? '前后轮' : '前轮')
    : (telemetry.rearWheelLocked ? '后轮' : '')
  const instrumentStatus=<div className="instrument-status" aria-label="路书与驾驶状态">
    <b>S{telemetry.roadSector||telemetry.currentSector}</b>
    <span>{telemetry.roadSection||'起点'} · {surfaceLabel}</span>
    <strong>{direction&&!driveAction.startsWith('倒车')?direction+' · ':''}{driveAction}</strong>
    {(telemetry.braking || telemetry.handbrake) && lockedAxle && <small className="wheel-lock">{lockedAxle}抱死</small>}
    {!lockedAxle && telemetry.absRegulating && <small className="abs-pressure">ABS 调压 · 前轮 {Math.round(telemetry.frontBrakePressure*100)}% · 后轮 {Math.round(telemetry.rearBrakePressure*100)}%</small>}
  </div>
  const [graphics, setGraphics] = useState(readGraphicsPreference)
  const [pageVisible, setPageVisible] = useState(() => !document.hidden && document.hasFocus())
  const [viewportHeight, setViewportHeight] = useState(() => Math.max(1, window.innerHeight))
  const [displayRefreshRate, setDisplayRefreshRate] = useState(60)
  const [adaptiveScale, setAdaptiveScale] = useState(1)
  // MSAA is fixed when the WebGL context is created. Choose the adapter profile before Canvas mounts.
  const [integratedPreview] = useState(() => {
    const probe = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance', antialias: false })
    if (!probe) return false
    const info = probe.getExtension('WEBGL_debug_renderer_info')
    const name = probe.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : probe.RENDERER)
    probe.getExtension('WEBGL_lose_context')?.loseContext()
    return /intel|uhd|iris/i.test(name)
  })
  const baseDpr = racePixelRatio(graphics.renderHeight, viewportHeight, window.devicePixelRatio || 1)
  const deviceDpr = integratedPreview && graphics.adaptiveQuality ? Math.min(1, baseDpr) : baseDpr
  const effectiveDpr = deviceDpr * (graphics.adaptiveQuality ? adaptiveScale : 1)
  const toggleCameraMode = useCallback(() => setCameraMode((mode) => mode === 'chase' ? 'cockpit' : 'chase'), [])
  const drivingActive = started && pageVisible && !settingsOpen && !layoutEditing && !carPreviewOpen
  const worldReady = useCallback(id => setPreparedTrack(id), [])
  useEffect(() => {
    let low = 0, high = 0
    const sample = ({ detail }) => {
      if (!graphics.adaptiveQuality || !drivingActive || !pageVisible) return
      const target = displayRefreshRate
      low = detail.fps < target * .92 ? low + 1 : 0
      high = detail.fps >= target * .99 && detail.worst < 1500 / target ? high + 1 : 0
      if (low >= 2) {
        setAdaptiveScale(value => Math.max(.60, Number((value - .10).toFixed(2))))
        low = 0
      }
      if (high >= 12) {
        setAdaptiveScale(value => Math.min(1, Number((value + .025).toFixed(3))))
        high = 0
      }
    }
    window.addEventListener('rally-render-stats', sample)
    return () => window.removeEventListener('rally-render-stats', sample)
  }, [graphics.adaptiveQuality, drivingActive, pageVisible, displayRefreshRate])
  const { state: controls, touch } = useDriveControls(drivingActive, bindings, toggleCameraMode)
  const toggleTouchLights=()=>{
    touch('headlights',true)
    touch('headlights',false)
  }
  const driveConfig = DRIVE_CONFIGS[driveConfigId]
  useEffect(() => { if (driveConfig.model === 'ae86') preloadAE86() }, [driveConfig.model])
  const effectiveWeatherId = graphics.randomWeather && started && strategyWeatherPlan && telemetry.lapCount >= strategyWeatherPlan.triggerLap ? strategyWeatherPlan.to : weatherId
  const effectiveWeather = WEATHER_MODES[effectiveWeatherId]
  const effectiveTimeMode = timeMode
  useVehicleAudio(started && pageVisible && !settingsOpen && !carPreviewOpen, telemetry, driveConfig, graphics.vehicleVolume,track.id===alpine.id)
  const tuning = driveConfig.tuning
  const updateTouchPosition = useCallback((name, position) => setTouchLayout(current => updateTouchLayout(current, name, position)), [])
  const updateCarSetup = (name, value) => {
    setCarSetup((current) => ({ ...current, [name]: name === 'tireCompound' ? value : Number(value) }))
    if (name === 'tireCompound') setTireWearInit(0)
  }
  const registerStrategyAction = (action) => setStrategyStop((current) => ({
    completed: true,
    stops: current.completed ? current.stops : current.stops + 1,
    actions: current.actions.includes(action) ? current.actions : [...current.actions, action],
  }))
  const updateGraphics = (name, value) => setGraphics((current) => ({ ...current, [name]: value }))
  const selectDriveConfig = (id) => {
    if (!DRIVE_CONFIGS[id] || id === requestedCar.current) return
    requestedCar.current=id
    showroomSelect.current?.(id)
    setDriveConfigId(id)
    setCarSetup(DEFAULT_CAR_SETUP)
    setTireWearInit(0)
  }
  const applyTrack = useCallback((id) => {
    const nextTrack = trackRuntimes.get(id)
    setPreparedTrack(null)
    setSelectedTrackId(id)
    if (!TRACK_CONFIGS[id].environmentControls) {
      setWeatherId('clear')
      setTimeId('day')
    }
    setTelemetry((current) => ({ ...current, x: nextTrack.startPosition[0], z: nextTrack.startPosition[2], heading: nextTrack.startYaw * 180 / Math.PI, checkpoint: 0, lapCount: 0, circuitLaps: 0, timing: false, currentLap: 0, bestLap: null, lastLap: null, raceProgress: -.01, currentSector: 1, sectorTimes: [], lastSectors: [], lapDelta: null, finishSerial: 0 }))
    setRivals([])
    setFinishResult(null)
    setResetSignal((value) => value + 1)
  },[trackRuntimes])
  const confirmTrack = () => {
    if(pickedTrack.current!==selectedTrackId)applyTrack(pickedTrack.current)
    setStrategyWeatherPlan(null)
    setStrategyStop({ completed: false, actions: [], stops: 0 })
    setMapConfirmed(true)
    setLaunchPhase('red')
    setResetSignal((value) => value + 1)
  }
  const openTrackSelector = () => {
    setGridCarId(driveConfigId)
    setStarted(false)
    setMapConfirmed(false)
    setLaunchPhase('select')
    setResetSignal((value) => value + 1)
    setStrategyWeatherPlan(null)
    setStrategyStop({ completed: false, actions: [], stops: 0 })
  }
  const beginLayoutEditing = () => {
    setSelectedTouch(null)
    setSettingsOpen(false)
    setLayoutEditing(true)
  }

  const raceStandings = useMemo(() => {
    const entries = [
      { id: 'player', name: 'YOU', role: driveConfig.name, color: driveConfig.color, progress: telemetry.raceProgress ?? -.01, speed: telemetry.speed, player: true },
      ...rivals,
    ]
    return entries.sort((a, b) => (b.progress ?? -1) - (a.progress ?? -1)).map((entry, index) => ({ ...entry, position: index + 1 }))
  }, [rivals, telemetry.raceProgress, telemetry.speed, driveConfig.name, driveConfig.color])

  useEffect(() => {
    if (!graphics.randomWeather || !started || telemetry.lapCount < 1) {
      setStrategyWeatherPlan(null)
      return
    }
    const choices = Object.keys(WEATHER_MODES)
    setStrategyWeatherPlan({ to: choices[Math.floor(Math.random() * choices.length)], triggerLap: telemetry.lapCount })
  }, [graphics.randomWeather, started, telemetry.lapCount])

  useEffect(() => {
    // Snapshot live resources when the pit garage opens. From that point the
    // player's explicit service choice updates RallyCar through its init props.
    if (!carPreviewOpen) return
    setFuelInit(telemetry.fuel ?? 1)
    setTireWearInit(telemetry.tireWear ?? 0)
  }, [carPreviewOpen])

  useEffect(() => {
    if (!mapConfirmed) {
      setLaunchPhase('select')
      setLightsStaged(false)
      return undefined
    }
    const timers = [
      window.setTimeout(() => setLaunchPhase('yellow'), 980),
      window.setTimeout(() => setLightsStaged(true), 1760),
    ]
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [mapConfirmed])

  useEffect(()=>{
    if(!mapConfirmed || !lightsStaged || started)return
    if(!ready){setLaunchPhase('loading');return}
    setLaunchPhase('green')
    const go=window.setTimeout(()=>setLaunchPhase('go'),560)
    const start=window.setTimeout(()=>{setLaunchPhase('done');setStarted(true)},1360)
    return ()=>{window.clearTimeout(go);window.clearTimeout(start)}
  },[mapConfirmed,lightsStaged,started,ready])

  useEffect(() => { localStorage.setItem('gm-rally-bindings-v6', JSON.stringify(bindings)) }, [bindings])
  useEffect(() => { localStorage.setItem('gm-rally-touch-layout-v1', JSON.stringify(touchLayout)) }, [touchLayout])
  useEffect(() => { localStorage.setItem('gm-ae86-beginner-setup-v1', JSON.stringify(carSetup)) }, [carSetup])
  useEffect(() => { localStorage.setItem('gm-rally-graphics-v2', JSON.stringify(graphics)) }, [graphics])
  useEffect(() => {
    // Two visible game windows can otherwise both submit frames at the full
    // display rate while only one of them is receiving the player's inputs.
    const updateVisibility = () => setPageVisible(!document.hidden && document.hasFocus())
    document.addEventListener('visibilitychange', updateVisibility)
    window.addEventListener('focus', updateVisibility)
    window.addEventListener('blur', updateVisibility)
    updateVisibility()
    return () => {
      document.removeEventListener('visibilitychange', updateVisibility)
      window.removeEventListener('focus', updateVisibility)
      window.removeEventListener('blur', updateVisibility)
    }
  }, [])

  useEffect(() => {
    const updateViewport = () => setViewportHeight(Math.max(1, window.innerHeight))
    window.addEventListener('resize', updateViewport)
    return () => window.removeEventListener('resize', updateViewport)
  }, [])

  useEffect(() => {
    let frameId
    let previous = performance.now()
    const samples = []
    const commonRates = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240, 280, 360, 480]
    const measure = (time) => {
      const delta = time - previous
      previous = time
      if (delta > 1 && delta < 50) samples.push(delta)
      if (samples.length < 45) frameId = window.requestAnimationFrame(measure)
      else {
        samples.sort((a, b) => a - b)
        const measured = 1000 / samples[Math.floor(samples.length / 2)]
        const nearest = commonRates.reduce((best, rate) => Math.abs(rate - measured) < Math.abs(best - measured) ? rate : best, 60)
        setDisplayRefreshRate(Math.abs(nearest - measured) < measured * .02 ? nearest : Math.round(measured))
      }
    }
    frameId = window.requestAnimationFrame(measure)
    return () => window.cancelAnimationFrame(frameId)
  }, [])

  useEffect(() => { setAdaptiveScale(1) }, [graphics.renderHeight, graphics.adaptiveQuality])

  useEffect(() => {
    if (!drivingActive) return undefined
    const focusFrame = window.requestAnimationFrame(() => {
      window.focus()
      document.querySelector('.rally-world')?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(focusFrame)
  }, [drivingActive])

  useEffect(() => {
    if (!capturing || !settingsOpen) return undefined
    const applyCapture = (nextCode) => {
      const normalizedCode = normalizeCode(nextCode)
      setBindings((current) => {
        const duplicate = Object.entries(current).find(([action, code]) => action !== capturing && normalizeCode(code) === normalizedCode)?.[0]
        const next = { ...current, [capturing]: normalizedCode }
        if (duplicate) next[duplicate] = current[capturing]
        return next
      })
      setCapturing(null)
    }
    const captureKey = (event) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.code === 'Escape') { setCapturing(null); return }
      applyCapture(event.code && event.code !== 'Unidentified' ? event.code : event.key)
    }
    const captureMouse = (event) => {
      event.preventDefault()
      event.stopPropagation()
      applyCapture(`Mouse${event.button}`)
    }
    const captureWheel = (event) => {
      event.preventDefault()
      event.stopPropagation()
      applyCapture(event.deltaY < 0 ? 'WheelUp' : 'WheelDown')
    }
    window.addEventListener('keydown', captureKey, true)
    window.addEventListener('mousedown', captureMouse, true)
    window.addEventListener('wheel', captureWheel, { capture: true, passive: false })
    return () => {
      window.removeEventListener('keydown', captureKey, true)
      window.removeEventListener('mousedown', captureMouse, true)
      window.removeEventListener('wheel', captureWheel, true)
    }
  }, [capturing, settingsOpen])

  useEffect(() => { if (!settingsOpen) setCapturing(null) }, [settingsOpen])

  const fuelLevel = telemetry.fuel ?? 1
  const fuelWarning = fuelLevel <= .0001
    ? '燃油耗尽 · 车辆已经熄火'
    : fuelLevel <= .1
      ? `燃油危急 ${Math.round(fuelLevel * 100)}% · 立即进入检修站`
      : fuelLevel <= .25
        ? `燃油不足 ${Math.round(fuelLevel * 100)}% · 建议本圈进站`
        : fuelLevel <= .5
          ? `燃油低于一半 ${Math.round(fuelLevel * 100)}% · 提前规划进站`
          : ''

  const openPitGarage = () => {
    if (!started || settingsOpen || layoutEditing || carPreviewOpen) return
    setFuelInit(telemetry.fuel ?? 1)
    setTireWearInit(telemetry.tireWear ?? 0)
    setCarPreviewOpen(true)
  }

  useEffect(() => {
    const close = (event) => {
      if (event.code !== 'Escape' || capturing) return
      setSettingsOpen(false)
      setCarPreviewOpen(false)
      setLayoutEditing(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [capturing])

  const resetVehicle=useCallback(()=>{
    if(drivingActive) setResetSignal(n=>n+1)
  },[drivingActive])
  useEffect(() => {
    const reset = (event) => { if (event.code === 'KeyR' && !event.repeat) resetVehicle() }
    window.addEventListener('keydown', reset)
    return () => window.removeEventListener('keydown', reset)
  }, [resetVehicle])

  useEffect(() => {
    const interact = (event) => {
      if (event.code !== 'Digit3' && event.code !== 'Numpad3') return
      if (!started || settingsOpen || layoutEditing || carPreviewOpen || !telemetry.pitLane || telemetry.speed > PIT_SERVICE.maxSpeedKmh) return
      event.preventDefault()
      openPitGarage()
    }
    window.addEventListener('keydown', interact)
    return () => window.removeEventListener('keydown', interact)
  }, [started, settingsOpen, layoutEditing, carPreviewOpen, telemetry.pitLane, telemetry.speed, telemetry.fuel, telemetry.tireWear])

  // Map, timing and status labels use low-rate telemetry. Reconfigure
  // the R3F root only when inputs to the 3D world actually change.
  const lapNumber = telemetry.lapCount + 1
  const raceCanvas = useMemo(() => (
        <Canvas shadows={!integratedPreview} frameloop="never" dpr={effectiveDpr} performance={{ min: .55 }} camera={{ position: [0, 7, 36], fov: graphics.fieldOfView, near: .1, far: graphics.renderDistance }} gl={{ antialias: !integratedPreview, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.04 }}>
          <Suspense fallback={null}>
            <RaceFrameLoop preview={!mapConfirmed} running={pageVisible && !carPreviewOpen && !settingsOpen} trackId={track.id} ready={gridReady} weather={effectiveWeather} night={effectiveTimeMode.id === 'night'} />
            <World active={drivingActive} controls={controls} resetSignal={resetSignal} instrumentMotion={instrumentMotion} onTelemetry={setTelemetry} onRivals={setRivals} onReady={worldReady} courseWarmKey={courseWarmKey} carSetup={carSetup} driveConfig={stagedCar} track={track} cameraMode={cameraMode} graphics={graphics} weather={effectiveWeather} timeMode={effectiveTimeMode} tireWearInit={tireWearInit} fuelInit={fuelInit} lapNumber={lapNumber} anomalyType="none" inspectionRed={false} lowPower={integratedPreview} />
          </Suspense>
        </Canvas>
  ), [integratedPreview, effectiveDpr, graphics, pageVisible, carPreviewOpen, settingsOpen, gridReady, mapConfirmed,
    track, drivingActive, controls, resetSignal, worldReady, courseWarmKey, carSetup, stagedCar, cameraMode,
    effectiveWeather, effectiveTimeMode, tireWearInit, fuelInit, lapNumber])
  const layoutContext = useMemo(() => ({
    layout: touchLayout, editing: layoutEditing, selected: selectedTouch,
    select: setSelectedTouch, move: updateTouchPosition,
  }), [touchLayout, layoutEditing, selectedTouch, updateTouchPosition])

  return (
    <LayoutContext.Provider value={layoutContext}>
    <section tabIndex="-1" data-drive-forward={telemetry.inputForward ? 'pressed' : 'released'} data-drive-block={telemetry.forwardBlock || 'none'} className={`rally-world ${showTouch ? 'touch-driving' : ''} ${layoutEditing ? 'layout-editing' : ''} ${started ? 'is-driving' : ''} ${carPreviewOpen ? 'car-preview-open' : ''} weather-${effectiveWeatherId}`} aria-label={`${track.name}拉力赛`}>
      <FpsMeter paused={carPreviewOpen || settingsOpen || !pageVisible} />
      <RallyErrorBoundary>
        {raceCanvas}
      </RallyErrorBoundary>

      <div className="rally-topbar">
        <div className="rally-brand">
          <LayoutItem name="car"><i style={{ background: driveConfig.color }}>{driveConfig.badge}</i></LayoutItem>
          <LayoutItem name="course"><span>{track.name}</span></LayoutItem>
        </div>
        {started && <div className="rally-status">
          <LayoutItem name="tracks"><button onClick={openTrackSelector}>地图选择</button></LayoutItem>
          {showTouch && <LayoutItem name="view"><button aria-label={`切换视角，当前为${cameraMode === 'cockpit' ? '车内' : '追尾'}`} onClick={toggleCameraMode}>切换视角</button></LayoutItem>}
          <LayoutItem name="garage"><button onClick={openPitGarage}>车辆管理</button></LayoutItem>
          <LayoutItem name="settings"><button className="settings-trigger" onClick={() => setSettingsOpen(true)}>控制设置</button></LayoutItem>
        </div>}
      </div>

      {((started && telemetry.pitLane) || (layoutEditing && selectedTouch==='pit')) && !carPreviewOpen && <LayoutItem name="pit"><button type="button" className={`pit-service-card ${telemetry.speed <= PIT_SERVICE.maxSpeedKmh ? 'is-ready' : ''}`} disabled={!layoutEditing && telemetry.speed > PIT_SERVICE.maxSpeedKmh} onClick={openPitGarage}>
        <span>检修站 · 已到达</span>
        <i className="pit-entry-icon">PIT</i>
        <strong>{telemetry.speed <= PIT_SERVICE.maxSpeedKmh ? '进入车辆中心' : `当前 ${telemetry.speed} km/h · 请减速至 30 以下`}</strong>
        <small>{telemetry.speed <= PIT_SERVICE.maxSpeedKmh ? '点击进入 · 或按 3' : '减速至 30 km/h 以下可进入'}</small>
      </button></LayoutItem>}

      {RESOURCE_SYSTEM_ENABLED && !carPreviewOpen && (fuelWarning || (layoutEditing && selectedTouch==='fuel')) && <LayoutItem name="fuel"><div className={`fuel-warning ${fuelLevel <= .1 ? 'is-critical' : ''}`}>{fuelWarning || '燃油不足 · 建议本圈进站'}</div></LayoutItem>}

      {carPreviewOpen && <CarShowroom
        snowStage={track.id === alpine.id}
        graphics={graphics}
        updateGraphics={updateGraphics}
        driveConfig={driveConfig}
        carSetup={carSetup}
        weather={effectiveWeather}
        onSetupChange={updateCarSetup}
        onSelectDriveConfig={selectDriveConfig}
        onResetSetup={() => setCarSetup(DEFAULT_CAR_SETUP)}
        tireWear={tireWearInit}
        onTireWearChange={setTireWearInit}
        fuel={fuelInit}
        onFuelChange={setFuelInit}
        strategyCompleted={strategyStop.completed}
        onStrategyAction={registerStrategyAction}
        onClose={() => setCarPreviewOpen(false)}
      />}

      {!started && !layoutEditing && (
        <div className={`race-launch phase-${launchPhase}`}>
          <div className="launch-copy">
            <span>{launchPhase === 'select' ? 'SELECT COURSE · 选择地图' : `${driveConfig.name} · READY TO RACE`}</span>
            <h2>{launchPhase === 'select' ? <>选择赛道，<br /><em>准备出发。</em></> : <>准备就绪，<br /><em>驶向起跑线。</em></>}</h2>
            <p>{launchPhase === 'select' ? '选择天气与时间，驾驶你选择的赛道。检修区提供加油、轮胎维护和车辆调校。' : `驶过起终点线开始计时，依次通过 ${track.checkpoints.length} 个检查点完成一圈。`}</p>
          </div>
          {launchPhase === 'select' ? (
            <section className="track-selector" aria-label="地图选择">
              <header><strong>选择赛道</strong></header>
              <div className="track-scroll">
                <CourseChoices activeId={selectedTrackId} trackRuntimes={trackRuntimes} pending={pickedTrack} applyTrack={applyTrack} onConfirm={confirmTrack}/>
                <section className="start-options" aria-label="发车设置">
                  <h3 className="vehicle-heading">选择车辆</h3>
                  <div className="launch-garage">
                    <div className="vehicle-cards" role="group" aria-label="车辆">
                      {Object.values(DRIVE_CONFIGS).map(config =>
                        <button type="button" key={config.id} className="vehicle-card" aria-pressed={config.id === driveConfigId}
                          onClick={() => selectDriveConfig(config.id)}>
                          <img src={config.portrait} alt="" width="400" height="220" />
                          <strong>{config.shortName}</strong>
                          <span>{config.caption}</span>
                        </button>)}
                    </div>
                    <div className="launch-spin" aria-label={driveConfig.name + ' · 360 度车辆预览'}>
                      <LaunchShowroom selectNow={showroomSelect} selected={driveConfigId} models={showroomModels} portrait={driveConfig.portrait}/>
                      <span className="showroom-orbit-hint">拖动旋转 360°</span>
                    </div>
                  </div>
                  {track.environmentControls && <EnvironmentControls timeId={timeId} weatherId={weatherId} onTimeChange={setTimeId} onWeatherChange={setWeatherId} compact />}
                </section>
              </div>
              <button className="confirm-track" onClick={confirmTrack}>驾驶此赛道 <span>→</span></button>
            </section>
          ) : (
            <div className="start-sequence" aria-live="polite">
              <small>{launchPhase === 'loading' ? 'LOADING CIRCUIT' : 'START SEQUENCE'}</small>
            <div className="start-lights" aria-label="发车信号灯">
              <i className={launchPhase === 'red' ? 'active red' : 'red'} />
              <i className={launchPhase === 'yellow' ? 'active yellow' : 'yellow'} />
              <i className={launchPhase === 'green' || launchPhase === 'go' ? 'active green' : 'green'} />
            </div>
            <strong className="go-signal">GO</strong>
            <div className="launch-status">{launchPhase === 'loading' ? '正在铺设赛道与障碍…' : launchPhase === 'red' ? '准备' : launchPhase === 'yellow' ? '引擎就绪' : launchPhase === 'green' ? '赛道开放' : '开始比赛'}</div>
            <div className="launch-controls"><span><kbd>{keyLabel(bindings.forward)}</kbd><b>前进</b></span><span><kbd>{keyLabel(bindings.back)}</kbd><b>刹车</b></span><span><kbd>滚轮</kbd><b>换档</b></span><span><kbd>{keyLabel(bindings.lookLeft)} / {keyLabel(bindings.lookRight)}</kbd><b>观察</b></span><span><kbd>{keyLabel(bindings.camera)}</kbd><b>视角</b></span><span><kbd>{keyLabel(bindings.drift)}</kbd><b>手刹</b></span></div>
            </div>
          )}
        </div>
      )}

      {(started || layoutEditing) && (
        <>
          <LayoutItem name="timer"><div className="mission" lang="en">
            <span className="lap-heading">CURRENT · LAP <i aria-hidden="true" />{String(lapNumber).padStart(2,'0')}</span>
            <strong aria-label="Current lap time">{telemetry.timing ? formatLapTime(telemetry.currentLap) : 'Cross line to start'}</strong>
            {telemetry.timing && Number.isFinite(telemetry.lapDelta) && <em className={telemetry.lapDelta <= 0 ? 'delta faster' : 'delta slower'}>{telemetry.lapDelta <= 0 ? 'Ahead' : 'Behind'} {formatDelta(telemetry.lapDelta)}</em>}
          </div></LayoutItem>
          <MiniMap telemetry={telemetry} track={track} rivals={rivals} />
          <LayoutItem name="laps"><div className="lap-history">
            <span>上圈<strong>{formatLapTime(telemetry.lastLap)}</strong></span>
            <span>最佳<strong>{formatLapTime(telemetry.bestLap)}</strong></span>
          </div></LayoutItem>
          {instrumentId==='D'?<LayoutItem name="speed"><div className={`speedometer ${telemetry.shifting ? 'shifting' : ''}`}>{instrumentStatus}<ClassicReadout motion={instrumentMotion} gear={gearLabel}/></div></LayoutItem>:
            <LayoutItem key={instrumentItem} name={instrumentItem}><div className="driving-instrument" aria-label={instrumentNames[instrumentId]}>
              {instrumentStatus}<DrivingInstrument styleId={instrumentId} {...gaugeData}/>
            </div></LayoutItem>}
          {instrumentId==='D' && RESOURCE_SYSTEM_ENABLED && (() => {
            const tireLife = 1 - (telemetry.tireWear || 0)
            const tirePct = Math.round(tireLife * 100)
            const fuelLevel = telemetry.fuel ?? 1
            const fuelPct = Math.round(fuelLevel * 100)
            return (
              <LayoutItem name="tires"><div className="car-status">
                <div className="car-status-item">
                  <span className="car-status-label">轮胎 <b>{TIRE_COMPOUNDS[telemetry.tireCompound]?.code || 'M'}</b></span>
                  <strong className="car-status-value">{tirePct}<i>%</i></strong>
                  <div className="car-status-bar"><em style={{ width: `${tirePct}%` }} /></div>
                </div>
                <div className="car-status-item">
                  <span className="car-status-label">油量</span>
                  <strong className="car-status-value">{fuelPct}<i>%</i></strong>
                  <div className="car-status-bar"><em style={{ width: `${fuelPct}%` }} /></div>
                </div>
              </div></LayoutItem>
            )
          })()}
          {showTouch&&<div className={`touch-controls ${layoutEditing ? 'is-editing' : ''}`} aria-label="触控驾驶">
            {Object.keys(DEFAULT_TOUCH_LAYOUT).map(name=><TouchButton key={name} name={name} label={touchLabels[name]} touch={touch}
              onActivate={name==='reset'?resetVehicle:name==='headlights'?toggleTouchLights:undefined} pressed={name==='headlights'?telemetry.headlights:undefined}/>)}
          </div>}
          {layoutEditing && <section className={`touch-editor ${editorAtTop?'dock-top':''}`} aria-label="触控布局编辑器">
            <header><strong>{showTouch?'触控布局':'驾驶界面布局'}</strong><button onClick={()=>setEditorAtTop(!editorAtTop)}>{editorAtTop?'面板移到底部':'面板移到顶部'}</button><button className="done" onClick={()=>setLayoutEditing(false)}>完成</button></header>
            <select aria-label="选择布局项目" value={selectedTouch||''} onChange={e=>setSelectedTouch(e.target.value)}>
              <option value="" disabled>点选画面中的项目，或在此选择</option>
              {Object.entries(layoutNames).filter(([id])=>{
                if(id==='view'||id in DEFAULT_TOUCH_LAYOUT) return showTouch
                if(id.startsWith('instrument-')) return id===instrumentItem
                return instrumentId==='D'||(id!=='tires'&&id!=='speed')
              }).map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select>
            {selectedTouch && <div className="touch-editor-sliders">
              <label>大小 <b>{touchAppearance(touchLayout[selectedTouch]).size}%</b><input aria-label="项目大小" type="range" min="60" max="160" step="5" value={touchAppearance(touchLayout[selectedTouch]).size} onChange={e=>updateTouchPosition(selectedTouch,{size:Number(e.target.value)})}/></label>
              <label>不透明度 <b>{touchAppearance(touchLayout[selectedTouch]).opacity}%</b><input aria-label="项目不透明度" type="range" min="20" max="100" step="5" value={touchAppearance(touchLayout[selectedTouch]).opacity} onChange={e=>updateTouchPosition(selectedTouch,{opacity:Number(e.target.value)})}/></label>
            </div>}
            <footer><span>拖动改位置 · 自动保存</span>{selectedTouch&&<button onClick={()=>setTouchLayout(current=>applyTouchAppearance(current,selectedTouch))}>外观应用到全部</button>}<button onClick={()=>setTouchLayout(defaultLayout)}>恢复默认</button></footer>
          </section>}
        </>
      )}

      {settingsOpen && (
        <div className="control-settings-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false) }}>
          <section className="control-settings" role="dialog" aria-modal="true" aria-labelledby="control-settings-title">
            <button className="settings-close" aria-label="关闭控制设置" onClick={() => setSettingsOpen(false)}>×</button>
            <span className="settings-eyebrow">CONTROL SETUP</span>
            <h3 id="control-settings-title">控制设置</h3>
            <section className="mobile-layout-setting instrument-settings" aria-label="驾驶仪表">
              <div><label htmlFor="instrument-style"><strong>驾驶仪表</strong></label>
                <select id="instrument-style" value={instrumentId} onChange={e=>{setInstrumentId(e.target.value);localStorage.setItem('gm-rally-instrument',e.target.value)}}>
                  {Object.entries(instrumentNames).map(([id,label])=><option key={id} value={id}>{id} · {label}</option>)}
                </select>
              </div>
              <button onClick={()=>{beginLayoutEditing();setSelectedTouch(instrumentItem);setEditorAtTop(true)}}>调整仪表布局</button>
            </section>
            <section className="practice-settings" aria-label="刷圈设置">
              <header><small>PRACTICE</small><strong>刷圈设置</strong></header>
              {[{ key: 'randomWeather', title: '随机天气变化', detail: '每圈结束切换天气；关闭则保持手动选择。' }, { key: 'ghostEnabled', title: '个人最佳幽灵车', detail: '起点同步回放最佳圈；关闭仍保留纪录。' }].map(option => <div className="practice-option" key={option.key}><div><strong>{option.title}</strong><small>{option.detail}</small></div><button type="button" role="switch" aria-label={option.title} aria-checked={graphics[option.key]} className="maintenance-switch" onClick={() => updateGraphics(option.key, !graphics[option.key])}><span>{graphics[option.key] ? '开启' : '关闭'}</span><i aria-hidden="true" /></button></div>)}
            </section>
            <p>默认自动换档。滚轮向上增档、向下降档；F 锁定当前档位，再按一次解除；数字 1 切换车灯，按住数字 2 鸣笛；Q 向左观察、E 向右观察，C 切换追尾与第一人称视角。</p>
            <section className="graphics-settings" aria-label="画面设置">
              <header><div><small>DISPLAY & PERFORMANCE</small><strong>画面设置</strong></div><em>{graphics.renderHeight}p · {effectiveDpr.toFixed(2)}× · {displayRefreshRate}Hz</em></header>
              <div className="graphics-grid">
                <label><span>画面精度</span><select value={graphics.renderHeight} onChange={(event) => updateGraphics('renderHeight', Number(event.target.value))}>{RENDER_HEIGHT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                <label><span>渲染距离</span><select value={graphics.renderDistance} onChange={(event) => updateGraphics('renderDistance', Number(event.target.value))}>{RENDER_DISTANCE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                <label className="fov-setting"><span>视野范围 <b>{graphics.fieldOfView}°</b></span><input type="range" min="40" max="74" step="1" value={graphics.fieldOfView} onChange={(event) => updateGraphics('fieldOfView', Number(event.target.value))} /><small>近距离 40°　·　均衡 48°　·　广角 74°</small></label>
                <label className="fov-setting"><span>摄像机反馈 <b>{graphics.cameraFeedback}%</b></span><input aria-label="摄像机反馈" type="range" min="50" max="200" step="5" value={graphics.cameraFeedback} onChange={(event) => updateGraphics('cameraFeedback', Number(event.target.value))} /><small>50% 稳定　·　100% 车型基准　·　200% 极强动态</small></label>
                <label className="fov-setting"><span>车辆不透明度 <b>{graphics.vehicleOpacity}%</b></span><input aria-label="车辆不透明度" type="range" min="10" max="100" step="1" value={graphics.vehicleOpacity} onChange={(event) => updateGraphics('vehicleOpacity', Number(event.target.value))} /><small>三款车共用　·　10% 最淡　·　100% 原貌</small></label>
                <label className="fov-setting"><span>车辆音量 <b>{graphics.vehicleVolume}%</b></span><input type="range" min="0" max="100" step="5" value={graphics.vehicleVolume} onChange={(event) => updateGraphics('vehicleVolume', Number(event.target.value))} /><small>0% 静音　·　65% 默认　·　100% 最大</small></label>
                <label className="adaptive-setting"><input type="checkbox" checked={graphics.adaptiveQuality} onChange={(event) => updateGraphics('adaptiveQuality', event.target.checked)} /><span><b>允许动态降低精度</b><small>默认开启。持续掉帧时逐步降低 3D 渲染精度，最低为起始比例的 60%；仪表和文字保持清晰。</small></span></label>
              </div>
              <p>1080p 为当前最高画面精度。120 / 144 FPS 需要对应刷新率的显示器与足够的 GPU 性能；浏览器不会突破屏幕的物理刷新上限。</p>
            </section>
            {track.environmentControls && <EnvironmentControls timeId={timeId} weatherId={weatherId} onTimeChange={setTimeId} onWeatherChange={setWeatherId} />}
            <div className="binding-grid">
              {Object.entries(CONTROL_NAMES).map(([action, label]) => (
                <div className="binding-row" key={action}><span>{label}</span><button className={capturing === action ? 'is-capturing' : ''} onClick={() => setCapturing(action)}>{capturing === action ? '请按键盘或鼠标…' : keyLabel(bindings[action])}</button></div>
              ))}
            </div>
            <button className="reset-bindings" onClick={() => { setBindings(DEFAULT_BINDINGS); setCapturing(null) }}>恢复默认键位</button>
            <div className="mobile-layout-setting">
              <div><strong>{showTouch?'触控布局':'驾驶界面布局'}</strong><span>{showTouch?'调整驾驶按钮、仪表和提示':'调整仪表和提示'}的位置、大小与不透明度</span></div>
              <button onClick={beginLayoutEditing}>{showTouch?'编辑触控按钮':'编辑界面布局'}</button>
            </div>
            <small>设置只保存在当前设备，不会影响其他访客。</small>
          </section>
        </div>
      )}

      <div className="world-credit">CLOSED CIRCUIT · GRIP MODEL V2</div>
    </section>
    </LayoutContext.Provider>
  )
}

const rallyMount = document.getElementById('rally-root')
const rallyRoot = rallyMount.__rallyRoot || createRoot(rallyMount)
rallyMount.__rallyRoot = rallyRoot
rallyRoot.render(<RallyGame />)
