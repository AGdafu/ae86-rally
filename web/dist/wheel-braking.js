// A front/rear axle longitudinal tyre model, not a brake-grip multiplier.
// Two identical tyres per axle are aggregated: wheel inertia and brake torque
// are integrated independently from chassis velocity. This deliberately does
// not replace the game's existing throttle, steering or handbrake controller.
const G = 9.81
const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback
const PROFILES = {
  // The peak coefficients retain the existing game's high-grip braking scale;
  // these are gameplay calibrations, not claimed manufacturer specifications.
  fe: { mass: 850, radius: .32, inertia: 2.9, wheelbase: 3.1, staticFront: .47, cgWheelbase: .085, peakMu: 2.75,
    // Stronger circuit aero supports the requested tighter line with actual
    // axle load. Low-speed mechanical grip and the other cars are unchanged.
    downforceAt50: 1.65, aeroFront: .46, corneringReserveLimit: .94,
    // Separate rolling lateral/longitudinal peaks form an actual friction
    // ellipse. Circuit calibration, not a manufacturer tyre specification.
    // Locked tyres still use the original dissipative sliding contact force.
    lateralMuScale: 1.45 },
  ae86: { mass: 1050, radius: .30, inertia: 3.3, wheelbase: 2.4, staticFront: .52, cgWheelbase: .105, peakMu: 2.05 },
  rally1: { mass: 1190, radius: .33, inertia: 4.2, wheelbase: 2.6, staticFront: .51, cgWheelbase: .10, peakMu: 2.00 },
}
const profileFor = model => PROFILES[model] || PROFILES.ae86
const PEAK_SLIP = .12
const LOW_SPEED_ABS_CUTOFF = 2.2 // m/s; pulse control must not chatter at a stop.

export function getWheelBrakeProfile(model = 'ae86') {
  const p = profileFor(model)
  return {
    ...p, peakSlip: PEAK_SLIP,
    frontAxleDistance: p.wheelbase * (1 - p.staticFront),
    rearAxleDistance: p.wheelbase * p.staticFront,
    yawInertia: p.mass * p.wheelbase ** 2 * .24,
  }
}

export function createWheelBrakeState(speed = 0, model = 'ae86') {
  const p = profileFor(model)
  const angularSpeed = Math.abs(finite(speed, 0)) / p.radius
  return {
    model, lastSpeed: Math.abs(finite(speed, 0)), loadDeceleration: 0,
    front: { angularSpeed, pressure: 1, absActive: false, lastSlip: 0 },
    rear: { angularSpeed, pressure: 1, absActive: false, lastSlip: 0 },
  }
}

// Aero adds normal load to both axles with speed squared; brake load transfer
// still moves the same sprung-mass load forward. Calibration is for this game.
export function wheelAxleLoads(profile, speed, deceleration = 0) {
  const aero = (profile.downforceAt50 || 0) * Math.min(2.5, (Math.abs(speed) / 50) ** 2)
  const total = profile.mass * G * (1 + aero)
  const share = clamp((profile.staticFront + aero * (profile.aeroFront ?? profile.staticFront)
    + Math.max(0, deceleration) / G * profile.cgWheelbase) / (1 + aero), .35, .84)
  return { front: total * share, rear: total * (1 - share), total, aero }
}

// Sliding tyres continue slowing the car, but supply less braking force than
// tyres at peak slip and almost no useful directional cornering stiffness.
function longitudinalShape(slip) {
  const magnitude = Math.abs(slip)
  const force = magnitude <= PEAK_SLIP
    ? magnitude / PEAK_SLIP
    : .66 + .34 * Math.exp(-(magnitude - PEAK_SLIP) * 4.6)
  return Math.sign(slip) * force
}

const wheelContactReference = (speed, contact) => Math.max(0,
  speed * Math.cos(contact.steeringAngle || 0)
  - (contact.direction ?? 1) * (contact.patchRight || 0) * Math.sin(contact.steeringAngle || 0))

