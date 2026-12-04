import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'

// Run the camera callback registered by RallyCar with a real Three scene
// graph. Project the chassis origin exactly as the renderer would.
const source = readFileSync(new URL('../dist/rally.jsx', import.meta.url), 'utf8')
const start = source.indexOf('useFrame((_,delta)=>', source.indexOf('function RallyCar('))
const end = source.indexOf('},.5)', start) + '},.5)'.length
function cameraHarness() {
  const body = new THREE.Group()
  const shell = new THREE.Group()
  body.add(shell)
  const camera = new THREE.PerspectiveCamera(62, 1.6, .1, 600)
  const vector = () => new THREE.Vector3()
  const scope = {
    THREE, camera, visualBody: { current: shell }, cameraMode: 'chase',
    driveConfig: { model: 'ae86' }, graphics: { fieldOfView: 62 },
    track: { groundAt: (x, z) => x * .03 - z * .05 },
    cameraGrade: { current: 0 }, snapView: { current: true },
    cameraFeedbackState: { current: 1 }, cameraLookState: { current: 0 },
    motionState: { current: { accel: 1, brake: 0 } },
    quaternion: new THREE.Quaternion(), forward: vector(), right: vector(),
    camPosition: vector(), cameraForward: vector(), renderOrigin: vector(),
    previousOrigin: vector(), lookTarget: vector(), useFrame: callback => callback,
  }
  const update = new Function(...Object.keys(scope), 'return ' + source.slice(start, end))(...Object.values(scope))
  return { body, camera, update }
}

test('chase framing stays centered when steering reverses, including a late frame', () => {
  for (const hz of [30, 60, 144]) {
    const { body, camera, update } = cameraHarness()
    for (let frame = 0; frame < hz * 2; frame++) {
      const dt = frame === hz ? .085 : 1 / hz
      body.rotation.y += (frame < hz ? .9 : -.9) * dt
      body.translateZ(-22 * dt)
      body.position.y = body.position.x * .03 - body.position.z * .05
      update(null, dt)
      camera.updateMatrixWorld()
      const center = body.position.clone().project(camera)
      assert.ok(Math.abs(center.x) < 1e-6)
      assert.ok(center.z > -1 && center.z < 1)
    }
  }
})
