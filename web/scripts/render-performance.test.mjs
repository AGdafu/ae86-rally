import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { batchStaticScene, partitionTerrain, racePixelRatio, stepDisplayFrame, warmTrackGeometry } from '../dist/render-performance.js'

test('prewarming uploads hidden close-field instance buffers and restores their LOD', () => {
  const scene = new THREE.Scene()
  const tile = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 24)
  tile.userData.warmInstanceBuffer = true
  tile.visible = false
  scene.add(tile)
  const renderer = {
    getViewport: viewport => viewport.set(0, 0, 800, 600),
    setViewport() {},
    shadowMap: {},
    render() {
      assert.equal(tile.visible, true)
      assert.equal(tile.count, 1)
      assert.equal(tile.frustumCulled, false)
    },
  }
  warmTrackGeometry(renderer, scene, new THREE.PerspectiveCamera())
  assert.equal(tile.visible, false)
  assert.equal(tile.count, 24)
  assert.equal(tile.frustumCulled, true)
})

test('the loading draw visits both LOD buffers and restores the active mesh', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
  const near = new THREE.BoxGeometry(), far = new THREE.PlaneGeometry()
  const mesh = new THREE.Mesh(far, new THREE.MeshBasicMaterial())
  mesh.userData.warmLods = [near, far]
  scene.add(mesh)
  const drawn = []
  const renderer = {
    getViewport: viewport => viewport.set(0, 0, 1920, 1080),
    setViewport() {},
    shadowMap: {},
    render() { drawn.push(mesh.geometry) },
  }
  warmTrackGeometry(renderer, scene, camera)
  warmTrackGeometry(renderer, scene, camera, true)
  assert.deepEqual(drawn, [far, near])
  assert.equal(mesh.geometry, far)
  mesh.geometry = near
  renderer.render = () => { assert.equal(mesh.geometry, far); throw Error('interrupted draw') }
  assert.throws(() => warmTrackGeometry(renderer, scene, camera, true), /interrupted draw/)
  assert.equal(mesh.geometry, near)
})

test('a late display frame advances the scene once within the Rapier catch-up limit', () => {
  for (const hz of [60, 144, 240]) {
    let previous = null, elapsed = 0, renders = 0
    let sceneUpdates = 0
    for (const timestamp of [0, 1000 / hz, 2000 / hz, 2000 / hz + 85, 2000 / hz + 565, 2000 / hz + 1315]) {
      stepDisplayFrame(previous, timestamp, (dt, present) => {
        assert.ok(dt >= 0 && dt <= .5)
        sceneUpdates++
        elapsed += dt
        renders += Number(present)
      })
      previous = timestamp
    }
    assert.equal(renders, 6)
    assert.equal(sceneUpdates, 7, 'only the 750 ms gap requires a second update')
    assert.ok(Math.abs(elapsed * 1000 - previous) < 1e-7)
  }
})

test('static batching preserves bounds, triangles and hidden objects', () => {
  const scene = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({ color: 'green' })
  for (let i = 0; i < 8; i++) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), material.clone())
    mesh.position.set(i * 2, 1, 0)
    scene.add(mesh)
  }
  const hidden = new THREE.Mesh(new THREE.BoxGeometry(), material)
  hidden.visible = false
  hidden.position.y = 1
  scene.add(hidden)
  const before = new THREE.Box3().setFromObject(scene)
  const result = batchStaticScene(scene)
  assert.equal(result.savedDraws, 7)
  assert.equal(result.batches.length, 1)
  assert.equal(result.batches[0].geometry.index.count, 8 * 36)
  const after = new THREE.Box3().setFromObject(result.batches[0])
  assert.ok(before.min.distanceTo(after.min) < 1e-6)
  assert.ok(before.max.distanceTo(after.max) < 1e-6)
  assert.equal(hidden.visible, false)
  result.restore()
  assert.equal(scene.children.length, 9)
  assert.equal(scene.children[0].visible, true)
  assert.equal(hidden.visible, false)
})

test('batching respects parent transforms and material differences', () => {
  const root = new THREE.Group()
  root.position.set(24, 0, -5)
  root.scale.set(1.35, 1, 1)
  const group = new THREE.Group()
  group.position.set(2, 3, 4)
  group.rotation.y = .6
  root.add(group)
  for (const color of ['red', 'red', 'blue', 'blue']) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({color}))
    group.add(mesh)
  }
  const before = new THREE.Box3().setFromObject(root)
  const result = batchStaticScene(root)
  assert.equal(result.batches.length, 2)
  root.updateMatrixWorld(true)
  const after = new THREE.Box3().setFromObject(result.batches[0])
  assert.ok(before.min.distanceTo(after.min) < 1e-5)
  assert.ok(before.max.distanceTo(after.max) < 1e-5)
})

test('resolution presets cap the actual buffer height on tall and high-density displays', () => {
  assert.equal(racePixelRatio(540, 1080, 1), .5)
  assert.equal(racePixelRatio(1080, 2160, 2), .5)
  assert.equal(racePixelRatio(1080, 720, 1), 1)
})

test('terrain patches retain every triangle, its vertex data and conservative bounds', () => {
  const source = new THREE.PlaneGeometry(400, 300, 12, 9).rotateX(-Math.PI / 2)
  const tiles = partitionTerrain(source)
  assert.ok(tiles.length > 1)
  function faces(indices) {
    const result = []
    for (let i = 0; i < indices.length; i += 3) result.push(indices.slice(i, i + 3).join(','))
    return result
  }
  assert.deepEqual(tiles.flatMap(tile => faces(tile.index.array)).sort(), faces(source.index.array).sort())
  for (const tile of tiles) {
    assert.equal(tile.attributes.normal, source.attributes.normal)
    for (const i of tile.index.array) {
      assert.ok(tile.boundingBox.containsPoint(new THREE.Vector3().fromBufferAttribute(tile.attributes.position, i)))
    }
    assert.ok(tile.boundingSphere.radius < 120)
  }
})
