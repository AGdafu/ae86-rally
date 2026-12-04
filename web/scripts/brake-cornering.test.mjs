import test from 'node:test'
import assert from 'node:assert/strict'
import { stepBrakeCornering } from '../dist/brake-cornering.js'
import { createWheelBrakeState, getWheelBrakeProfile, stepWheelBrakes } from '../dist/wheel-braking.js'

const profile = getWheelBrakeProfile('fe')
const front = { normalLoad: 5000, mu: 2, frictionCapacity: 10000, availableLateralForce: 10000 }
const rear = { normalLoad: 4000, mu: 2, frictionCapacity: 8000, availableLateralForce: 8000 }
const frontLocked = { ...front, availableLateralForce: front.frictionCapacity * .025 }
const rearLocked = { ...rear, availableLateralForce: rear.frictionCapacity * .025 }

// Rapier changes orientation after receiving velocity in the call-start frame.
// Re-express that unchanged world velocity in the newly rotated car frame here.
function run({ fps = 60, seconds = .5, speed = 35, lateralSpeed = 0, yawRate = .45,
  normalTargetYaw = .6, frontTyre = front, rearTyre = rear } = {}) {
  let state = { speed, lateralSpeed, yawRate }
  let result
  for (let frame = 0; frame < Math.round(fps * seconds); frame++) {
    result = stepBrakeCornering({ ...state, normalTargetYaw, delta: 1 / fps, profile, front: frontTyre, rear: rearTyre })
    const c = Math.cos(result.headingDelta), s = Math.sin(result.headingDelta)
    state = {
      speed: result.speed * c - result.lateralSpeed * s,
      lateralSpeed: result.speed * s + result.lateralSpeed * c,
      yawRate: result.yawRate,
    }
  }
  return { ...state, result }
}

test('straight braking cannot invent sideslip or yaw even with unequal locked axles', () => {
  for (const [frontTyre, rearTyre] of [[frontLocked, rear], [front, rearLocked], [frontLocked, rearLocked]]) {
    const result = run({ yawRate: 0, normalTargetYaw: 0, frontTyre, rearTyre })
    assert.equal(result.lateralSpeed, 0)
    assert.equal(result.yawRate, 0)
    assert.equal(result.speed, 35)
  }
})

test('left/right corner forces and yaw have physically mirrored signs', () => {
  const left = stepBrakeCornering({ speed: 35, normalTargetYaw: .6, delta: 1 / 60, profile, front, rear })
  const right = stepBrakeCornering({ speed: 35, normalTargetYaw: -.6, delta: 1 / 60, profile, front, rear })
  assert.ok(left.frontForce < 0 && left.yawRate > 0 && left.lateralSpeed < 0)
  assert.ok(Math.abs(left.yawRate + right.yawRate) < 1e-10)
  assert.ok(Math.abs(left.lateralSpeed + right.lateralSpeed) < 1e-10)
  assert.ok(Math.abs(left.speed - right.speed) < 1e-10)
  assert.ok(left.speed < 35, 'steered tyre force includes longitudinal drag, not free cornering energy')
})

test('front lock pushes wide while rear lock can amplify an existing corner', () => {
  const rolling = run()
  const pushed = run({ frontTyre: frontLocked })
  const loose = run({ rearTyre: rearLocked })
  assert.ok(pushed.yawRate < rolling.yawRate * .55,
    `front lock should lose turning: ${pushed.yawRate} vs rolling ${rolling.yawRate}`)
  assert.ok(loose.yawRate > rolling.yawRate * 1.25,
    `rear lock should remove rear stabilizing force: ${loose.yawRate} vs ${rolling.yawRate}`)
  assert.ok(Math.abs(loose.lateralSpeed) > Math.abs(rolling.lateralSpeed))
})

test('restoring rear rolling grip arrests lock-induced yaw rather than preserving an artificial kick', () => {
  const loose = run({ seconds: .35, rearTyre: rearLocked })
  const recovered = run({ ...loose, seconds: .5, normalTargetYaw: 0 })
  const stillLocked = run({ ...loose, seconds: .5, normalTargetYaw: 0, rearTyre: rearLocked })
  assert.ok(Math.abs(recovered.yawRate) < Math.abs(stillLocked.yawRate) * .6)
})

test('cornering substeps give consistent results across render frame rates', () => {
  const reference = run({ fps: 240, rearTyre: rearLocked })
  for (const fps of [30, 60, 120]) {
    const result = run({ fps, rearTyre: rearLocked })
    assert.ok(Math.abs(result.yawRate - reference.yawRate) < .015, `yaw at ${fps} Hz`)
    assert.ok(Math.abs(result.lateralSpeed - reference.lateralSpeed) < .08, `lateral at ${fps} Hz`)
    assert.ok(Math.abs(result.speed - reference.speed) < .08, `speed at ${fps} Hz`)
  }
})

