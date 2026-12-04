import test from 'node:test'
import assert from 'node:assert/strict'
import { tireSmokeAmount, wheelEffectSurface } from '../dist/tire-effects.js'

test('wheel contact chooses powder, ice or rubber across the snow course boundaries', () => {
  const track = { id: 'alpine_snow', stageSurfaceAt: (x,z) => x > 4 ? 'grass' : z < 0 ? 'asphalt' : z < 10 ? 'gravel' : 'ice' }
  assert.equal(wheelEffectSurface(track,'grass',0,-1),'asphalt')
  assert.equal(wheelEffectSurface(track,'grass',0,9),'packedSnow')
  assert.equal(wheelEffectSurface(track,'grass',0,10),'ice')
  assert.equal(wheelEffectSurface(track,'gravel',5,10),'looseSnow')
  assert.equal(wheelEffectSurface({id:'fir_pass'},'gravel',0,10),'gravel')
})

const rolling = { surface: 'asphalt', speed: 150, forwardSpeed: 150 / 3.6, lateralSpeed: 0 }
test('rolling asphalt and ordinary ABS pulses do not produce drifting smoke', () => {
  assert.equal(tireSmokeAmount(rolling), 0)
  assert.equal(tireSmokeAmount({ ...rolling, slip: .2, lateralSpeed: 2 }), 0)
  assert.equal(tireSmokeAmount({ ...rolling, speed: 0, slip: 1 }), 0)
})
test('smoke follows actual axle lock or sideslip, while loose surfaces retain rolling dust', () => {
  assert.equal(tireSmokeAmount({ ...rolling, slip: 1 }), 1)
  assert.equal(tireSmokeAmount({ ...rolling, slip: .1 }), 0)
  assert.ok(tireSmokeAmount({ ...rolling, lateralSpeed: 12 }) > .5)
  assert.equal(tireSmokeAmount({ ...rolling, handbrake: 1, rear: false }), 0)
  assert.equal(tireSmokeAmount({ ...rolling, handbrake: 1, rear: true }), 1)
  assert.equal(tireSmokeAmount({ ...rolling, surface: 'gravel' }), 1)
})
