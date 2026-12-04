import React, { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import geometryFile from './assets/models/scp096-minecraft/scp096.geo.json'
import animationFile from './assets/models/scp096-minecraft/scp096.animation.json'

const TEXTURE_URL = new URL('./assets/models/scp096-minecraft/scp096.png', import.meta.url).href
const UNIT = 1 / 16
const RUN = animationFile.animations['animation.scpdy_scp096.angry_run']

const numeric = (value) => {
  if (typeof value === 'number') return value
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const vectorValue = (value) => {
  if (Array.isArray(value)) return value.map(numeric)
  if (value && typeof value === 'object') return vectorValue(value.post ?? value.pre ?? [0, 0, 0])
  return [0, 0, 0]
}

function sampleChannel(channel, time) {
  if (!channel || Array.isArray(channel)) return vectorValue(channel)
  const keys = Object.keys(channel).map(Number).filter(Number.isFinite).sort((a, b) => a - b)
  if (!keys.length) return [0, 0, 0]
  if (time <= keys[0]) return vectorValue(channel[keys[0]])
  if (time >= keys[keys.length - 1]) return vectorValue(channel[keys[keys.length - 1]])
  let index = 0
  while (index < keys.length - 1 && time > keys[index + 1]) index += 1
  const fromTime = keys[index]
  const toTime = keys[index + 1]
  const mix = THREE.MathUtils.clamp((time - fromTime) / Math.max(.0001, toTime - fromTime), 0, 1)
  const from = vectorValue(channel[fromTime])
  const to = vectorValue(channel[toTime])
  return from.map((value, axis) => THREE.MathUtils.lerp(value, to[axis] ?? 0, mix))
}

function setFaceUv(geometry, face, rect, width, height, mirror) {
  const [x, y, w, h] = rect
  const u0 = x / width
  const u1 = (x + w) / width
  const v0 = 1 - (y + h) / height
  const v1 = 1 - y / height
  const left = mirror ? u1 : u0
  const right = mirror ? u0 : u1
  const uv = geometry.attributes.uv
  const offset = face * 4
  uv.setXY(offset, left, v1)
  uv.setXY(offset + 1, right, v1)
  uv.setXY(offset + 2, left, v0)
  uv.setXY(offset + 3, right, v0)
}

function applyBedrockUv(geometry, uv, size, width, height, mirror = false) {
  if (!Array.isArray(uv)) return
  const [u, v] = uv
  const [dx, dy, dz] = size
  setFaceUv(geometry, 0, [u + dz + dx, v + dz, dz, dy], width, height, mirror)
  setFaceUv(geometry, 1, [u, v + dz, dz, dy], width, height, mirror)
  setFaceUv(geometry, 2, [u + dz, v, dx, dz], width, height, mirror)
  setFaceUv(geometry, 3, [u + dz + dx, v, dx, dz], width, height, mirror)
  setFaceUv(geometry, 4, [u + dz, v + dz, dx, dy], width, height, mirror)
  setFaceUv(geometry, 5, [u + dz * 2 + dx, v + dz, dx, dy], width, height, mirror)
  geometry.attributes.uv.needsUpdate = true
}

const rotationFromDegrees = ([x = 0, y = 0, z = 0]) => new THREE.Euler(
  THREE.MathUtils.degToRad(-numeric(x)),
  THREE.MathUtils.degToRad(-numeric(y)),
  THREE.MathUtils.degToRad(numeric(z)),
  'ZYX',
)

function buildModel(texture) {
  const description = geometryFile['minecraft:geometry'][0]
  const { texture_width: width, texture_height: height } = description.description
  const definitions = description.bones
  const root = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: .9, metalness: 0, alphaTest: .08, transparent: true })
  const groups = new Map()
  const pivots = new Map(definitions.map((bone) => [bone.name, new THREE.Vector3(...(bone.pivot ?? [0, 0, 0]))]))

  definitions.forEach((bone) => {
    const group = new THREE.Group()
    group.name = bone.name
    const pivot = pivots.get(bone.name)
    const parentPivot = bone.parent ? pivots.get(bone.parent) ?? new THREE.Vector3() : new THREE.Vector3()
    group.position.set((pivot.x - parentPivot.x) * UNIT, (pivot.y - parentPivot.y) * UNIT, -(pivot.z - parentPivot.z) * UNIT)
    if (bone.rotation) group.rotation.copy(rotationFromDegrees(bone.rotation))
    group.userData.basePosition = group.position.clone()
    group.userData.baseRotation = group.rotation.clone()
    if (bone.name === 'PaperBag') group.visible = false
    groups.set(bone.name, group)
  })

  definitions.forEach((bone) => {
    const group = groups.get(bone.name)
    const parent = bone.parent ? groups.get(bone.parent) : root
    parent.add(group)
    const bonePivot = pivots.get(bone.name)
    ;(bone.cubes ?? []).forEach((cube) => {
      const inflate = cube.inflate ?? 0
      const dimensions = cube.size.map((value) => Math.max(.01, value + inflate * 2))
      const geometry = new THREE.BoxGeometry(dimensions[0] * UNIT, dimensions[1] * UNIT, dimensions[2] * UNIT)
      applyBedrockUv(geometry, cube.uv, cube.size, width, height, cube.mirror)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      const center = new THREE.Vector3(
        cube.origin[0] + cube.size[0] / 2,
        cube.origin[1] + cube.size[1] / 2,
        cube.origin[2] + cube.size[2] / 2,
      )
      const cubePivot = new THREE.Vector3(...(cube.pivot ?? bone.pivot ?? [0, 0, 0]))
      if (cube.rotation) {
        const pivotGroup = new THREE.Group()
        pivotGroup.position.set((cubePivot.x - bonePivot.x) * UNIT, (cubePivot.y - bonePivot.y) * UNIT, -(cubePivot.z - bonePivot.z) * UNIT)
        pivotGroup.rotation.copy(rotationFromDegrees(cube.rotation))
        mesh.position.set((center.x - cubePivot.x) * UNIT, (center.y - cubePivot.y) * UNIT, -(center.z - cubePivot.z) * UNIT)
        pivotGroup.add(mesh)
        group.add(pivotGroup)
      } else {
        mesh.position.set((center.x - bonePivot.x) * UNIT, (center.y - bonePivot.y) * UNIT, -(center.z - bonePivot.z) * UNIT)
        group.add(mesh)
      }
    })
  })
  return { root, groups, material }
}

