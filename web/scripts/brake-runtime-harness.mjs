// Test the actual production controller, then re-express its velocity in the
// next body frame. This is a flat-road numeric harness, not a browser lap test.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { formulaBrakeVelocity, roadBrakeVelocity, applyShiftCoast } from '../dist/road-braking.js'
import { createWheelBrakeState, stepWheelBrakes, getWheelBrakeProfile } from '../dist/wheel-braking.js'
import * as cornering from '../dist/brake-cornering.js'
import { stepFeBrakeGuidance } from '../dist/fe-brake-guidance.js'
import { createFeSteerHold, stepFeSteerHold, createFeLineSteering, stepFeLineSteering } from '../dist/fe-steering.js'
import { rearDriveAxle, rollingBrakeBalance } from '../dist/drive-axle.js'
import * as gearing from '../dist/gearing.js'

export const source = readFileSync(new URL('../dist/rally.jsx', import.meta.url), 'utf8')
function objectBetween(start, end, args = {}, text = source) {
  const expression = text.slice(text.indexOf(start) + start.length, text.indexOf(end)).trim()
  return new Function(...Object.keys(args), `return (${expression})`)(...Object.values(args))
}
export const base = objectBetween('const AE86_BEGINNER_TUNING = ', '\n\nconst DRIVE_CONFIGS')
export const configs = objectBetween('const DRIVE_CONFIGS = ', '\nconst DEFAULT_CAR_SETUP', {
  AE86_BEGINNER_TUNING: base, HEADLIGHT_PROFILES: { halogen: {}, led: {} },
})
const baseGears = objectBetween('const BASE_GEAR_TUNING = ', '\n\nconst BASE_AUTO_SHIFT')
const autoShift = objectBetween('const BASE_AUTO_SHIFT = ', '\n\nconst LOW_RPM_POWER_FLOOR')
const lowRpm = objectBetween('const LOW_RPM_POWER_FLOOR = ', '\n\nconst TIRE_COMPOUNDS')
const start = source.indexOf('      const highSpeedManeuverRatio = ')
const finishToken = '      rigid.setAngvel({ x: 0, y: yawState.current, z: 0 }, true)'
const end = source.indexOf(finishToken, start) + finishToken.length
if (start < 0 || end <= start) throw new Error('Cannot locate production driving update')
export const runtimeBlock = source.slice(start, end)