function axleSnapshot(axle, speed, p, normalLoad, grip, lateralDemand, torque, absEnabled, contact = {}) {
  const surfaceSpeed = axle.angularSpeed * p.radius
  const direction = contact.direction ?? 1
  const patchRight = contact.patchRight ?? 0
  const steeringAngle = contact.steeringAngle ?? 0
  const c = Math.cos(steeringAngle), s = Math.sin(steeringAngle)
  const wheelReferenceSpeed = wheelContactReference(speed, contact)
  const slip = clamp((wheelReferenceSpeed - surfaceSpeed) / Math.max(wheelReferenceSpeed, 1.5), -1, 1)
  const maxForce = normalLoad * p.peakMu * grip
  const lateralFrictionCapacity = maxForce * (p.lateralMuScale ?? 1)
  // The existing steering controller supplies a normalized lateral request.
  // A friction ellipse reserves force for that request before braking force.
  const longitudinalCapacity = maxForce * Math.sqrt(Math.max(.08, 1 - lateralDemand ** 2))
  const rollingForce = longitudinalShape(slip) * longitudinalCapacity
  // A car can be nearly sideways: u≈0 does not mean its locked tyres have
  // stopped moving over the road. Retain sliding friction on that contact.
  const lateralOnlyLock = torque * axle.pressure > .001 && speed < LOW_SPEED_ABS_CUTOFF
    && surfaceSpeed < .25 && Math.abs(patchRight) > LOW_SPEED_ABS_CUTOFF
  const brakingSlip = Math.max(0, slip, lateralOnlyLock ? 1 : 0)
  // Rolling tyres keep their established axle model. Well beyond peak slip,
  // friction follows the actual rubber/road sliding vector, not the car nose.
  // This is what lets a locked rear axle yaw while still losing real energy;
  // ABS settings never directly scale chassis speed or add a yaw impulse.
  const blend = clamp((brakingSlip - .32) / .53, 0, 1)
  const slidingWeight = blend * blend * (3 - 2 * blend)
  const contactForwardSpeed = direction * (speed - surfaceSpeed * c)
  const contactLateralSpeed = patchRight + direction * surfaceSpeed * s
  const contactSlipSpeed = Math.hypot(contactForwardSpeed, contactLateralSpeed)
  const slidingFrictionForce = Math.max(0, longitudinalShape(brakingSlip)) * maxForce
  const slideForward = contactSlipSpeed > 1e-6
    ? -slidingFrictionForce * contactForwardSpeed / contactSlipSpeed : 0
  const slideRight = contactSlipSpeed > 1e-6
    ? -slidingFrictionForce * contactLateralSpeed / contactSlipSpeed : 0
  const slidingForwardForce = slideForward * slidingWeight || 0
  const slidingLateralForce = slideRight * slidingWeight || 0
  const bodyForwardForce = -rollingForce * direction * (1 - slidingWeight) + slidingForwardForce
  const force = -bodyForwardForce * direction
  const wheelForce = rollingForce * (1 - slidingWeight)
    + direction * (-slideForward * c + slideRight * s) * slidingWeight
  const directional = 1 - .96 * clamp((brakingSlip - .04) / .96, 0, 1)
  const utilization = maxForce > 0 ? Math.abs(force) / maxForce : 0
  const lateralAuthority = clamp(directional * Math.sqrt(Math.max(.12, 1 - utilization ** 2 * .58)), .025, 1)
  // The caller has to apply slidingLateralForce first. This is ADDITIONAL
  // cornering capacity after that force, not a second copy of sliding friction.
  const remainingCorneringForce = Math.max(0,
    lateralFrictionCapacity * Math.sqrt(Math.max(0, 1 - (force / Math.max(1e-9, maxForce)) ** 2)) - Math.abs(slidingLateralForce))
    * directional * (1 - slidingWeight)
  const slipWorkRate = Math.max(0,
    -(bodyForwardForce * contactForwardSpeed + slidingLateralForce * contactLateralSpeed))
  return {
    angularSpeed: axle.angularSpeed, surfaceSpeed, slip: brakingSlip,
    locked: (speed > LOW_SPEED_ABS_CUTOFF && brakingSlip > .9) || lateralOnlyLock,
    pressure: axle.pressure, absActive: absEnabled && axle.absActive,
    normalLoad, force, wheelForce, brakeTorque: torque * axle.pressure, lateralFrictionCapacity,
    lateralAuthority, frictionCapacity: maxForce, mu: p.peakMu * grip,
    availableLateralForce: remainingCorneringForce, remainingCorneringForce,
    slidingWeight, slidingLateralForce, slidingForwardForce, slidingFrictionForce,
    contactForwardSpeed, contactLateralSpeed, contactSlipSpeed, wheelReferenceSpeed,
    steeringAngle, direction,
    slipWorkRate,
  }
}

