import test from 'node:test'
import assert from 'node:assert/strict'
import {createWheelBrakeState, stepWheelBrakes, getWheelBrakeProfile, wheelAxleLoads} from '../dist/wheel-braking.js'

function run({speed = 60, fps = 60, seconds = 12, ...options} = {}) {
  let state = createWheelBrakeState(speed, options.model || 'fe')
  let distance = 0, time = 0, energy = 0, lockedFrames = 0, pulses = 0
  let peakFrontSlip = 0, peakRearSlip = 0, minimumPressure = 1
  const samples = []
  for (let i = 0; i < fps * seconds && Math.abs(speed) > 0; i++) {
    const result = stepWheelBrakes(state, {
      speed, delta: 1 / fps, model: 'fe', requestedDeceleration: 22,
      absStrength: 0, ...options,
    })
    state = result.state
    distance += (Math.abs(speed) + Math.abs(result.speed)) * .5 / fps
    speed = result.speed
    time += 1 / fps
    energy += result.slipEnergy
    if (result.front.locked || result.rear.locked) lockedFrames++
    if (result.absActive) pulses++
    if (Math.abs(speed) > 5) {
      peakFrontSlip = Math.max(peakFrontSlip, result.front.slip)
      peakRearSlip = Math.max(peakRearSlip, result.rear.slip)
    }
    minimumPressure = Math.min(minimumPressure, result.front.pressure, result.rear.pressure)
    samples.push(result)
  }
  return {state, speed, distance, time, energy, lockedFrames, pulses, peakFrontSlip, peakRearSlip, minimumPressure, samples}
}

test('brake demand acts on separate wheel inertias: normal FE brakes roll; excessive torque locks', () => {
  const rolling = run({requestedDeceleration: 22})
  const locked = run({requestedDeceleration: 55})
  const regulated = run({requestedDeceleration: 55, absStrength: 1})
  assert.equal(rolling.lockedFrames, 0)
  assert.ok(rolling.peakFrontSlip < .15 && rolling.peakRearSlip < .15)
  assert.ok(locked.lockedFrames > 90)
  assert.equal(locked.peakFrontSlip, 1)
  assert.equal(locked.peakRearSlip, 1)
  assert.ok(locked.distance > regulated.distance * 1.1, 'same excessive torque stops less efficiently without ABS')
  assert.ok(locked.samples.some(s => s.front.angularSpeed === 0 && s.speed > 15))
  assert.ok(locked.samples.some(s => s.front.lateralAuthority < .08 && s.rear.lateralAuthority < .08))
  assert.ok(locked.energy > rolling.energy * 5, 'locked contact patches generate extra abrasion work')
})

test('ABS independently releases and rebuilds real axle pressure from measured slip', () => {
  const disabled = run({requestedDeceleration: 55, absStrength: 0})
  const enabled = run({requestedDeceleration: 55, absStrength: 1})
  assert.equal(disabled.pulses, 0)
  assert.equal(disabled.minimumPressure, 1)
  assert.equal(enabled.lockedFrames, 0)
  assert.ok(enabled.pulses > 5)
  assert.ok(enabled.minimumPressure < .85)
  assert.ok(enabled.samples.some((s, index) => index > 0 && s.front.pressure > enabled.samples[index - 1].front.pressure + .001))
  assert.ok(enabled.samples.some(s => Math.abs(s.front.pressure - s.rear.pressure) > .05))
  assert.ok(enabled.distance < disabled.distance * .85)
  assert.ok(enabled.peakFrontSlip < .3 && enabled.peakRearSlip < .3)
})

test('5% ABS has only limited hydraulic authority, not full emergency release', () => {
  for (const model of ['ae86', 'rally1', 'fe']) {
    const options = {model, speed: 35, seconds: 1, requestedDeceleration: model === 'fe' ? 55 : 22.4, bias: .45, grip: 1}
    const off = run({...options, absStrength: 0})
    const low = run({...options, absStrength: .05})
    const full = run({...options, absStrength: 1})
    assert.ok(low.minimumPressure >= .95 - 1e-12)
    assert.ok(low.lockedFrames > 45, `${model}: excessive torque must still lock with only 5% assistance`)
    assert.ok(Math.abs(low.speed - off.speed) < .1)
    assert.equal(full.lockedFrames, 0)
    assert.ok(full.minimumPressure < .5)
    assert.ok(low.pulses > 0, '5% is limited feedback, not silently treated as OFF')
  }
})

