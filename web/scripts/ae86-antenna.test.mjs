import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { createAE86Whip } from '../dist/ae86-antenna-rod.js'

test('AE86 whip stays seated, continuous and 40 cm long when turning or braking', () => {
  const { geometry, bend } = createAE86Whip(.4)
  const { position } = geometry.attributes
  const original = position.array.slice()
  for (const [pitch, roll] of [[.52, .43], [-.4, -.48], [.21, -.33], [0, 0]]) {
    bend(pitch, roll)
    const centers = []
    for (let ring = 0; ring <= 8; ring++) {
      const a = new Vector3().fromBufferAttribute(position, ring * 9)
      const b = new Vector3().fromBufferAttribute(position, ring * 9 + 4)
      const seam = new Vector3().fromBufferAttribute(position, ring * 9 + 8)
      assert.ok(a.distanceTo(seam) < 1e-7)
      centers.push(a.add(b).multiplyScalar(.5))
    }
    assert.ok(centers[8].length() < 1e-7)
    const segments = centers.slice(1).map((center, i) => center.clone().sub(centers[i]))
    assert.ok(Math.abs(segments.reduce((sum, v) => sum + v.length(), 0) - .4) < .0002)
    for (let i = 1; i < segments.length; i++) assert.ok(segments[i - 1].angleTo(segments[i]) < .09)
  }
  assert.deepEqual(position.array, original)
  geometry.dispose()
})