/**
 * speed: signed m/s. requestedDeceleration: pedal/brake-force demand in m/s²,
 * without weather attenuation; tyre/surface/wear belong in grip, not torque.
 * grip: normalized compound × road × weather × wear coefficient.
 * bias: fraction of hydraulic torque sent to front axle. absStrength=0 is OFF.
 * lateralDemand: normalized cornering demand, 0..0.8 (or {front,rear}).
 * lateralSpeed: body-right m/s; yawRate/steeringAngle: left-positive radians.
 * Sliding Fx is already integrated into speed. Apply slidingLateralForce once
 * at its axle, then only remainingCorneringForce for additional cornering.
 * Call also when braking=false to spin released wheels back up. In that branch
 * the caller's throttle/coast speed is preserved exactly (no powertrain change).
 */
export function stepWheelBrakes(previous, {
  speed = 0, delta = 0, requestedDeceleration = 0, bias = .6,
  absStrength = .75, grip = 1, model = 'ae86', lateralDemand = 0,
  braking = true, lateralSpeed = 0, yawRate = 0, steeringAngle = 0,
} = {}) {
  const p = profileFor(model)
  const sign = speed < 0 ? -1 : 1
  const initialSpeed = Math.abs(finite(speed, 0))
  let velocity = initialSpeed
  const duration = clamp(finite(delta, 0), 0, .25)
  const demand = braking ? clamp(finite(requestedDeceleration, 0), 0, 70) : 0
  const mu = clamp(finite(grip, 1), .06, 2)
  const frontBias = clamp(finite(bias, .6), .3, .8)
  const abs = clamp(finite(absStrength, .75), 0, 1)
  const lateralLimit = p.corneringReserveLimit ?? .8
  const lateral = typeof lateralDemand === 'object'
    ? { front: clamp(finite(lateralDemand.front, 0), 0, lateralLimit), rear: clamp(finite(lateralDemand.rear, 0), 0, lateralLimit) }
    : { front: clamp(finite(lateralDemand, 0), 0, lateralLimit), rear: clamp(finite(lateralDemand, 0), 0, lateralLimit) }
  const contact = {
    front: {
      direction: sign,
      patchRight: finite(lateralSpeed, 0) - p.wheelbase * (1 - p.staticFront) * finite(yawRate, 0),
      steeringAngle: clamp(finite(steeringAngle, 0), -.62, .62),
    },
    rear: {
      direction: sign,
      patchRight: finite(lateralSpeed, 0) + p.wheelbase * p.staticFront * finite(yawRate, 0),
      steeringAngle: 0,
    },
  }
  const reset = !previous || previous.model !== model
    || Math.abs(finite(previous.lastSpeed, initialSpeed) - initialSpeed) > 12
  const base = reset ? createWheelBrakeState(initialSpeed, model) : previous
  const state = {
    model, lastSpeed: initialSpeed, loadDeceleration: Math.max(0, finite(base.loadDeceleration, 0)),
    front: { ...base.front }, rear: { ...base.rear },
  }
  const rotationalMass = p.inertia / (p.radius ** 2)
  // Include wheel rotational inertia in the torque request so a rolling tyre
  // gives the intended chassis deceleration rather than losing ~6% to inertia.
  const totalTorque = demand * (p.mass + 2 * rotationalMass) * p.radius
  const torque = { front: totalTorque * frontBias, rear: totalTorque * (1 - frontBias) }
  let remaining = duration, slipEnergy = 0
  let front, rear, absPulsed = false
  // No foot brake and already rolling synchronously: do not spend hundreds of
  // tiny stiffness substeps on a parked car (or a steady straight-line cruise).
  if (demand === 0 && Math.abs(state.front.angularSpeed * p.radius - wheelContactReference(velocity, contact.front)) < .00001
      && Math.abs(state.rear.angularSpeed * p.radius - wheelContactReference(velocity, contact.rear)) < .00001) {
    state.loadDeceleration *= Math.exp(-duration / .055)
    for (const axleName of ['front', 'rear']) {
      const axle = state[axleName]
      axle.angularSpeed = wheelContactReference(velocity, contact[axleName]) / p.radius
      axle.pressure = Math.min(1, axle.pressure + duration * 12)
      axle.absActive = false
      axle.lastSlip = 0
    }
    remaining = 0
  }
  while (remaining > 1e-9) {
    const normal = wheelAxleLoads(p, velocity, state.loadDeceleration)
    // Explicit tyre stiffness gets high near a stop. An adaptive bounded step
    // keeps wheel inertia stable at 30/60/120 Hz without a render-frame filter.
    const stiffest = Math.max(normal.front, normal.rear) * p.peakMu * mu
    const stableStep = .38 * rotationalMass * Math.max(velocity, 1.5) * PEAK_SLIP / stiffest
    const dt = Math.min(remaining, 1 / 240, Math.max(1 / 5000, stableStep))
    const absEnabled = abs > .001 && demand > 0 && velocity > LOW_SPEED_ABS_CUTOFF
    for (const axleName of ['front', 'rear']) {
      const axle = state[axleName]
      const referenceSpeed = wheelContactReference(velocity, contact[axleName])
      const slip = (referenceSpeed - axle.angularSpeed * p.radius) / Math.max(referenceSpeed, 1.5)
      if (absEnabled) {
        const target = .27 - .125 * abs
        const recovering = slip < finite(axle.lastSlip, slip) - dt * .55
        const releasing = slip > target + .025 && !recovering
        axle.absActive = releasing
        // Strength is actual hydraulic authority, not just a slip threshold.
        // 5% may shed at most 5% of requested pressure and does it slowly;
        // even severe slip cannot silently invoke full-strength emergency ABS.
        // The pedal request and tyre force law remain unchanged. Low settings
        // therefore permit genuine lock when the remaining torque is excessive.
        const minimumPressure = 1 - abs
        axle.pressure = Math.max(minimumPressure, axle.pressure)
        // Actual feedback: excess slip releases hydraulic pressure; recovering
        // wheel speed permits pressure to rebuild, independently on each axle.
        axle.pressure = releasing
          ? Math.max(minimumPressure, axle.pressure - dt * abs * (slip > .55 ? 75 : 15 + 16 * abs))
          : slip < target - .025
            ? Math.min(1, axle.pressure + dt * (3 + 5 * abs))
            : axle.pressure
        absPulsed ||= releasing
      } else {
        axle.absActive = false
        axle.pressure = demand > 0 ? 1 : Math.min(1, axle.pressure + dt * 12)
      }
      axle.lastSlip = slip
    }
    front = axleSnapshot(state.front, velocity, p, normal.front, mu, lateral.front, torque.front, absEnabled, contact.front)
    rear = axleSnapshot(state.rear, velocity, p, normal.rear, mu, lateral.rear, torque.rear, absEnabled, contact.rear)
    const longitudinalForce = front.force + rear.force
    const deceleration = Math.max(0, longitudinalForce / p.mass)
    state.loadDeceleration += (deceleration - state.loadDeceleration) * (1 - Math.exp(-dt / .055))
    for (const axleName of ['front', 'rear']) {
      const axle = state[axleName]
      const sample = axleName === 'front' ? front : rear
      const wheelTorque = sample.wheelForce * p.radius - torque[axleName] * axle.pressure
      axle.angularSpeed = Math.max(0, axle.angularSpeed + wheelTorque / p.inertia * dt)
      // Only slip work (force × relative patch speed), not all brake work,
      // contributes additional abrasion. Caller decides consumption enablement.
      if (braking) slipEnergy += sample.slipWorkRate * dt
    }
    if (braking) velocity = Math.max(0, velocity - deceleration * dt)
    if (velocity < .22 && demand > 0) {
      velocity = 0
      state.front.angularSpeed = 0
      state.rear.angularSpeed = 0
      state.loadDeceleration = 0
      remaining = 0
    } else remaining -= dt
  }
  // Recompute telemetry from final wheel state instead of a stale substep.
  const finalLoads = wheelAxleLoads(p, velocity, state.loadDeceleration)
  const absEnabled = abs > .001 && demand > 0 && velocity > LOW_SPEED_ABS_CUTOFF
  front = axleSnapshot(state.front, velocity, p, finalLoads.front, mu, lateral.front, torque.front, absEnabled, contact.front)
  rear = axleSnapshot(state.rear, velocity, p, finalLoads.rear, mu, lateral.rear, torque.rear, absEnabled, contact.rear)
  state.lastSpeed = velocity
  return {
    state, speed: sign * velocity,
    deceleration: duration > 0 ? (initialSpeed - velocity) / duration : 0,
    front, rear, absActive: absEnabled && (absPulsed || front.absActive || rear.absActive),
    slipEnergy, // Joules this call, aggregated across four contact patches.
  }
}