test('ABS strength bounds pressure release continuously and does not manufacture lock under gentle braking', () => {
  for (const absStrength of [.05, .25, .5, .75, 1]) {
    const hard = run({model: 'ae86', speed: 35, seconds: 1, requestedDeceleration: 22.4, bias: .45, absStrength})
    assert.ok(hard.minimumPressure >= 1 - absStrength - 1e-12)
    const gentle = run({model: 'ae86', speed: 35, seconds: 1, requestedDeceleration: 4, absStrength})
    assert.equal(gentle.lockedFrames, 0)
    assert.equal(gentle.pulses, 0)
    assert.equal(gentle.minimumPressure, 1)
  }
  let state = createWheelBrakeState(35, 'ae86'), speed = 35
  for (let i = 0; i < 20; i++) {
    const r = stepWheelBrakes(state, {speed, delta: 1 / 60, model: 'ae86', requestedDeceleration: 28, bias: .45, absStrength: 1})
    state = r.state; speed = r.speed
  }
  const low = stepWheelBrakes(state, {speed, delta: 1 / 60, model: 'ae86', requestedDeceleration: 28, bias: .45, absStrength: .05})
  assert.ok(low.front.pressure >= .95 && low.rear.pressure >= .95, 'changing settings cannot retain old full-ABS pressure relief')
})

test('weak ABS remains weak and stable across render frame rates', () => {
  const rows = [30, 60, 120, 240].map(fps => run({model: 'ae86', speed: 35, fps, seconds: 1, requestedDeceleration: 22.4, bias: .45, absStrength: .05}))
  assert.ok(Math.max(...rows.map(r => r.speed)) - Math.min(...rows.map(r => r.speed)) < .05)
  for (const row of rows) assert.ok(row.minimumPressure >= .95 - 1e-12)
})

test('front/rear torque split changes the axle that locks, rather than a body yaw multiplier', () => {
  const rearward = run({speed: 35, seconds: .8, grip: .8, requestedDeceleration: 24.2, bias: .45})
  const forward = run({speed: 35, seconds: .8, grip: .8, requestedDeceleration: 24.2, bias: .7})
  assert.ok(rearward.peakRearSlip > .95 && rearward.peakFrontSlip < .2)
  assert.ok(forward.peakFrontSlip > .95 && forward.peakRearSlip < .2)
  assert.ok(rearward.samples.at(-1).rear.availableLateralForce < rearward.samples.at(-1).front.availableLateralForce)
  assert.ok(forward.samples.at(-1).front.availableLateralForce < forward.samples.at(-1).rear.availableLateralForce)
  assert.ok(forward.samples.at(-1).front.normalLoad > getWheelBrakeProfile('fe').mass * 9.81 * .47, 'braking transfers load to front')
})

test('current FE asphalt/compound values and progressive pedal still expose rear lock without ABS as aero falls', () => {
  for (const grip of [1.05, 1.05 * 1.1]) {
    for (const absStrength of [0, 1]) {
      // Test the medium-speed mechanical-grip limit. At 216 km/h the new
      // circuit aero can legitimately carry this torque without locking.
      let speed = 35, state = createWheelBrakeState(speed, 'fe'), pedal = 0, lockedFrames = 0
      for (let i = 0; i < 120 && speed > 0; i++) {
        pedal += (1 - pedal) * 6.5 / 60
        const result = stepWheelBrakes(state, {
          speed, delta: 1 / 60, model: 'fe', requestedDeceleration: 22 * 1.4 * pedal,
          bias: .6, grip, absStrength,
        })
        state = result.state
        speed = result.speed
        if (result.rear.locked) lockedFrames++
      }
      if (absStrength === 0) assert.ok(lockedFrames > 20, 'sustained lock for at least one third second')
      else assert.equal(lockedFrames, 0)
    }
  }
})

