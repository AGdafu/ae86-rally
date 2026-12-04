import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as THREE from 'three'
import {formulaBrakeVelocity, roadBrakeVelocity} from '../dist/road-braking.js'
import {createWheelBrakeState, stepWheelBrakes, getWheelBrakeProfile} from '../dist/wheel-braking.js'

const source = readFileSync(new URL('../dist/rally.jsx', import.meta.url), 'utf8')
const readObject = (start, end) => new Function(`return (${source.slice(source.indexOf(start) + start.length, source.indexOf(end)).trim()})`)()
const base = readObject('const AE86_BEGINNER_TUNING = ', '\n\nconst DRIVE_CONFIGS')
const configs = new Function('AE86_BEGINNER_TUNING', 'HEADLIGHT_PROFILES', `return (${source.slice(source.indexOf('const DRIVE_CONFIGS = ') + 22, source.indexOf('\nconst DEFAULT_CAR_SETUP')).trim()})`)(base, {halogen: {}, led: {}})
const start = source.indexOf('      // Keep the old pedal curve as a hydraulic TORQUE request')
const end = source.indexOf('      if ((braking && Math.abs(nextForward) < .18)', start)
assert.ok(start > 0 && end > start, 'locate actual frame-update brake integration')
const runtimeBrakeBlock = source.slice(start, end)
// Execute the actual production frame block rather than duplicating how the
// settings, weather, wear and wheel model are supposed to be wired together.
const executeRuntime = new Function('scope', `
  const {braking,currentForward,delta,tuning,carSetup,brakePedal,currentSpeedKmh,
    driveConfig,wheelBrakeState,wheelBrakeResult,effectiveSurfaceGrip,THREE,yawState,
    RESOURCE_SYSTEM_ENABLED,graphics,pitServiceActive,tireWear,tireCompound,
    formulaBrakeVelocity,roadBrakeVelocity,getWheelBrakeProfile,stepWheelBrakes,launchCharging,
    brakeLateralLoad,velocity,right,currentLateral,rigid,brakeSteeringAngle,drifting}=scope;
  let nextForward=scope.nextForward;
  ${runtimeBrakeBlock}
  return {nextForward,tireBrakes,brakeProfile};
`)

function scopeFor(overrides = {}) {
  const driveConfig = configs.fe_redline
  return {
    braking: true, drifting: false, currentForward: 60, nextForward: 60, delta: 1 / 60,
    tuning: driveConfig.tuning, carSetup: {brakeForce: 1.4, brakeBias: .6, absIntervention: 0},
    brakePedal: 1, currentSpeedKmh: 216, driveConfig,
    wheelBrakeState: {current: createWheelBrakeState(60, driveConfig.model)}, wheelBrakeResult: {current: null},
    effectiveSurfaceGrip: 1.05, THREE, yawState: {current: 0},
    brakeLateralLoad: {current: {valid: false, x: 0, z: 0, acceleration: 0}},
    velocity: {x: 0, y: 0, z: -60}, right: {x: 1, z: 0}, currentLateral: 0,
    rigid: {angvel: () => ({y: 0})}, brakeSteeringAngle: {current: 0},
    RESOURCE_SYSTEM_ENABLED: true, graphics: {tireConsumption: true}, pitServiceActive: false,
    tireWear: {current: .1}, tireCompound: {wearRate: .75},
    formulaBrakeVelocity, roadBrakeVelocity, getWheelBrakeProfile, stepWheelBrakes, launchCharging: false,
    ...overrides,
  }
}

test('runtime sends torque demand and grip separately, without duplicate weather/bias attenuation', () => {
  for (const [effectiveSurfaceGrip, brakeBias] of [[1.05, .6], [.5, .45], [.82, .7]]) {
    let actualInput
    const scope = scopeFor({effectiveSurfaceGrip, carSetup: {brakeForce: 1.4, brakeBias, absIntervention: .75},
      stepWheelBrakes: (state, input) => {actualInput = input; return stepWheelBrakes(state, input)}})
    executeRuntime(scope)
    assert.ok(Math.abs(actualInput.requestedDeceleration - 26.4 * 1.4) < 1e-8)
    assert.equal(actualInput.grip, effectiveSurfaceGrip)
    assert.equal(actualInput.bias, brakeBias)
    assert.equal(actualInput.absStrength, .75)
  }
  assert.equal(runtimeBrakeBlock.includes('weatherBraking'), false)
})

