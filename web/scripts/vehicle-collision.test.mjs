import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import RAPIER from '@dimforge/rapier3d-compat'

test('continuous vehicle collision survives browser-throttled physics steps without falling through the ground', async () => {
  const source = readFileSync(new URL('../dist/rally.jsx', import.meta.url), 'utf8')
  assert.match(source, /canSleep=\{false\} ccd>/, 'the live player body enables continuous collision')
  await RAPIER.init()
  for (const [halfWidth, halfHeight, halfLength, borderRadius, offset] of [
    [1.08, .28, 1.95, .12, .3], [1, .4, 1.8, .16, .4], [.8, .36, 1.78, .16, .4],
  ]) {
    const world = new RAPIER.World({ x: 0, y: -22, z: 0 })
    const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -.12, 0))
    world.createCollider(RAPIER.ColliderDesc.cuboid(50, .12, 50), ground)
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, .6, 0).setCcdEnabled(true))
    world.createCollider(RAPIER.ColliderDesc.roundCuboid(halfWidth, halfHeight, halfLength, borderRadius).setTranslation(0, offset, 0), body)
    for (const dt of [1 / 60, .5, .5, .5, 1 / 30, .5, 1 / 60]) {
      world.timestep = dt
      world.step()
      assert.ok(body.translation().y > -.1, 'car must not tunnel below the playable floor')
    }
    world.free()
  }
})