test('surface/compound/wear grip lowers the lock threshold and lengthens grip-limited stopping', () => {
  const dry = run({speed: 35, requestedDeceleration: 18})
  const reducedGrip = run({speed: 35, requestedDeceleration: 18, grip: .58})
  assert.equal(dry.lockedFrames, 0)
  assert.ok(reducedGrip.lockedFrames > 40, 'reduced grip must sustain real lock, not just one transient frame')
  // Force all three cases into the grip-limited regime despite the stronger
  // aero, instead of comparing a torque-limited good tyre with ABS cases.
  const goodAbs = run({speed: 35, requestedDeceleration: 55, absStrength: 1, grip: 1})
  const wornAbs = run({speed: 35, requestedDeceleration: 55, absStrength: 1, grip: .72})
  const wetWornAbs = run({speed: 35, requestedDeceleration: 55, absStrength: 1, grip: .72 * .65})
  assert.ok(wornAbs.distance > goodAbs.distance * 1.2)
  assert.ok(wetWornAbs.distance > wornAbs.distance * 1.3)
  assert.equal(wetWornAbs.lockedFrames, 0)
})

test('releasing brakes spins locked wheels back up and preserves caller throttle/coast speed exactly', () => {
  const locked = run({speed: 40, seconds: .5, requestedDeceleration: 45})
  let state = locked.state, result
  assert.equal(state.front.angularSpeed, 0)
  for (let i = 0; i < 30; i++) {
    result = stepWheelBrakes(state, {speed: locked.speed, delta: 1 / 60, braking: false, model: 'fe'})
    state = result.state
    assert.equal(result.speed, locked.speed)
    assert.equal(result.absActive, false)
    assert.equal(result.slipEnergy, 0)
  }
  assert.ok(result.front.slip < .001 && result.rear.slip < .001)
  assert.ok(result.front.lateralAuthority > .99 && result.rear.lateralAuthority > .99)
})

test('FE aero supplies speed-squared axle load while brake transfer and other cars retain their own loads', () => {
  const fe = getWheelBrakeProfile('fe')
  const rest = wheelAxleLoads(fe, 0), fast = wheelAxleLoads(fe, 50), half = wheelAxleLoads(fe, 25)
  assert.ok(Math.abs((fast.total - rest.total) / (half.total - rest.total) - 4) < 1e-10)
  const braking = wheelAxleLoads(fe, 50, 20)
  assert.equal(braking.total, fast.total)
  assert.ok(braking.front > fast.front && braking.rear < fast.rear)
  for (const model of ['ae86', 'rally1']) {
    const p = getWheelBrakeProfile(model)
    assert.equal(wheelAxleLoads(p, 0).total, wheelAxleLoads(p, 60).total)
  }
})

test('friction ellipse accounts for simultaneous corner demand and never invents lateral force', () => {
  const straight = run({seconds: .75, requestedDeceleration: 22, absStrength: 1})
  const corner = run({seconds: .75, requestedDeceleration: 22, absStrength: 1, lateralDemand: .7})
  assert.ok(corner.speed > straight.speed)
  for (const result of corner.samples) for (const axle of [result.front, result.rear]) {
    assert.ok((axle.force / axle.frictionCapacity) ** 2
      + (axle.availableLateralForce / axle.lateralFrictionCapacity) ** 2 <= 1 + 1e-8)
    assert.ok(Number.isFinite(axle.angularSpeed) && axle.angularSpeed >= 0)
  }
  // The longitudinal module never injects random steering or lateral velocity.
  assert.equal('yaw' in corner.samples.at(-1), false)
  assert.equal('lateralVelocity' in corner.samples.at(-1), false)
})

test('substeps make ABS and wheel dynamics stable over 30/60/120/240 fps', () => {
  const stops = [30, 60, 120, 240].map(fps => run({fps, requestedDeceleration: 30.8, absStrength: 1}))
  assert.ok(Math.max(...stops.map(r => r.distance)) - Math.min(...stops.map(r => r.distance)) < .3)
  assert.ok(Math.max(...stops.map(r => r.time)) - Math.min(...stops.map(r => r.time)) < .04)
  for (const stop of stops) assert.equal(stop.speed, 0)
})

