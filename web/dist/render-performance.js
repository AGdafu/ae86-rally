import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// A 540p selection should produce 540 drawing-buffer rows even on a tall display.
export function racePixelRatio(renderHeight, viewportHeight, devicePixelRatio) {
  return Math.min(2, devicePixelRatio, renderHeight / viewportHeight)
}

// RAF timestamps refer to display refreshes, independently of when JS gets CPU time.
export function stepDisplayFrame(previous, now, step) {
  // Keep foreground hitches in game time. Bound catch-up after an OS suspension.
  const elapsed = previous == null ? 0 : Math.max(0, Math.min(1, (now - previous) / 1000))
  // Rapier accumulates its own 60 Hz steps and accepts up to 0.5 s per
  // update. Ordinary late frames only need one scene/camera update.
  const count = Math.max(1, Math.ceil(elapsed / .5))
  for (let i = 0; i < count; i++) step(elapsed / count, i === count - 1)
}

// A shader compile alone does not upload the vertex buffers and textures
// that first become visible when the player turns around a corner.
export function warmTrackGeometry(renderer, scene, camera, alternateLods = false) {
  // Draw behind the loading screen using the game framebuffer. Three uses a
  // different color-space shader for ordinary offscreen render targets.
  const viewport = renderer.getViewport(new THREE.Vector4())
  const ghost = scene.getObjectByName('LapGhost')
  const ghostVisible = ghost?.visible
  if (ghost) ghost.visible = true
  // Near-field LODs are normally invisible at the grid. Drawing one instance
  // registers each full static matrix buffer without drawing the entire crop.
  const instanceTiles = [], lodMeshes = []
  scene.traverse(object => {
    if (alternateLods && object.userData.warmLods) {
      lodMeshes.push([object, object.geometry])
      const [near, far] = object.userData.warmLods
      object.geometry = object.geometry === near ? far : near
    }
    if (!object.userData.warmInstanceBuffer) return
    instanceTiles.push([object, object.visible, object.count])
    object.visible = true
    object.count = 1
  })
  const culled = []
  scene.traverseVisible(object => {
    if (object.frustumCulled && (object.isMesh || object.isLine || object.isPoints || object.isSprite)) {
      culled.push(object)
      object.frustumCulled = false
    }
  })
  try {
    renderer.setViewport(0, 0, 32, 32)
    renderer.shadowMap.needsUpdate = true
    renderer.render(scene, camera)
  } finally {
    for (const [object, geometry] of lodMeshes) object.geometry = geometry
    renderer.setViewport(viewport)
    if (ghost) ghost.visible = ghostVisible
    for (const object of culled) object.frustumCulled = true
    for (const [tile, visible, count] of instanceTiles) {
      tile.visible = visible
      tile.count = count
    }
  }
}

// Keep the original grid vertices, normals and triangle edges. Giving each
// patch its own index and bounds lets the camera cull terrain behind the car.
export function partitionTerrain(source, size = 80) {
  const positions = source.getAttribute('position')
  const indices = source.getIndex().array
  const tiles = new Map()
  const point = new THREE.Vector3()
  for (let i = 0; i < indices.length; i += 3) {
    const first = indices[i]
    const key = Math.floor(positions.getX(first) / size) + ',' + Math.floor(positions.getZ(first) / size)
    let tile = tiles.get(key)
    if (!tile) {
      tile = { indices: [], bounds: new THREE.Box3() }
      tiles.set(key, tile)
    }
    for (let j = i; j < i + 3; j++) {
      tile.indices.push(indices[j])
      tile.bounds.expandByPoint(point.fromBufferAttribute(positions, indices[j]))
    }
  }
  return Array.from(tiles.values(), ({indices, bounds}) => {
    const geometry = new THREE.BufferGeometry()
    for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute)
    geometry.setIndex(indices)
    geometry.boundingBox = bounds
    geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere())
    return geometry
  })
}

// Static scenery only, AFTER colliders/surface data have been extracted. Keep
// modest spatial cells so batching does not disable useful frustum culling.
export function batchStaticScene(root, cellSize = 32) {
  root.updateMatrixWorld(true)
  const inverse = root.matrixWorld.clone().invert()
  const groups = new Map(), signatures = new Map()
  const center = new THREE.Vector3()
  root.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh || Array.isArray(mesh.material)) return
    const material = mesh.material, geometry = mesh.geometry
    if (!material || material.transparent || geometry.morphAttributes.position) return
    // Preserve road identity/material lookup and custom gravel shaders.
    if (/road|asfalto|cemento|Plane_Material0?06/i.test(mesh.name)) return
    if (material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return
    if (!signatures.has(material)) {
      const json = material.toJSON()
      delete json.uuid; delete json.name; delete json.metadata
      signatures.set(material, JSON.stringify(json))
    }
    geometry.computeBoundingBox()
    geometry.boundingBox.getCenter(center).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse)
    const attributes = Object.entries(geometry.attributes).map(([k, v]) => `${k}:${v.itemSize}:${v.normalized}`).sort().join(',')
    const key = `${Math.floor(center.x / cellSize)},${Math.floor(center.z / cellSize)}:${mesh.castShadow}:${mesh.receiveShadow}:${Boolean(geometry.index)}:${attributes}:${signatures.get(material)}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(mesh)
  })
  const batches = [], originals = [], matrixModes = []
  let savedDraws = 0
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue
    const geometries = meshes.map(mesh => mesh.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld)))
    const geometry = mergeGeometries(geometries, false)
    geometries.forEach(g => g.dispose())
    if (!geometry) continue
    geometry.computeBoundingBox(); geometry.computeBoundingSphere()
    const batch = new THREE.Mesh(geometry, meshes[0].material)
    batch.name = 'Static scenery batch'
    batch.castShadow = meshes[0].castShadow
    batch.receiveShadow = meshes[0].receiveShadow
    meshes.forEach(mesh => { originals.push(mesh); mesh.visible = false })
    root.add(batch)
    batches.push(batch)
    savedDraws += meshes.length - 1
  }
  root.traverse(object => { matrixModes.push([object, object.matrixAutoUpdate]); object.updateMatrix(); object.matrixAutoUpdate = false })
  // The root still receives its track transform from React.
  root.matrixAutoUpdate = true
  return { batches, savedDraws, restore() {
    originals.forEach(mesh => { mesh.visible = true })
    matrixModes.forEach(([object, value]) => { object.matrixAutoUpdate = value })
    batches.forEach(mesh => { root.remove(mesh); mesh.geometry.dispose() })
  } }
}
