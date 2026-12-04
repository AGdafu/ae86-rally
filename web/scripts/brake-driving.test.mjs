import test from 'node:test'
import assert from 'node:assert/strict'
import { createRunner, runtimeBlock } from './brake-runtime-harness.mjs'
import { createGearedRunner } from './gearing-runtime-harness.mjs'
import { readFileSync } from 'node:fs'
// Load the previous axle calibration independently: swapping only the profile
// getter would leave stepWheelBrakes using the new module-private profile.
const wheelSource = readFileSync(new URL('../dist/wheel-braking.js', import.meta.url), 'utf8')
assert.ok(wheelSource.includes('lateralMuScale: 1.45'))
const previousWheels = await import(`data:text/javascript;base64,${Buffer.from(
  wheelSource.replace('lateralMuScale: 1.45', 'lateralMuScale: 1')).toString('base64')}`)

test('production FE foot braking follows a line across circuit speeds without erasing real ABS-off lock', () => {
  for (const speedKmh of [100, 180, 220]) for (const steering of [.25, .5, 1]) {
    const run = createRunner({ speedKmh })
    let peakAngle = 0, result
    for (let i = 0; i < 75; i++) {
      result = run.step({ steering })
      peakAngle = Math.max(peakAngle, result.angle)
      assert.equal(result.brakes.front.locked || result.brakes.rear.locked, false)
    }
    assert.ok(peakAngle < .055, `${speedKmh}/${steering}: ${peakAngle} rad sideslip`)
    assert.ok(result.speedKmh < speedKmh * .78)
    assert.ok(result.yaw > .08, 'grip constraint must retain usable cornering')
  }
  const locked = createRunner({ speedKmh: 120, force: 1.4, abs: 0, bias: .45 })
  let locks = 0, side = 0
  for (let i = 0; i < 36; i++) {
    const result = locked.step({ steering: .6 })
    locks += +result.brakes.rear.locked
    side = Math.max(side, result.angle)
  }
  assert.ok(locks > 10 && side > .08, 'FE guidance cannot override actual locked tyres')
})

test('AE86 and Rally low-ABS rear lock supports brake entry, throttle continuation, and countersteer recovery', () => {
  for (const model of ['ae86', 'delta_loose']) {
    const results = []
    for (const abs of [0, 1]) {
      const run = createGearedRunner({ model, initialGear: 4, abs, force: 1.4, bias: .45, speedKmh: 120 })
      let result, locks = 0
      for (let i = 0; i < 36; i++) {
        result = run.step({ steering: .6, brake: true, gas: false })
        locks += +result.brakes.rear.locked
      }
      const entryAngle = result.angle
      const entrySpeed = result.speedKmh
      for (let i = 0; i < 24; i++) result = run.step({ steering: .1, brake: false, gas: true })
      const carriedAngle = result.angle
      // AE86 now has finite wheel force instead of huge exponential catch-up
      // torque. Use the real automatic downshift and judge speed retention
      // relative to entry; do not require the old artificial acceleration.
      assert.ok(result.speedKmh > entrySpeed * .85, 'continued slide retains usable travel speed')
      assert.ok(result.speedKmh > 70)
      assert.ok(result.brakes.rear.slip < .12, 'released wheels are rolling again')
      for (let i = 0; i < 36; i++) result = run.step({ steering: -.15, brake: false, gas: true })
      results.push({ locks, entryAngle, carriedAngle, recoveredAngle: result.angle })
    }
    assert.ok(results[0].locks > 15)
    assert.equal(results[1].locks, 0)
    assert.ok(results[0].carriedAngle > .18 && results[0].carriedAngle > results[1].carriedAngle * 3,
      `${model}: real lock history must remain controllable after pedal release`)
    assert.ok(results[0].recoveredAngle < results[0].entryAngle * .45,
      `${model}: countersteering must recover the car rather than preserve a permanent drift`)
  }
})

test('FE line controller leaves straight power delivery and handbrake control unchanged', () => {
  const withoutGuidance = runtimeBlock.replace('if (feBrakeGuidanceAmount.current > .001 && Math.abs(nextForward) > .35)', 'if (false)')
  for (const input of [{ brake: false, gas: true, steering: 0 }, { brake: false, steering: 0 }, { brake: false, gas: true, steering: .4, handbrake: true }]) {
    const current = createRunner(), reference = createRunner({ code: withoutGuidance })
    for (let i = 0; i < 60; i++) {
      const a = current.step(input), b = reference.step(input)
      assert.equal(a.speedKmh, b.speedKmh)
      assert.equal(a.lateralSpeed, b.lateralSpeed)
      assert.equal(a.yaw, b.yaw)
    }
  }
})

