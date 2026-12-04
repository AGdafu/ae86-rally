import { formulaBrakeVelocity, roadBrakeVelocity } from './road-braking.js'
import { createWheelBrakeState, stepWheelBrakes } from './wheel-braking.js'

// Straight and level, with the player's current tyres and a full pedal input.
// Use the same hydraulic demand, pressure ramp and axle solver as driving.
export function estimateBrakeDistance({ model, tuning }, setup, grip) {
  const dt = 1 / 60
  let speed = 100 / 3.6, distance = 0, pedal = 0
  let wheels = createWheelBrakeState(speed, model)
  while (speed > .18) {
    pedal += (1 - pedal) * (1 - Math.exp(-dt * (tuning.brakeInputRate ?? 12)))
    const request = tuning.brakeDeceleration
      ? formulaBrakeVelocity(speed, .001, { deceleration: tuning.brakeDeceleration,
          lowSpeedScale: tuning.lowSpeedBrakeScale, force: setup.brakeForce, pedal, speedKmh: speed * 3.6 })
      : roadBrakeVelocity(speed, .001, tuning.roadBrakeDeceleration, setup.brakeForce)
    const result = stepWheelBrakes(wheels, { model, speed, delta: dt, grip,
      requestedDeceleration: (speed - request) / .001, bias: setup.brakeBias, absStrength: setup.absIntervention })
    distance += (speed + result.speed) * .5 * dt
    speed = result.speed
    wheels = result.state
  }
  return Math.round(distance)
}