test('low-speed stopping, reverse sign, zero delta, and teleport reset are finite and non-mutating', () => {
  for (const model of ['ae86', 'rally1', 'fe']) {
    const stop = run({speed: 20 / 3.6, model, requestedDeceleration: 20, absStrength: 1})
    assert.equal(stop.speed, 0)
    assert.ok(stop.time < .55)
    for (const result of stop.samples) if (result.speed <= 2.2) assert.equal(result.absActive, false)
  }
  const initial = createWheelBrakeState(-20, 'fe')
  const before = structuredClone(initial)
  const result = stepWheelBrakes(initial, {speed: -20, delta: .1, requestedDeceleration: 22, model: 'fe'})
  assert.ok(result.speed < 0 && result.speed > -20)
  assert.deepEqual(initial, before)
  const paused = stepWheelBrakes(initial, {speed: -20, delta: 0, requestedDeceleration: 22, model: 'fe'})
  assert.equal(paused.speed, -20)
  assert.equal(paused.front.angularSpeed, initial.front.angularSpeed)
  const teleported = stepWheelBrakes(initial, {speed: 0, delta: 1 / 60, braking: false, model: 'fe'})
  assert.equal(teleported.speed, 0)
  assert.equal(teleported.front.angularSpeed, 0)
  for (const delta of [NaN, -1, Infinity]) {
    assert.equal(stepWheelBrakes(initial, {speed: -20, delta, model: 'fe'}).speed, -20)
  }
})

test('AE86/Rally rear-biased strong braking keeps real low-ABS lock and high-ABS recovery', () => {
  for (const [model, requestedDeceleration] of [['ae86', 22.4], ['rally1', 21.56]]) {
    const low = run({model, speed: 35, seconds: 1, requestedDeceleration, bias: .45, absStrength: 0})
    const high = run({model, speed: 35, seconds: 1, requestedDeceleration, bias: .45, absStrength: 1})
    assert.ok(low.samples.at(-1).rear.locked)
    assert.ok(low.peakFrontSlip < .15, 'front tyre can still supply steering while rear is locked')
    assert.equal(high.lockedFrames, 0)
    assert.ok(high.samples.at(-1).rear.remainingCorneringForce > 0)
    assert.ok(low.speed > high.speed, 'locking is not a special extra-deceleration multiplier')
    const slow = run({model, speed: 20 / 3.6, requestedDeceleration: 20, absStrength: 0})
    assert.equal(slow.speed, 0)
    assert.ok(slow.time < .55, 'low-speed stop does not develop a long tail')
  }
})

test('locked tyre friction follows contact sliding vector and shares one force budget', () => {
  const state = createWheelBrakeState(35, 'ae86')
  state.front.angularSpeed = 0
  state.rear.angularSpeed = 0
  state.loadDeceleration = 14
  const options = {speed: 35, delta: 0, requestedDeceleration: 22.4, model: 'ae86', absStrength: 0}
  const straight = stepWheelBrakes(state, options)
  const side = stepWheelBrakes(state, {...options, lateralSpeed: 12, yawRate: .3})
  const mirrored = stepWheelBrakes(state, {...options, lateralSpeed: -12, yawRate: -.3})
  const turnedLockedWheel = stepWheelBrakes(state, {...options, lateralSpeed: 12, yawRate: .3, steeringAngle: .3})
  assert.ok(Math.abs(turnedLockedWheel.front.slidingLateralForce - side.front.slidingLateralForce) < 1e-7,
    'a fully stopped contact patch slides against the same body vector regardless of wheel heading')
  for (const key of ['front', 'rear']) {
    const tyre = side[key]
    assert.equal(tyre.slidingWeight, 1)
    assert.ok(tyre.force < straight[key].force, 'some sliding friction acts sideways, not all along the nose')
    assert.ok(tyre.slidingLateralForce < 0)
    assert.equal(tyre.remainingCorneringForce, 0, 'cannot spend locked sliding friction twice')
    assert.ok(tyre.force ** 2 + (Math.abs(tyre.slidingLateralForce) + tyre.remainingCorneringForce) ** 2 <= tyre.frictionCapacity ** 2 + 1e-6)
    const contactPower = tyre.slidingForwardForce * tyre.contactForwardSpeed + tyre.slidingLateralForce * tyre.contactLateralSpeed
    assert.ok(contactPower < 0, 'actual sliding force only dissipates contact energy')
    assert.ok(tyre.slipWorkRate > straight[key].slipWorkRate)
    assert.ok(Math.abs(tyre.slidingLateralForce + mirrored[key].slidingLateralForce) < 1e-7)
    assert.ok(Math.abs(tyre.force - mirrored[key].force) < 1e-7)
  }
})

