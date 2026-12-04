import test from 'node:test'
import assert from 'node:assert/strict'
import { createWheelBrakeState, getWheelBrakeProfile, stepWheelBrakes } from '../dist/wheel-braking.js'
import { stepBrakeCornering } from '../dist/brake-cornering.js'
import { stepFeBrakeGuidance } from '../dist/fe-brake-guidance.js'

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const lerp = (a, b, t) => a + (b - a) * t
const profile = getWheelBrakeProfile('fe')

// A closed velocity/rotation loop, not independent wheel and cornering tests.
// Re-expression into next-frame body axes mirrors the chassis integration.
function run({ speedKmh = 180, steer = 1, abs = 1, force = 1, bias = .6,
  fps = 60, seconds = 1.6, releaseAt = Infinity, angularDamping = 0 } = {}) {
  const dt = 1 / fps
  let speed = speedKmh / 3.6, lateralSpeed = 0, yawRate = 0, pedal = 0, lockBlend = 0
  let wheelState = createWheelBrakeState(speed, 'fe')
  let peakSideslip = 0, peakYaw = 0, locks = 0, minPressure = 1, peakBlend = 0
  let result, wheel, lastStep, maxForceOverrun = 0
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    const braking = i * dt < releaseAt
    if (speed < .5 && braking) break
    const currentSpeed = Math.hypot(speed, lateralSpeed)
    pedal = lerp(pedal, braking ? 1 : 0, 1 - Math.exp(-dt * (braking ? 6.5 : 10.5)))
    const demand = braking ? 22 * force * pedal * (.55 + .45 * clamp(currentSpeed * 3.6 / 110, 0, 1)) : 0
    // Represent a modest throttle after release without taking ownership of
    // the actual game's engine/gearbox/controller in this isolated module test.
    if (!braking) speed += 2 * dt
    const requestedYaw = steer * 1.24
    const steeringAngle = Math.atan(profile.wheelbase * requestedYaw / Math.max(2.5, Math.abs(speed)))
    wheel = stepWheelBrakes(wheelState, {
      speed, lateralSpeed, yawRate, steeringAngle, delta: dt, model: 'fe',
      requestedDeceleration: demand, grip: 1.05, bias, absStrength: abs, braking,
      lateralDemand: clamp(Math.abs(speed * yawRate) / (profile.peakMu * 9.81 * 1.05), 0, .8),
    })
    wheelState = wheel.state
    speed = wheel.speed
    const inputs = { speed, lateralSpeed, yawRate, normalTargetYaw: requestedYaw, delta: dt,
      profile, front: wheel.front, rear: wheel.rear }
    const rolling = stepFeBrakeGuidance(inputs)
    const lockTarget = Math.abs(speed) > 2.2 ? clamp((Math.max(wheel.front.slip, wheel.rear.slip) - .18) / .44, 0, 1) : 0
    lockBlend = lerp(lockBlend, lockTarget, 1 - Math.exp(-dt * (lockTarget > lockBlend ? 24 : 12)))
    const sliding = stepBrakeCornering(inputs)
    result = {
      speed: lerp(rolling.speed, sliding.speed, lockBlend),
      lateralSpeed: lerp(rolling.lateralSpeed, sliding.lateralSpeed, lockBlend),
      yawRate: lerp(rolling.yawRate, sliding.yawRate, lockBlend),
      headingDelta: lerp(rolling.headingDelta, sliding.headingDelta, lockBlend),
    }
    yawRate = result.yawRate / (1 + angularDamping * dt)
    const angle = angularDamping ? yawRate * dt : result.headingDelta
    const c = Math.cos(angle), s = Math.sin(angle)
    speed = result.speed * c - result.lateralSpeed * s
    lateralSpeed = result.speed * s + result.lateralSpeed * c
    const sideAngle = Math.abs(Math.atan2(lateralSpeed, Math.abs(speed)))
    if (Math.hypot(speed, lateralSpeed) > 5) peakSideslip = Math.max(peakSideslip, sideAngle)
    peakYaw = Math.max(peakYaw, Math.abs(yawRate))
    if (wheel.front.locked || wheel.rear.locked) locks++
    minPressure = Math.min(minPressure, wheel.front.pressure, wheel.rear.pressure)
    peakBlend = Math.max(peakBlend, lockBlend)
    const frontOverrun = Math.abs(rolling.frontForce - wheel.front.slidingLateralForce) - rolling.frontBudget
    const rearOverrun = Math.abs(rolling.rearForce - wheel.rear.slidingLateralForce) - rolling.rearBudget
    if (wheel.front.slidingWeight === 0 && wheel.rear.slidingWeight === 0) maxForceOverrun = Math.max(maxForceOverrun, frontOverrun, rearOverrun)
    lastStep = rolling
  }
  return { speed, lateralSpeed, yawRate, peakSideslip, peakYaw, locks, minPressure, peakBlend,
    result, wheel, lastStep, maxForceOverrun }
}

