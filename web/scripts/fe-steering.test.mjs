import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createFeSteerHold, stepFeSteerHold, createFeLineSteering, stepFeLineSteering } from '../dist/fe-steering.js'
import { createRunner, configs } from './brake-runtime-harness.mjs'
import { shanghaiCurve, SHANGHAI_TURNS } from '../dist/shanghai-track.js'

test('FE base steering is 1.0 without changing the requested brake and sustained-input settings', () => {
  const tuning = configs.fe_redline.tuning
  assert.equal(tuning.normalTurnScale, 1)
  assert.equal(tuning.brakeDeceleration, 26.4)
  assert.equal(tuning.brakeSteerBoost, 2.4)
  assert.equal(tuning.brakeTurnBaseScale, 1.1)
  assert.equal(tuning.brakeYawLimitScale, 2.2)
  assert.equal(stepFeSteerHold({ direction: 1, seconds: .8 }, 1, 1 / 60).gain, 1.12)
})

test('FE base stays independent of fully applied brake steering while partial pressure blends continuously', () => {
  const tuning = configs.fe_redline.tuning
  for (const brakePedal of [0, .5, 1]) {
    const input = { speed: 30, steer: .35, braking: brakePedal > 0, brakePedal,
      delta: 1 / 60, tuning }
    const a = stepFeLineSteering(createFeLineSteering(), input)
    const b = stepFeLineSteering(createFeLineSteering(), { ...input, tuning: { ...tuning, normalTurnScale: 1.1 } })
    if (brakePedal === 1) assert.equal(a.curvature, b.curvature)
    else assert.ok(a.curvature < b.curvature)
  }
})

test('FE low-speed rack fits tight Shanghai turns when coasting, without needing continuous braking', () => {
  for (const entry of [35, 50, 60]) {
    const runner = createRunner({ speedKmh: entry, abs: .75 })
    let sample
    for (let i = 0; i < 48; i++) sample = runner.step({ steering: 1, brake: false })
    const radius = sample.speedKmh / 3.6 / sample.yaw
    assert.ok(radius < 10, `${entry}: coasting radius ${radius}m`)
    assert.ok(radius > 5.5, 'no spinning on a sub-car-length radius')
    assert.ok(sample.angle < .025 && sample.speedKmh > entry * .8)
    assert.equal(sample.brakes.front.brakeTorque, 0)
    assert.equal(sample.brakes.rear.brakeTorque, 0)
  }
})

test('FE brake/coast/throttle request is continuous, and retained turn is not retained hydraulic braking', () => {
  const tuning = configs.fe_redline.tuning
  let state = createFeLineSteering(), prior
  for (let i = 0; i < 40; i++) {
    prior = stepFeLineSteering(state, { speed: 60 / 3.6, steer: 1, braking: true, brakePedal: 1, delta: 1 / 60, tuning })
    state = prior.state
  }
  const apex = prior.curvature
  for (let i = 0; i < 60; i++) {
    const next = stepFeLineSteering(state, { speed: 60 / 3.6, steer: 1, throttle: i >= 6, delta: 1 / 60, tuning })
    assert.ok(Math.abs(next.curvature - prior.curvature) < apex * .022, 'pedal edges cannot jump the line')
    if (i === 5) assert.ok(next.curvature > apex * .9, 'short coast keeps the entry line')
    if (i === 17) assert.ok(next.curvature > apex * .8, 'early throttle retains most of the turn')
    state = next.state; prior = next
  }
  assert.ok(prior.curvature < apex * .9 && prior.curvature > apex * .65, 'sustained power widens progressively, not zero steering')
  const run = createRunner({ speedKmh: 90, abs: .75 })
  for (let i = 0; i < 30; i++) run.step({ steering: .8 })
  for (let i = 0; i < 24; i++) {
    const sample = run.step({ steering: .8, brake: false, gas: i >= 6 })
    assert.equal(sample.brakes.front.brakeTorque, 0)
    assert.equal(sample.brakes.rear.brakeTorque, 0)
    assert.ok(sample.angle < .035 && sample.yaw > .5)
  }
})

test('FE rack/pedal state is frame-rate stable, mirrored and returns zero yaw at rest', () => {
  const tuning = configs.fe_redline.tuning, samples = []
  for (const fps of [30, 60, 120, 240]) {
    let state = createFeLineSteering(), result
    for (let i = 0; i < fps; i++) {
      result = stepFeLineSteering(state, { speed: 18, steer: .7, braking: i < fps / 2,
        brakePedal: i < fps / 2 ? 1 : 0, throttle: i >= fps / 2, delta: 1 / fps, tuning })
      state = result.state
    }
    samples.push(result.curvature)
  }
  assert.ok(Math.max(...samples) - Math.min(...samples) < 1e-10)
  const state = { brakeTurn: .7, throttleLoad: .2 }, options = { speed: 14, steer: .8, delta: .02, tuning }
  const left = stepFeLineSteering(state, options), right = stepFeLineSteering(state, { ...options, steer: -.8 })
  assert.equal(left.curvature, -right.curvature)
  assert.equal(stepFeLineSteering(state, { ...options, speed: 0 }).targetYaw, 0)
  assert.ok(Math.abs(left.rackAngle) <= .48)
  const source = readFileSync(new URL('../dist/rally.jsx', import.meta.url), 'utf8')
  assert.ok(source.includes('feLineSteering.current = createFeLineSteering()'))
})