test('a nearly sideways stopped-wheel car still has lateral sliding friction, not a false complete stop', () => {
  const state = createWheelBrakeState(0, 'ae86')
  const side = stepWheelBrakes(state, {speed: 0, lateralSpeed: 8, requestedDeceleration: 20, delta: 1 / 60, model: 'ae86', absStrength: 0})
  assert.equal(side.speed, 0)
  for (const tyre of [side.front, side.rear]) {
    assert.equal(tyre.locked, true)
    assert.ok(tyre.slidingLateralForce < 0)
    assert.equal(tyre.slidingForwardForce, 0)
  }
  const parked = stepWheelBrakes(state, {speed: 0, requestedDeceleration: 20, delta: 1 / 60, model: 'ae86'})
  assert.equal(parked.front.locked, false)
  assert.equal(parked.front.slidingLateralForce, 0)
})

function vectorStop(fps) {
  const profile = getWheelBrakeProfile('ae86')
  let speed = 35, lateral = 8, yaw = .25, state = createWheelBrakeState(speed, 'ae86')
  let slipEnergy = 0
  const energy = () => .5 * profile.mass * (speed ** 2 + lateral ** 2) + .5 * profile.yawInertia * yaw ** 2
  for (let i = 0; i < fps; i++) {
    const before = energy()
    const q = stepWheelBrakes(state, {speed, lateralSpeed: lateral, yawRate: yaw, delta: 1 / fps,
      requestedDeceleration: 22.4, absStrength: 0, bias: .45, model: 'ae86'})
    state = q.state
    // Apply the advertised sliding body-right forces exactly once. Normal
    // cornering/steering is intentionally absent in this dissipative fixture.
    const lateralAfter = lateral + (q.front.slidingLateralForce + q.rear.slidingLateralForce) / profile.mass / fps
    const moment = -profile.frontAxleDistance * q.front.slidingLateralForce + profile.rearAxleDistance * q.rear.slidingLateralForce
    const previousYaw = yaw
    yaw += moment / profile.yawInertia / fps
    const turn = (previousYaw + yaw) * .5 / fps
    speed = q.speed * Math.cos(turn) - lateralAfter * Math.sin(turn)
    lateral = q.speed * Math.sin(turn) + lateralAfter * Math.cos(turn)
    assert.ok(energy() <= before + 1e-6, 'combined longitudinal/side/yaw sliding step cannot generate kinetic energy')
    slipEnergy += q.slipEnergy
  }
  return {speed, lateral, yaw, slipEnergy}
}

test('combined sliding force is dissipative and stable across render rates', () => {
  const reference = vectorStop(240)
  for (const fps of [30, 60, 120]) {
    const result = vectorStop(fps)
    assert.ok(Math.abs(result.speed - reference.speed) < .12)
    // This fixture applies one exported force sample per render frame; its
    // first-order chassis integration has <0.35 m/s lateral error at 30 Hz.
    // The actual cornering consumer substeps its own contact forces further.
    assert.ok(Math.abs(result.lateral - reference.lateral) < .35)
    assert.ok(Math.abs(result.yaw - reference.yaw) < .04)
    assert.ok(Math.abs(result.slipEnergy / reference.slipEnergy - 1) < .03)
  }
})

test('release with existing sideslip removes brake lock without changing externally supplied power speed', () => {
  const locked = run({model: 'ae86', speed: 35, seconds: 1, requestedDeceleration: 22.4,
    bias: .45, absStrength: 0, lateralSpeed: 8, yawRate: .3})
  let state = locked.state, result
  assert.ok(locked.samples.at(-1).rear.slidingWeight > .9)
  for (let i = 0; i < 30; i++) {
    const externallyAcceleratedSpeed = locked.speed + i * .01
    result = stepWheelBrakes(state, {speed: externallyAcceleratedSpeed, lateralSpeed: 8, yawRate: .3,
      delta: 1 / 60, braking: false, model: 'ae86'})
    state = result.state
    assert.equal(result.speed, externallyAcceleratedSpeed)
    assert.equal(result.slipEnergy, 0)
  }
  assert.ok(result.rear.slip < .01)
  assert.equal(result.rear.slidingWeight, 0)
  assert.equal(result.rear.slidingLateralForce, 0)
})