test('complete production braking stays comparable at 30 through 240 fps', () => {
  const samples = [30, 60, 120, 240].map(fps => {
    const run = createRunner({ fps })
    let result
    for (let i = 0; i < fps * 1.5; i++) result = run.step({ steering: .5 })
    return result
  })
  for (const result of samples) {
    assert.ok(Math.abs(result.speedKmh - samples.at(-1).speedKmh) < 3.2)
    assert.ok(Math.abs(result.yaw - samples.at(-1).yaw) / Math.max(1, Math.abs(samples.at(-1).yaw)) < .03)
    assert.ok(result.angle < .02)
  }
})

test('FE can take a useful high-speed line under braking, coast and throttle rather than merely having nonzero yaw', () => {
  for (const abs of [.75, 1]) for (const mode of ['brake', 'coast', 'gas']) {
    const run = createRunner({ speedKmh: 180, abs })
    let result
    for (let i = 0; i < 36; i++) {
      result = run.step({ steering: 1, brake: mode === 'brake', gas: mode === 'gas' })
      assert.ok(result.angle < .035, `${mode}: wheel-supported line must not become a drift`)
      if (i >= 17) {
        const radius = result.speedKmh / 3.6 / Math.max(.001, Math.abs(result.yaw))
        assert.ok(radius < 80, `${mode}: unusably wide high-speed radius ${radius}`)
      }
    }
    assert.ok(result.speedKmh > 110, 'ordinary high-speed bends must not require stopping first')
  }
})

test('FE trail brake release and early exit throttle retain curvature and smoothly restore speed', () => {
  const run = createRunner({ speedKmh: 180, abs: .75 })
  let result
  for (let i = 0; i < 42; i++) result = run.step({ steering: .8 })
  const apexSpeed = result.speedKmh
  for (let i = 0; i < 60; i++) {
    result = run.step({ steering: .55, brake: false, gas: i >= 8 })
    assert.ok(result.angle < .045, 'switching pedals must not create sudden side slip')
    assert.ok(result.yaw > .25, 'applying throttle before fully straightening must retain turning')
  }
  assert.ok(result.speedKmh > apexSpeed, 'exit throttle accelerates while still following the line')
})

test('FE high-speed brake steering materially tightens the v180 line with real axle grip', () => {
  for (const speedKmh of [140, 180, 220]) for (const abs of [.75, 1]) {
    const current = createRunner({ speedKmh, abs })
    const previous = createRunner({ speedKmh, abs,
      code: runtimeBlock.replace("if (driveConfig.model === 'fe' && !drifting) {", 'if (false) {'), helpers: {
      getWheelBrakeProfile: previousWheels.getWheelBrakeProfile,
      stepWheelBrakes: previousWheels.stepWheelBrakes,
      stepFeSteerHold: () => ({ direction: 0, seconds: 0, gain: 1 }),
    } })
    const oldTuning = { ...previous.scope.tuning, brakeDeceleration: 22, normalTurnScale: 1.2, brakeTurnBaseScale: 1.2,
      brakeSteerBoost: 1.85, highSpeedSteerLoss: .38,
      maxYawRateLow: 1.65, maxYawRateHigh: 1.55, brakeYawLimitScale: 1.25 }
    previous.scope.tuning = oldTuning
    previous.scope.driveConfig = { ...previous.scope.driveConfig, tuning: oldTuning }
    for (let i = 0; i < 60; i++) {
      const a = current.step({ steering: 1 }), b = previous.step({ steering: 1 })
      assert.ok(a.angle < .035, 'tighter requested line must stay rolling, not sideways')
      assert.equal(a.brakes.front.locked || a.brakes.rear.locked, false)
      if ([17, 35].includes(i)) {
        const radius = a.speedKmh / 3.6 / a.yaw
        const oldRadius = b.speedKmh / 3.6 / b.yaw
        assert.ok(radius < oldRadius * .82,
          `${speedKmh}/${abs}: radius ${radius} must improve on ${oldRadius}`)
      }
    }
  }
})