test('actual production FE rear-biased maximum force locks without ABS and recovers with ABS', () => {
  for (const absIntervention of [0, 1]) {
    const scope = scopeFor({currentForward: 35, currentSpeedKmh: 126,
      velocity: {x: 0, y: 0, z: -35}, effectiveSurfaceGrip: .8,
      wheelBrakeState: {current: createWheelBrakeState(35, 'fe')},
      carSetup: {brakeForce: 1.4, brakeBias: .45, absIntervention}})
    let locks = 0, pressureDrops = 0
    for (let i = 0; i < 160 && scope.currentForward > 0; i++) {
      scope.currentSpeedKmh = Math.abs(scope.currentForward) * 3.6
      const result = executeRuntime(scope)
      assert.equal(result.nextForward, result.tireBrakes.speed, 'chassis command uses tyre result, never old target speed')
      assert.equal(scope.wheelBrakeResult.current, result.tireBrakes)
      if (result.tireBrakes.rear.locked) locks++
      if (result.tireBrakes.rear.pressure < .95) pressureDrops++
      scope.currentForward = result.nextForward
    }
    if (absIntervention === 0) assert.ok(locks > 30)
    else {assert.equal(locks, 0); assert.ok(pressureDrops > 10)}
  }
})

test('runtime keeps external non-braking speed untouched while released wheels recover', () => {
  const scope = scopeFor({currentForward: 35, currentSpeedKmh: 126,
    velocity: {x: 0, y: 0, z: -35}, effectiveSurfaceGrip: .8,
    wheelBrakeState: {current: createWheelBrakeState(35, 'fe')},
    carSetup: {brakeForce: 1.4, brakeBias: .45, absIntervention: 0}})
  for (let i = 0; i < 160; i++) {
    const result = executeRuntime(scope)
    scope.currentForward = result.nextForward
    scope.currentSpeedKmh = scope.currentForward * 3.6
    if (result.tireBrakes.rear.locked) break
  }
  assert.ok(scope.wheelBrakeResult.current.rear.slip > .9)
  scope.braking = false
  scope.nextForward = scope.currentForward * .999
  for (let i = 0; i < 30; i++) {
    const result = executeRuntime(scope)
    assert.equal(result.nextForward, scope.nextForward)
  }
  assert.ok(scope.wheelBrakeResult.current.rear.slip < .001)
})

test('actual slip work affects wear only when consumption is enabled and pit service is inactive', () => {
  for (const [consumption, pit, shouldWear] of [[true, false, true], [false, false, false], [true, true, false]]) {
    const scope = scopeFor({graphics: {tireConsumption: consumption}, pitServiceActive: pit})
    for (let i = 0; i < 30; i++) {
      const result = executeRuntime(scope)
      scope.currentForward = result.nextForward
      scope.currentSpeedKmh = scope.currentForward * 3.6
    }
    if (shouldWear) assert.ok(scope.tireWear.current > .1)
    else assert.equal(scope.tireWear.current, .1)
  }
})

test('turning uses axle force snapshots, allows release recovery, and has no residual ABS/bias body multiplier', () => {
  const lateralStart = source.indexOf('      const brakeGripScale = ', end)
  const lateralEnd = source.indexOf('      rigid.setAngvel({ x: 0, y: yawState.current, z: 0 }, true)', lateralStart)
  const lateral = source.slice(lateralStart, lateralEnd)
  assert.ok(lateral.includes('front: tireBrakes.front, rear: tireBrakes.rear'))
  assert.ok(lateral.includes('yawRate: rigid.angvel().y'))
  assert.ok(lateral.includes('lateralSpeed: currentLateral'))
  assert.ok(lateral.includes('nextForward = THREE.MathUtils.lerp(nextForward, cornering.speed'))
  assert.ok(lateral.includes('const lockDynamics = !drifting'))
  assert.equal(/carSetup\.(brakeBias|absIntervention)/.test(lateral), false)
  assert.equal(/if \(braking && brakeCorneringBlend/.test(lateral), false, 'do not discard existing slip as soon as foot brake is released')
  assert.ok(source.includes('frontBrakeSlip: wheelBrakeResult.current?.front.slip'))
  assert.ok(source.includes('rearWheelLocked: Boolean(wheelBrakeResult.current?.rear.locked)'))
})
