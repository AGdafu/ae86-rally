// Braking-only bicycle dynamics. This does not replace the normal steering or
// handbrake controller: the caller blends it in only for excess longitudinal
// tyre slip. Axle capacity comes from the wheel/brake friction model, not bias
// or ABS setting multipliers.
const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback
const PEAK_CORNERING_ANGLE = .11
const MAX_STEERING_ANGLE = .62

function axleProperties(axle) {
  const available = Math.max(0, finite(axle?.remainingCorneringForce, finite(axle?.availableLateralForce, 0)))
  const friction = Math.max(0, finite(axle?.frictionCapacity,
    Math.max(0, finite(axle?.normalLoad, 0)) * Math.max(0, finite(axle?.mu, 0))))
  return { available: Math.min(available, friction), stiffness: friction / PEAK_CORNERING_ANGLE }
}

// Locked rubber has real sliding friction even when no rolling-cornering
// capacity remains. Its Fx was already applied by stepWheelBrakes; only Fy is
// applied here. Reorient within substeps to oppose the current contact velocity
// rather than holding a stale frame-start force through a sideways recovery.
export function axleSlidingLateralForce(axle, bodyForward, patchRight) {
  if (!(axle?.slidingWeight > 0)) return finite(axle?.slidingLateralForce, 0)
  const direction = axle.direction ?? (bodyForward < 0 ? -1 : 1)
  const angle = finite(axle.steeringAngle, 0)
  const surfaceSpeed = Math.max(0, finite(axle.surfaceSpeed, 0))
  const forwardSlip = bodyForward - direction * surfaceSpeed * Math.cos(angle)
  const lateralSlip = patchRight + direction * surfaceSpeed * Math.sin(angle)
  const slipSpeed = Math.hypot(forwardSlip, lateralSlip)
  const magnitude = Math.max(0, finite(axle.slidingFrictionForce, 0)) * axle.slidingWeight
  const remainingCircle = Math.sqrt(Math.max(0, finite(axle.frictionCapacity, 0) ** 2 - finite(axle.force, 0) ** 2))
  return slipSpeed > 1e-6 ? clamp(-magnitude * lateralSlip / slipSpeed, -remainingCircle, remainingCircle) : 0
}

/**
 * Right-positive lateral speed, left-positive yaw and steering angle.
 * `front`/`rear` are snapshots from stepWheelBrakes; `profile` is returned by
 * getWheelBrakeProfile. Speed is signed m/s, yaw rate rad/s, delta seconds.
 *
 * Outputs `speed` and `lateralSpeed` are in the body's frame AT CALL START.
 * Apply both to the chassis, then let Rapier rotate the body normally. Internal
 * substeps rotate their contact frame, but outputs deliberately do not rotate
 * the returned velocity into the future body frame (that would double-count
 * the engine's orientation integration).
 *
 * `headingDelta` is diagnostic/test data, not a request to rotate the chassis.
 * Front tyre steering produces a longitudinal drag component as well as lateral
 * force; callers must retain the returned speed to avoid free cornering energy.
 */
