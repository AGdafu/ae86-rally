// AE86/Rally only. Constant deceleration replaces the exponential tail; the
// final 30 km/h blends into a slightly firmer stop, without reversing velocity.
export function roadBrakeVelocity(velocity, delta, deceleration, force = 1) {
  const speed = Math.abs(velocity)
  const blend = Math.max(0, 1 - speed / (30 / 3.6))
  const stopAssist = 1 + .25 * blend * blend * (3 - 2 * blend)
  return Math.sign(velocity) * Math.max(0, speed - deceleration * force * stopAssist * Math.max(0, delta))
}

// FE keeps progressive pedal application and a smooth low-speed taper.
// Separate from the AE86/Rally calibration so circuit braking can be tuned
// without changing the other cars' linear stop or their steering.
export function formulaBrakeVelocity(velocity, delta, {
  deceleration, lowSpeedScale = .5, force = 1, pedal = 1,
  speedKmh = Math.abs(velocity) * 3.6,
}) {
  const speedScale = lowSpeedScale + (1 - lowSpeedScale) * Math.max(0, Math.min(1, speedKmh / 110))
  const step = deceleration * force * pedal * speedScale * Math.max(0, delta)
  return Math.sign(velocity) * Math.max(0, Math.abs(velocity) - step)
}

// Hydraulic braking must win over shift coasting for every car. Otherwise an
// automatic shift would overwrite the contact-patch forces and bypass ABS.
export const applyShiftCoast = (shifting, forwardThrottle, braking, model) =>
  shifting && forwardThrottle && !braking

// Never draw a tyre trail across a respawn, correction, or frame hitch.
export const validSkidSpan = (distance, speed, delta) =>
  distance > .008 && distance < Math.min(4, Math.abs(speed) * Math.min(delta, .1) * 2 + .5)