test('FE normal ABS braking turns without turning the car into a sideways drift', () => {
  for (const speedKmh of [100, 140, 180, 200]) for (const steer of [.2, .5, 1]) {
    const result = run({ speedKmh, steer, seconds: 1.2 })
    assert.equal(result.locks, 0, `${speedKmh} / ${steer}: normal ABS cannot lock`)
    assert.ok(result.peakSideslip < .13, `${speedKmh} / ${steer}: sideslip ${result.peakSideslip}`)
    assert.ok(result.peakYaw > .08, 'guidance must still turn, not only clamp all yaw to zero')
    assert.ok(result.maxForceOverrun < 1e-6, 'all steering support comes from real remaining axle budgets')
  }
})

test('release into throttle and existing chassis angular damping remain controlled', () => {
  for (const angularDamping of [0, 4.5]) {
    const result = run({ speedKmh: 180, releaseAt: .7, seconds: 1.2, angularDamping })
    assert.ok(result.peakSideslip < .15, `release sideslip ${result.peakSideslip}`)
    assert.ok(Number.isFinite(result.speed) && result.speed > 0)
    assert.equal(result.locks, 0)
  }
})

test('guidance cannot hide genuine ABS-off over-braking and axle instability', () => {
  const assisted = run({ speedKmh: 180, abs: 1, force: 1.4, steer: .5, seconds: 1.2 })
  const rearLocked = run({ speedKmh: 180, abs: 0, force: 1.4, bias: .45, steer: .5, seconds: 1.2 })
  assert.equal(assisted.locks, 0)
  assert.ok(rearLocked.locks > 10)
  assert.ok(rearLocked.peakBlend > .9)
  assert.ok(rearLocked.peakSideslip > assisted.peakSideslip + .08)
})

test('combined wheel/cornering closed loop is consistent across frame rates', () => {
  const reference = run({ fps: 240, steer: .5, seconds: 1.2 })
  for (const fps of [30, 60, 120]) {
    const result = run({ fps, steer: .5, seconds: 1.2 })
    assert.ok(Math.abs(result.speed - reference.speed) < .7, `speed at ${fps} Hz`)
    assert.ok(Math.abs(result.yawRate - reference.yawRate) < .09, `yaw at ${fps} Hz`)
    assert.ok(Math.abs(result.peakSideslip - reference.peakSideslip) < .04, `sideslip at ${fps} Hz`)
  }
})

test('zero delta, exact straight stop, sign symmetry, force and energy budget', () => {
  const axle = { frictionCapacity: 8000, availableLateralForce: 5000 }
  const input = { speed: 40, lateralSpeed: 0, yawRate: 0, normalTargetYaw: .7,
    delta: .1, profile, front: axle, rear: axle }
  const before = JSON.stringify(input)
  const left = stepFeBrakeGuidance(input)
  const right = stepFeBrakeGuidance({ ...input, normalTargetYaw: -.7 })
  assert.equal(JSON.stringify(input), before)
  assert.ok(Math.abs(left.yawRate + right.yawRate) < 1e-9)
  assert.ok(Math.abs(left.lateralSpeed + right.lateralSpeed) < 1e-9)
  assert.ok(left.finalEnergy <= left.initialEnergy + 1e-7)
  assert.ok(Math.abs(left.frontForce) <= 5000 + 1e-7 && Math.abs(left.rearForce) <= 5000 + 1e-7)
  assert.ok(left.yawRate > 0 && left.lateralSpeed < 0)
  const straight = stepFeBrakeGuidance({ ...input, normalTargetYaw: 0 })
  assert.equal(straight.speed, 40)
  assert.equal(straight.lateralSpeed, 0)
  assert.equal(straight.yawRate, 0)
  const paused = stepFeBrakeGuidance({ ...input, delta: 0 })
  assert.equal(paused.speed, input.speed)
  assert.equal(paused.yawRate, input.yawRate)
})