export function stepBrakeCornering({
  speed = 0, lateralSpeed = 0, yawRate = 0, normalTargetYaw = 0,
  delta = 0, profile, front, rear,
} = {}) {
  const mass = Math.max(1, finite(profile?.mass, 1000))
  const wheelbase = Math.max(.1, finite(profile?.wheelbase, 2.5))
  const lf = Math.max(.05, finite(profile?.frontAxleDistance, wheelbase * .5))
  const lr = Math.max(.05, finite(profile?.rearAxleDistance, wheelbase * .5))
  const inertia = Math.max(1, finite(profile?.yawInertia, mass * wheelbase ** 2 * .24))
  const duration = clamp(finite(delta, 0), 0, .25)
  const initialSpeed = finite(speed, 0)
  const longitudinalReference = (initialSpeed < 0 ? -1 : 1) * Math.max(2.5, Math.abs(initialSpeed))
  const steeringAngle = clamp(Math.atan(wheelbase * finite(normalTargetYaw, 0) / longitudinalReference),
    -MAX_STEERING_ANGLE, MAX_STEERING_ANGLE)
  const steerSin = Math.sin(steeringAngle), steerCos = Math.cos(steeringAngle)
  const frontTyre = axleProperties(front), rearTyre = axleProperties(rear)
  let longitudinal = initialSpeed, lateral = finite(lateralSpeed, 0), yaw = finite(yawRate, 0)
  let heading = 0, remaining = duration, frontImpulse = 0, rearImpulse = 0, yawImpulse = 0
  let frontSlipAngle = 0, rearSlipAngle = 0, numericalEnergyCorrections = 0
  const initialEnergy = .5 * mass * (longitudinal ** 2 + lateral ** 2) + .5 * inertia * yaw ** 2

  while (remaining > 1e-9) {
    const dt = Math.min(remaining, 1 / 240)
    const c = Math.cos(heading), s = Math.sin(heading)
    const bodyForward = longitudinal * c - lateral * s
    const bodyRight = longitudinal * s + lateral * c
    const frontPatchRight = bodyRight - lf * yaw
    const rearPatchRight = bodyRight + lr * yaw
    // A left-steered wheel has a right axis tilted toward body-forward, hence
    // +u*sin(delta). From a straight line this yields left force / left yaw.
    const frontPatchSlip = frontPatchRight * steerCos + bodyForward * steerSin
    const frontPatchForward = bodyForward * steerCos - frontPatchRight * steerSin
    frontSlipAngle = Math.atan2(frontPatchSlip, Math.max(2.5, Math.abs(frontPatchForward)))
    rearSlipAngle = Math.atan2(rearPatchRight, Math.max(2.5, Math.abs(bodyForward)))
    const rollingFrontForce = clamp(-frontTyre.stiffness * frontSlipAngle, -frontTyre.available, frontTyre.available)
    const rollingRearForce = clamp(-rearTyre.stiffness * rearSlipAngle, -rearTyre.available, rearTyre.available)
    const frontForce = rollingFrontForce * steerCos + axleSlidingLateralForce(front, bodyForward, frontPatchRight)
    const rearForce = rollingRearForce + axleSlidingLateralForce(rear, bodyForward, rearPatchRight)
    const bodyForceForward = rollingFrontForce * steerSin
    const bodyForceRight = frontForce + rearForce
    const moment = -lf * frontForce + lr * rearForce
    const oldEnergy = .5 * mass * (longitudinal ** 2 + lateral ** 2) + .5 * inertia * yaw ** 2
    const oldYaw = yaw
    longitudinal += (bodyForceForward * c + bodyForceRight * s) / mass * dt
    lateral += (-bodyForceForward * s + bodyForceRight * c) / mass * dt
    yaw += moment / inertia * dt
    // The forces oppose contact-patch slip, so their work cannot be positive.
    // Project out only explicit-integration roundoff/overshoot if the very low
    // speed case would otherwise create kinetic energy; no random damping.
    const nextEnergy = .5 * mass * (longitudinal ** 2 + lateral ** 2) + .5 * inertia * yaw ** 2
    if (nextEnergy > oldEnergy + 1e-8) {
      const correction = Math.sqrt(oldEnergy / nextEnergy)
      longitudinal *= correction
      lateral *= correction
      yaw *= correction
      numericalEnergyCorrections += 1
    }
    heading += (oldYaw + yaw) * .5 * dt
    frontImpulse += frontForce * dt
    rearImpulse += rearForce * dt
    yawImpulse += moment * dt
    remaining -= dt
  }

  const frontForce = duration > 0 ? frontImpulse / duration : 0
  const rearForce = duration > 0 ? rearImpulse / duration : 0
  return {
    speed: longitudinal, lateralSpeed: lateral, yawRate: yaw, headingDelta: heading,
    frontForce, rearForce, yawMoment: duration > 0 ? yawImpulse / duration : 0,
    steeringAngle, slipAngles: { front: frontSlipAngle, rear: rearSlipAngle },
    forceUtilization: {
      front: frontTyre.available > 0 ? Math.abs(frontForce) / frontTyre.available : 0,
      rear: rearTyre.available > 0 ? Math.abs(rearForce) / rearTyre.available : 0,
    },
    initialEnergy,
    finalEnergy: .5 * mass * (longitudinal ** 2 + lateral ** 2) + .5 * inertia * yaw ** 2,
    numericalEnergyCorrections,
  }
}
