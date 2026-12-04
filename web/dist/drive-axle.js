// Quasi-steady driven tyres. Loads and forces are expressed per unit vehicle
// mass so the result can feed the existing longitudinal acceleration controller.
export function rearDriveAxle(speed, yaw, lateralLoad, demand, grip, lock, profile) {
  const halfTrack = .789
  const halfDrive = demand / 2
  const lateralG = lateralLoad / 9.81 // positive when cornering left
  const transfer = Math.max(-.78, Math.min(.78, lateralG * .46))
  const rearWeight = 1 - profile.staticFront + profile.cgWheelbase * demand / 9.81
  // The powertrain already includes tyre, weather and surface acceleration.
  // Keep its straight-line calibration and spend that budget under lateral load.
  const straightCapacity = Math.max(halfDrive, 9.81 * profile.peakMu * grip * rearWeight / 2)
  const lateralUse = Math.min(.9, Math.abs(lateralG) / (profile.peakMu * grip))
  const remaining = straightCapacity * Math.sqrt(1 - lateralUse ** 2)
  const leftCapacity = remaining * (1 - transfer), rightCapacity = remaining * (1 + transfer)
  const leftPath = speed - yaw * halfTrack, rightPath = speed + yaw * halfTrack
  const slipScale = Math.max(2, speed)
  function tyreSpeed(path, torque, capacity) {
    const load = torque / capacity
    return path + slipScale * (.09 * Math.min(load, 1) + .7 * Math.max(0, load - 1))
  }
  // The clutch transfers torque from the faster wheel to the slower one.
  // Solve for equal speed, bounded by the available power-side clutch torque.
  const limit = lock * halfDrive
  let lo = -limit, hi = limit
  for (let i = 0; i < 12 && hi > lo; i++) {
    const transferTorque = (lo + hi) / 2
    const difference = tyreSpeed(leftPath, halfDrive - transferTorque, leftCapacity)
      - tyreSpeed(rightPath, halfDrive + transferTorque, rightCapacity)
    if (Math.abs(difference) < .00001) lo = hi = transferTorque
    else if (difference > 0) lo = transferTorque
    else hi = transferTorque
  }
  const transferTorque = (lo + hi) / 2
  const leftTorque = halfDrive - transferTorque, rightTorque = halfDrive + transferTorque
  const leftForce = Math.min(leftCapacity, leftTorque), rightForce = Math.min(rightCapacity, rightTorque)
  return {
    acceleration: leftForce + rightForce,
    yawAcceleration: (rightForce - leftForce) * halfTrack * profile.mass / profile.yawInertia,
    leftSpeed: tyreSpeed(leftPath, leftTorque, leftCapacity),
    rightSpeed: tyreSpeed(rightPath, rightTorque, rightCapacity),
  }
}

// Compare the rolling lateral reserve of each axle to its reserve under the
// baseline hydraulic split at the same pedal demand. Sliding uses the game's
// existing locked-tyre solver instead.
export function rollingBrakeBalance(front, rear) {
  // Recover the master-cylinder split upstream of independent ABS pulses.
  if (!front.pressure || !rear.pressure) return 1
  const frontRequest = front.brakeTorque / front.pressure
  const rearRequest = rear.brakeTorque / rear.pressure
  if (!frontRequest || !rearRequest) return 1
  const bias = frontRequest / (frontRequest + rearRequest)
  if (Math.abs(bias - .6) < 1e-6) return 1
  const reserve = use => Math.sqrt(Math.max(0, 1 - Math.min(1, use) ** 2))
  const frontUse = Math.abs(front.force) / front.frictionCapacity
  const rearUse = Math.abs(rear.force) / rear.frictionCapacity
  const frontChange = reserve(frontUse) - reserve(frontUse * .6 / bias)
  const rearChange = reserve(rearUse) - reserve(rearUse * .4 / (1 - bias))
  const rolling = 1 - Math.max(front.slidingWeight, rear.slidingWeight)
  return 1 + rolling * Math.max(-.30, Math.min(.30, .65 * (frontChange - rearChange)))
}
