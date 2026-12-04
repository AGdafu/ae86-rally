const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v))

// Asphalt emits tyre smoke only when rubber is actually sliding. Loose ground
// still produces rolling dust; ABS regulating a rolling wheel is not a burnout.
export function tireSmokeAmount({ surface, speed, forwardSpeed, lateralSpeed = 0,
  slip = 0, handbrake = 0, rear = false }) {
  if (!(speed > 6)) return 0
  if (surface !== 'asphalt') return 1
  const sideAngle = Math.atan2(Math.abs(lateralSpeed), Math.max(2, Math.abs(forwardSpeed)))
  const scrub = clamp((sideAngle - .12) / .28)
  const lock = clamp((slip - .28) / .62)
  return Math.max(scrub, lock, rear ? clamp(handbrake) : 0)
}

// Snow courses reuse grass and gravel for grip. Preserve the actual contact
// surface separately for visuals, including when wheels straddle the edge.
export function wheelEffectSurface(track, driveSurface, x, z) {
  if (track.id !== 'alpine_snow') return driveSurface
  const contact = track.stageSurfaceAt(x, z)
  if (contact === 'grass') return 'looseSnow'
  return contact === 'gravel' ? 'packedSnow' : contact
}
