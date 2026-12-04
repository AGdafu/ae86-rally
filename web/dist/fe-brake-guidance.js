// FE rolling-tyre path guidance across brake, coast and throttle transitions.
// The handbrake remains a separate controller. Unlike setting a yaw rate
// and hoping lateral damping catches up, one pair of budgeted axle forces
// advances both velocity and rotation. High-slip/locked axles must transition
// to stepBrakeCornering; this rolling controller does not erase a real lock.
import { axleSlidingLateralForce } from './brake-cornering.js'

const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback
const remainingForce = axle => Math.max(0, finite(axle?.remainingCorneringForce,
  finite(axle?.availableLateralForce, 0)))

/**
 * Units/signs match stepBrakeCornering: m/s; body-right positive; left yaw
 * positive. front/rear are actual wheel-braking snapshots. Return velocities
 * in CALL-START body axes, then let Rapier perform its normal rotation.
 * headingDelta is test/diagnostic data only; never rotate the chassis twice.
 *
 * This is deliberately a grip-limited game path controller, not a claim of a
 * complete suspension/steering-rack simulation. It retains the FE's requested
 * line where tyre forces can support it and smoothly widens that line when
 * foot braking consumes the available friction circle. The same force-driven
 * response continues after pedal release instead of switching back to a
 * heading-only steering model and suddenly generating sideslip.
 */
export function stepFeBrakeGuidance({
  speed = 0, lateralSpeed = 0, yawRate = 0, normalTargetYaw = 0,
  delta = 0, profile, front, rear,
} = {}) {
  const mass = Math.max(1, finite(profile?.mass, 850))
  const wheelbase = Math.max(.1, finite(profile?.wheelbase, 3.1))
  const lf = Math.max(.05, finite(profile?.frontAxleDistance, wheelbase * .53))
  const lr = Math.max(.05, finite(profile?.rearAxleDistance, wheelbase * .47))
  const inertia = Math.max(1, finite(profile?.yawInertia, mass * wheelbase ** 2 * .24))
  const duration = clamp(finite(delta, 0), 0, .25)
  let longitudinal = finite(speed, 0), lateral = finite(lateralSpeed, 0), yaw = finite(yawRate, 0)
  let remaining = duration, heading = 0, reachableYaw = 0, frontImpulse = 0, rearImpulse = 0, yawImpulse = 0
  let numericalEnergyCorrections = 0
  const initialEnergy = .5 * mass * (longitudinal ** 2 + lateral ** 2) + .5 * inertia * yaw ** 2
  const frontBudget = remainingForce(front), rearBudget = remainingForce(rear)

  while (remaining > 1e-9) {
    const dt = Math.min(remaining, 1 / 240)
    const c = Math.cos(heading), s = Math.sin(heading)
    const u = longitudinal * c - lateral * s
    const v = longitudinal * s + lateral * c
    // Steady turning needs both axles, with zero net yaw moment. A weak rear
    // axle cannot be hidden by adding its missing force to the front axle.
    const balancedForce = Math.min(frontBudget * wheelbase / lr, rearBudget * wheelbase / lf)
    // Leave a small part of each real budget for changing heading/recovering
    // sideslip. This is reserved force, not an increase to tyre friction.
    const yawCapacity = balancedForce * .9 / mass / Math.max(2.5, Math.abs(u))
    reachableYaw = clamp(finite(normalTargetYaw, 0), -yawCapacity, yawCapacity)
    const requestedYawChange = (reachableYaw - yaw) * (1 - Math.exp(-dt / .085))
    const predictedYaw = yaw + requestedYawChange * .5
    const frontSlide = axleSlidingLateralForce(front, u, v - lf * yaw)
    const rearSlide = axleSlidingLateralForce(rear, u, v + lr * yaw)
    const slideForce = frontSlide + rearSlide
    const slideMoment = -lf * frontSlide + lr * rearSlide

    // In a rotating body frame dv_right/dt = Fy/m + u*yaw. Cancel the
    // rotation term and restore a small existing side velocity together.
    const desiredForce = -mass * (u * predictedYaw + v / .14)
    const desiredMoment = inertia * requestedYawChange / dt - slideMoment
    // Preserve a stable, achievable heading change first, then use the EXACT
    // remaining interval for total lateral force. Saturating both axles to
    // chase an impossible old lateral request would produce excess front yaw
    // as rear load falls, feeding an uncommanded oversteer loop.
    const momentCapacity = lf * frontBudget + lr * rearBudget
    const rollingMoment = clamp(desiredMoment, -momentCapacity, momentCapacity)
    const minForce = Math.max((rollingMoment - wheelbase * frontBudget) / lr,
      (-rollingMoment - wheelbase * rearBudget) / lf)
    const maxForce = Math.min((rollingMoment + wheelbase * frontBudget) / lr,
      (-rollingMoment + wheelbase * rearBudget) / lf)
    const rollingForce = clamp(desiredForce - slideForce, minForce, maxForce)
    const frontForce = (lr * rollingForce - rollingMoment) / wheelbase + frontSlide
    const rearForce = (lf * rollingForce + rollingMoment) / wheelbase + rearSlide
    const forceRight = frontForce + rearForce
    const moment = -lf * frontForce + lr * rearForce
    const oldYaw = yaw
    const oldEnergy = .5 * mass * (longitudinal ** 2 + lateral ** 2) + .5 * inertia * yaw ** 2
    longitudinal += forceRight * s / mass * dt
    lateral += forceRight * c / mass * dt
    yaw += moment / inertia * dt

    // Radial tyre force redirects velocity; it is not an engine. Pay any new
    // lateral/rotational kinetic energy from forward motion instead of letting
    // this assisted rolling controller add energy. Usually this is only the
    // tiny turning transient / explicit-step radial-force error.
    const lateralRotationalEnergy = .5 * mass * lateral ** 2 + .5 * inertia * yaw ** 2
    const permittedForwardSquared = Math.max(0, (oldEnergy - lateralRotationalEnergy) * 2 / mass)
    if (longitudinal ** 2 > permittedForwardSquared + 1e-10) {
      longitudinal = Math.sign(longitudinal) * Math.sqrt(permittedForwardSquared)
      if (lateralRotationalEnergy > oldEnergy) {
        const correction = Math.sqrt(oldEnergy / Math.max(1e-12, lateralRotationalEnergy))
        lateral *= correction
        yaw *= correction
      }
      numericalEnergyCorrections += 1
    }
    heading += (oldYaw + yaw) * .5 * dt
    frontImpulse += frontForce * dt
    rearImpulse += rearForce * dt
    yawImpulse += moment * dt
    remaining -= dt
  }

  return {
    speed: longitudinal, lateralSpeed: lateral, yawRate: yaw, headingDelta: heading,
    reachableYaw, frontForce: duration > 0 ? frontImpulse / duration : 0,
    rearForce: duration > 0 ? rearImpulse / duration : 0,
    yawMoment: duration > 0 ? yawImpulse / duration : 0,
    frontBudget, rearBudget, initialEnergy,
    finalEnergy: .5 * mass * (longitudinal ** 2 + lateral ** 2) + .5 * inertia * yaw ** 2,
    numericalEnergyCorrections,
  }
}