test('force budgets, non-increasing energy, pause and immutable inputs', () => {
  const input = { speed: 35, lateralSpeed: 4, yawRate: .75, normalTargetYaw: .6, delta: .1, profile, front: frontLocked, rear }
  const before = JSON.stringify(input)
  const result = stepBrakeCornering(input)
  assert.equal(JSON.stringify(input), before)
  assert.ok(result.finalEnergy <= result.initialEnergy + 1e-7)
  assert.ok(Math.abs(result.frontForce) <= frontLocked.availableLateralForce + 1e-7)
  assert.ok(Math.abs(result.rearForce) <= rear.availableLateralForce + 1e-7)
  const paused = stepBrakeCornering({ ...input, delta: 0 })
  assert.equal(paused.speed, input.speed)
  assert.equal(paused.lateralSpeed, input.lateralSpeed)
  assert.equal(paused.yawRate, input.yawRate)
  for (const speed of [0, .1, 1, -1, -20]) {
    const low = stepBrakeCornering({ ...input, speed })
    assert.ok(Number.isFinite(low.speed) && Number.isFinite(low.lateralSpeed) && Number.isFinite(low.yawRate))
    assert.ok(low.finalEnergy <= low.initialEnergy + 1e-7)
  }
})

test('fully locked contact patches still dissipate sideways motion with zero rolling-force allowance', () => {
  const state = createWheelBrakeState(40, 'fe')
  state.front.angularSpeed = state.rear.angularSpeed = 0
  const wheel = stepWheelBrakes(state, { speed: 40, lateralSpeed: 12, delta: 1 / 60,
    model: 'fe', requestedDeceleration: 30.8, absStrength: 0 })
  assert.equal(wheel.front.remainingCorneringForce, 0)
  assert.equal(wheel.rear.remainingCorneringForce, 0)
  const result = stepBrakeCornering({ speed: wheel.speed, lateralSpeed: 12, yawRate: 0,
    normalTargetYaw: 0, delta: 1 / 60, profile, front: wheel.front, rear: wheel.rear })
  assert.ok(result.frontForce < 0 && result.rearForce < 0, 'apply actual body-right sliding Fy, not a vanished rolling budget')
  assert.ok(result.lateralSpeed < 12)
  assert.ok(result.finalEnergy < result.initialEnergy)
  assert.ok(Math.abs(result.speed - wheel.speed) < .02, 'do not deduct sliding Fx a second time')
})

test('released locked wheels regain cornering capacity and remove real side slip progressively', () => {
  let speed = 35, lateralSpeed = 10, yawRate = .2
  let state = createWheelBrakeState(speed, 'fe')
  state.front.angularSpeed = state.rear.angularSpeed = 0
  const initialSideAngle = Math.atan2(lateralSpeed, speed)
  let firstSideAngle = 0, lastWheel
  // A large established slide needs real time/distance to shed momentum; it
  // must not be declared recovered merely because the wheel has spun back up.
  for (let i = 0; i < 180; i++) {
    const wheel = stepWheelBrakes(state, { speed, lateralSpeed, yawRate, steeringAngle: 0,
      delta: 1 / 60, model: 'fe', braking: false })
    state = wheel.state
    const result = stepBrakeCornering({ speed: wheel.speed, lateralSpeed, yawRate,
      normalTargetYaw: 0, delta: 1 / 60, profile, front: wheel.front, rear: wheel.rear })
    const c = Math.cos(result.headingDelta), s = Math.sin(result.headingDelta)
    speed = result.speed * c - result.lateralSpeed * s
    lateralSpeed = result.speed * s + result.lateralSpeed * c
    yawRate = result.yawRate
    if (i === 0) firstSideAngle = Math.abs(Math.atan2(lateralSpeed, speed))
    lastWheel = wheel
  }
  assert.ok(firstSideAngle > initialSideAngle * .7, 'release is not an instant velocity snap to the nose')
  assert.ok(Math.abs(Math.atan2(lateralSpeed, speed)) < initialSideAngle * .35)
  assert.ok(lastWheel.front.slip < .01 && lastWheel.rear.slip < .01)
  assert.ok(Math.hypot(speed, lateralSpeed) < Math.hypot(35, 10), 'recovery pays sliding energy rather than free long drift')
})