export function createRunner({ model = 'fe_redline', fps = 60, speedKmh = 180,
  force = 1, abs = 1, bias = .6, grip = null, code = runtimeBlock,
  lateralSpeed = 0, yaw = 0, damping = true, helpers = {}, elapsedTime = 0 } = {}) {
  const config = configs[model], dt = 1 / fps
  const tuning = config.tuning
  const scope = {
    THREE, formulaBrakeVelocity, roadBrakeVelocity, applyShiftCoast, rearDriveAxle, rollingBrakeBalance, ...gearing,
    createWheelBrakeState, stepWheelBrakes, getWheelBrakeProfile, stepFeBrakeGuidance, stepFeSteerHold, createFeLineSteering, stepFeLineSteering, ...cornering, ...helpers,
    BASE_GEAR_TUNING: baseGears, BASE_AUTO_SHIFT: autoShift, LOW_RPM_POWER_FLOOR: lowRpm,
    LAUNCH_CONTROL: { maxAccelerationBonus: 0 },
    driveConfig: config, tuning, delta: dt, currentForward: speedKmh / 3.6, currentLateral: lateralSpeed,
    currentSpeedKmh: speedKmh, velocity: { x: lateralSpeed, y: 0, z: -speedKmh / 3.6 },
    steer: 0, rawSteer: 0, feSteerHold: { current: createFeSteerHold() }, feLineSteering: { current: createFeLineSteering() }, drifting: false, handbrakeAmount: 0, forwardThrottle: false, reverseThrottle: false,
    throttle: 0, braking: true, boosting: false, brakePedal: 0,
    gear: { mode: 4, enteredAt: -10, shiftUntil: -1 },
    maxGear: config.maxGear, ratioTopSpeedScale: 1, ratioGearTopScale: 1, ratioAccelerationScale: 1, ratioShiftScale: 1,
    surfaceSpeed: 1, surfaceAcceleration: 1, tireShiftScale: 1, surfaceTraction: 1,
    launchCharging: false, launchActive: false, launch: { power: 0 },
    state: { clock: { elapsedTime } },
    carSetup: { brakeForce: force, brakeBias: bias, absIntervention: abs, powerLock: .30 },
    weather: { id: 'clear' }, tireCompound: { rollingDrag: 1, wearRate: .75 }, surfaceId: 'asphalt',
    surface: { rollingDrag: .008, cornerDrag: 1 },
    effectiveSurfaceGrip: grip ?? tuning.surfaceGripScale?.asphalt ?? 1,
    rainInstability: 0, RESOURCE_SYSTEM_ENABLED: true, graphics: { tireConsumption: true },
    pitServiceActive: false, tireWear: { current: 0 },
    yawState: { current: yaw }, throttleSteerState: { current: 0 },
    wheelBrakeState: { current: createWheelBrakeState(speedKmh / 3.6, config.model) },
    wheelBrakeResult: { current: null }, brakeCorneringBlend: { current: 0 },
    feBrakeGuidanceAmount: { current: 0 }, brakeSlideRecovery: { current: 0 },
    wheelMotion: { current: { rearLeftOffset: 0, rearRightOffset: 0 } },
    brakeSteeringAngle: { current: 0 },
    brakeLateralLoad: { current: { valid: false, x: 0, z: 0, acceleration: 0 } },
    forward: new THREE.Vector3(0, 0, -1), right: new THREE.Vector3(1, 0, 0),
  }
  let commandVelocity, commandYaw = yaw, actualYaw = yaw, time = elapsedTime, distance = 0, heading = 0
  scope.rigid = {
    angvel: () => ({ y: actualYaw }),
    setLinvel: value => { commandVelocity = value },
    setAngvel: value => { commandYaw = value.y },
  }
  // Source is our checked-in implementation. 'with' supplies only its declared
  // frame context, avoiding a second hand-maintained copy of the controller.
  const execute = new Function('scope', `with(scope) { ${code} }`)
  const step = ({ steering = 0, brake = true, gas = false, handbrake = false } = {}) => {
    const rate = steering === 0 ? tuning.steerReturnRate : tuning.steerInputRate
    scope.steer += THREE.MathUtils.clamp(steering - scope.steer, -dt * rate, dt * rate)
    const pedalRate = brake ? tuning.brakeInputRate ?? 12 : tuning.brakeReleaseRate ?? 15
    scope.brakePedal += ((brake ? 1 : 0) - scope.brakePedal) * (config.model === 'fe' ? 1 - Math.exp(-dt * pedalRate) : Math.min(1, dt * pedalRate))
    scope.throttleSteerState.current += ((gas ? 1 : 0) - scope.throttleSteerState.current) * Math.min(1, dt * (gas ? tuning.throttleSteerBuildRate ?? 8 : tuning.throttleSteerReleaseRate ?? 10))
    Object.assign(scope, { braking: brake, rawSteer: steering, forwardThrottle: gas, throttle: +gas,
      drifting: handbrake, handbrakeAmount: +handbrake })
    const oldSpeed = Math.hypot(scope.currentForward, scope.currentLateral)
    execute(scope)
    actualYaw = commandYaw / (1 + (damping ? tuning.chassisAngularDamping ?? 4.5 : 0) * dt)
    const theta = actualYaw * dt, c = Math.cos(theta), s = Math.sin(theta)
    const u = commandVelocity.x * scope.forward.x + commandVelocity.z * scope.forward.z
    const v = commandVelocity.x * scope.right.x + commandVelocity.z * scope.right.z
    const dampingScale = 1 / (1 + (damping ? .003 : 0) * dt)
    scope.currentForward = (u * c - v * s) * dampingScale
    scope.currentLateral = (u * s + v * c) * dampingScale
    const speed = Math.hypot(scope.currentForward, scope.currentLateral)
    distance += (oldSpeed + speed) * .5 * dt
    time += dt
    scope.currentSpeedKmh = speed * 3.6
    heading += theta
    scope.forward.set(-Math.sin(heading), 0, -Math.cos(heading))
    scope.right.set(Math.cos(heading), 0, -Math.sin(heading))
    scope.velocity = {
      x: scope.forward.x * scope.currentForward + scope.right.x * scope.currentLateral,
      y: 0,
      z: scope.forward.z * scope.currentForward + scope.right.z * scope.currentLateral,
    }
    scope.state.clock.elapsedTime = time
    return { speedKmh: speed * 3.6, lateralSpeed: scope.currentLateral, yaw: actualYaw,
      angle: Math.atan2(Math.abs(scope.currentLateral), Math.max(.1, Math.abs(scope.currentForward))),
      brakes: scope.wheelBrakeResult.current, blend: scope.brakeCorneringBlend.current,
      time, distance, wear: scope.tireWear.current }
  }
  return { step, scope }
}