export default function MinecraftScp096({ scale = 1.12, animated = true }) {
  const texture = useTexture(TEXTURE_URL)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.NearestMipmapNearestFilter
  texture.flipY = false
  texture.needsUpdate = true
  const model = useMemo(() => buildModel(texture), [texture])

  useEffect(() => () => {
    model.root.traverse((object) => object.geometry?.dispose())
    model.material.dispose()
  }, [model])

  useFrame((state) => {
    if (!animated) return
    const time = (state.clock.elapsedTime * 1.35) % RUN.animation_length
    for (const [name, group] of model.groups) {
      const basePosition = group.userData.basePosition
      const baseRotation = group.userData.baseRotation
      group.position.copy(basePosition)
      group.rotation.copy(baseRotation)
      const channel = RUN.bones[name]
      if (!channel) continue
      if (channel.position) {
        const [x, y, z] = sampleChannel(channel.position, time)
        group.position.add(new THREE.Vector3(x * UNIT, y * UNIT, -z * UNIT))
      }
      if (channel.rotation) {
        const rotation = rotationFromDegrees(sampleChannel(channel.rotation, time))
        group.rotation.x += rotation.x
        group.rotation.y += rotation.y
        group.rotation.z += rotation.z
      }
    }
  })

  return <primitive object={model.root} scale={scale} rotation={[0, Math.PI, 0]} />
}