test('AE86/Rally never execute the FE rack controller and retain their own input responses', () => {
  for (const model of ['ae86', 'delta_loose']) {
    const a = createRunner({ model, speedKmh: 100 })
    const b = createRunner({ model, speedKmh: 100, helpers: { stepFeLineSteering: () => { throw new Error('FE steering leaked to another car') } } })
    for (let i = 0; i < 80; i++) {
      const input = { steering: i < 40 ? .5 : -.2, brake: i < 30, gas: i >= 35, handbrake: i >= 60 }
      assert.deepEqual(a.step(input), b.step(input))
    }
  }
})

test('FE sustained steering is unchanged for .5 seconds, smooth to .8 seconds and capped at twelve percent', () => {
  for (const fps of [30, 60, 120, 240]) {
    let state = createFeSteerHold(), last = 1
    for (let i = 1; i <= fps * 2; i++) {
      state = stepFeSteerHold(state, 1, 1 / fps)
      if (i <= fps * .5) assert.ok(Math.abs(state.gain - 1) < 1e-10)
      if (i >= fps * .8) assert.ok(Math.abs(state.gain - 1.12) < 1e-10)
      assert.ok(state.gain >= last && state.gain <= 1.12)
      assert.ok(state.gain - last < .022, 'no step at the .5s threshold')
      last = state.gain
    }
  }
  const middle = stepFeSteerHold({ direction: 1, seconds: .64 }, 1, .01)
  assert.ok(Math.abs(middle.gain - 1.06) < 1e-10)
})

test('release, countersteer, pause and other vehicle/handbrake paths cannot keep a charged turn', () => {
  const charged = { direction: 1, seconds: .8, gain: 1.12 }
  assert.deepEqual(stepFeSteerHold(charged, 0, .016), createFeSteerHold())
  assert.equal(stepFeSteerHold(charged, -1, .016).gain, 1)
  assert.deepEqual(stepFeSteerHold(charged, 1, .016, false), createFeSteerHold())
  assert.equal(stepFeSteerHold(charged, 1, NaN).seconds, .8)
  const source = readFileSync(new URL('../dist/rally.jsx', import.meta.url), 'utf8')
  assert.ok(source.includes("stepFeSteerHold(feSteerHold.current, rawSteer, delta, driveConfig.model === 'fe' && !drifting)"))
  assert.match(source, /if \(!active\) \{\s*wasActive\.current = false\s*feSteerHold\.current = createFeSteerHold\(\)/)
  assert.ok(source.includes('steerState.current = 0\n    feSteerHold.current = createFeSteerHold()'))
})

function turnRadius(number) {
  const curve = shanghaiCurve(), turn = SHANGHAI_TURNS.find(t => t.number === number)
  const length = curve.getLength()
  let t = 0, best = Infinity
  for (let i = 0; i < 6000; i++) {
    const p = curve.getPointAt(i / 6000), d = Math.hypot(p.x - turn.x, p.z - turn.z)
    if (d < best) { best = d; t = i / 6000 }
  }
  const a = curve.getPointAt((t - 3 / length + 1) % 1), b = curve.getPointAt(t), c = curve.getPointAt((t + 3 / length) % 1)
  const cross = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x))
  return a.distanceTo(b) * b.distanceTo(c) * c.distanceTo(a) / (2 * cross)
}

test('FE brake-line calibration is checked against Shanghai corner geometry, not just a wide high-speed circle', () => {
  // Flat-road controller/geometry checks, not a claim that 180 km/h is a
  // suitable apex speed for an 8m hairpin or that an entire lap was driven.
  for (const [entry, seconds, turn] of [[100, .3, 1], [80, .8, 3]]) {
    const runner = createRunner({ speedKmh: entry, abs: .75 })
    let sample
    for (let i = 0; i < seconds * 60; i++) sample = runner.step({ steering: 1 })
    const radius = sample.speedKmh / 3.6 / sample.yaw
    assert.ok(radius <= turnRadius(turn), `${entry} entry: ${radius}m must fit T${turn}`)
    assert.ok(sample.angle < .035 && sample.speedKmh > 30)
  }
})

test('FE normal short-input turn is reduced while brake turn and the hold ramp are actually connected', () => {
  const current = createRunner({ speedKmh: 90 })
  const old = createRunner({ speedKmh: 90, helpers: { stepFeSteerHold: () => ({ gain: 1 }) } })
  old.scope.tuning = { ...old.scope.tuning, normalTurnScale: 1.2, highSpeedSteerLoss: .38, maxYawRateLow: 1.65, maxYawRateHigh: 1.55 }
  let a, b
  for (let i = 0; i < 18; i++) {
    a = current.step({ steering: .35, brake: false })
    b = old.step({ steering: .35, brake: false })
  }
  assert.ok(a.yaw < b.yaw * .95, 'short base turn must actually become milder')
  const held = createRunner({ speedKmh: 90 }), unheld = createRunner({ speedKmh: 90, helpers: { stepFeSteerHold: () => ({ gain: 1 }) } })
  for (let i = 0; i < 54; i++) {
    a = held.step({ steering: .25, brake: false })
    b = unheld.step({ steering: .25, brake: false })
    if (i === 23) assert.equal(a.yaw, b.yaw)
  }
  assert.ok(a.yaw > b.yaw * 1.08 && a.yaw < b.yaw * 1.14)
})
