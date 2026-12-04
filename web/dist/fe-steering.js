// FE only: a short sustained steering input can ask for slightly more lock.
// Raw input (not the smoothed rack position) owns the timer, so releasing,
// countersteering, pausing or using the handbrake cannot inherit old charge.
export const createFeSteerHold = () => ({ direction: 0, seconds: 0, gain: 1 })

export function stepFeSteerHold(previous, input, delta, enabled = true) {
  const direction = enabled && Number.isFinite(input) && Math.abs(input) > .01 ? Math.sign(input) : 0
  if (!direction) return createFeSteerHold()
  const dt = Number.isFinite(delta) ? Math.max(0, Math.min(.05, delta)) : 0
  const seconds = Math.min(.8, (previous?.direction === direction ? previous.seconds || 0 : 0) + dt)
  const ramp = Math.max(0, Math.min(1, (seconds - .5) / .3))
  return { direction, seconds, gain: 1 + .12 * ramp * ramp * (3 - 2 * ramp) }
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export const createFeLineSteering = () => ({ brakeTurn: 0, throttleLoad: 0 })

// Request a rolling line; stepFeBrakeGuidance still supplies only the forces
// supported by the actual axle snapshots. No yaw/side velocity is added here.
// Below 70 km/h steering is a rack/curvature request, not a fixed body yaw cap.
// Brake-turn memory survives pedal release briefly, while throttle loading
// builds progressively. This memory does NOT apply hydraulic brake torque.
export function stepFeLineSteering(previous, {
  speed = 0, steer = 0, braking = false, brakePedal = 0, throttle = false,
  delta = 0, wheelbase = 3.1, tuning, authority = 1, holdGain = 1,
} = {}) {
  const dt = Number.isFinite(delta) ? clamp(delta, 0, .05) : 0
  const kmh = Math.abs(speed) * 3.6
  const brakeTurn = Math.max(braking ? clamp(brakePedal, 0, 1) : 0,
    (previous?.brakeTurn || 0) * Math.exp(-dt * (throttle ? 3.6 : 2.8)))
  const throttleTarget = throttle && !braking ? 1 : 0
  const throttleLoad = mix(previous?.throttleLoad || 0, throttleTarget,
    1 - Math.exp(-dt * (throttleTarget ? tuning.throttleSteerBuildRate ?? 1.6 : tuning.throttleSteerReleaseRate ?? 3.4)))
  const base = tuning.normalTurnScale ?? 1
  const brakeBase = tuning.brakeTurnBaseScale ?? base
  const gain = clamp(holdGain, 1, 1.12) * authority
  const input = clamp(steer, -1, 1)
  const highRatio = clamp((kmh - 45) / 105, 0, 1)
  const highAuthority = 1 - highRatio * tuning.highSpeedSteerLoss
  const originalTurn = 1.15 + Math.min(Math.abs(speed) / 12, 1) * .85
  const highLimit = mix(tuning.maxYawRateLow, tuning.maxYawRateHigh, highRatio) * clamp(holdGain, 1, 1.12)
  const coastYaw = clamp(input * originalTurn * highAuthority * gain * base
    * mix(tuning.coastTurnBoost, tuning.throttleTurnScale, throttleLoad), -highLimit, highLimit)
  const brakeLimit = highLimit * tuning.brakeYawLimitScale
  const brakeYaw = clamp(input * originalTurn * highAuthority * gain * brakeBase
    * .93 * tuning.brakeSteerBoost, -brakeLimit, brakeLimit)
  const highCurvature = mix(coastYaw, brakeYaw, brakeTurn) / Math.max(2.5, Math.abs(speed))

  // About 8–10m full-lock coasting radius at 20–70 km/h before grip limits;
  // no sudden loss of lock when the brake key is released or throttle begins.
  const lowRackAngle = mix(.38, .30, smooth(20, 85, kmh))
  const lowPedalGain = (1 - .14 * throttleLoad)
    * (1 + Math.max(0, tuning.brakeSteerBoost - 1) * .12 * brakeTurn)
  const lowCurvature = input * Math.tan(lowRackAngle) / wheelbase
    * mix(base, brakeBase, brakeTurn) * lowPedalGain * gain
  const lowWeight = 1 - smooth(70, 120, kmh)
  const maxCurvature = Math.tan(.48) / wheelbase
  const curvature = clamp(mix(highCurvature, lowCurvature, lowWeight), -maxCurvature, maxCurvature)
  return {
    state: { brakeTurn, throttleLoad }, curvature,
    rackAngle: Math.atan(curvature * wheelbase),
    targetYaw: speed * curvature, lowWeight,
  }
}
