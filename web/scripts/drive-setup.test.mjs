import test from 'node:test'
import assert from 'node:assert/strict'
import { rearDriveAxle } from '../dist/drive-axle.js'
import { estimateBrakeDistance } from '../dist/setup-braking.js'
import { getWheelBrakeProfile } from '../dist/wheel-braking.js'
import { configs, createRunner } from './brake-runtime-harness.mjs'
import { garage, createGearedRunner } from './gearing-runtime-harness.mjs'

test('power lock couples driven wheels and recovers usable outside traction in a loaded corner', () => {
  const axle = (yaw, load, lock) => rearDriveAxle(16, yaw, load, 7, .65, lock, getWheelBrakeProfile('ae86'))
  const open = axle(.8, 8, 0), locked = axle(.8, 8, 1), mirror = axle(-.8, -8, 1)
  assert.ok(open.leftSpeed - open.rightSpeed > 1)
  assert.ok(Math.abs(locked.leftSpeed - locked.rightSpeed) < .02)
  assert.ok(locked.acceleration > open.acceleration && locked.acceleration <= 7)
  assert.equal(locked.leftSpeed, mirror.rightSpeed)
  assert.equal(locked.yawAcceleration, -mirror.yawAcceleration)
  assert.deepEqual(axle(0, 0, 0), axle(0, 0, 1))
})

test('road cars distinguish rolling front and rear brake balance before lock', () => {
  for (const model of ['ae86', 'delta_loose']) {
    const headings = [.45, .6, .7].map(bias => {
      const run = createRunner({ model, speedKmh: 90, bias, abs: .75 })
      let angle = 0
      for (let i = 0; i < 24; i++) {
        const frame = run.step({ steering: .6, brake: true })
        assert.ok(!frame.brakes.front.locked && !frame.brakes.rear.locked)
        angle += frame.yaw / 60
      }
      return angle
    })
    assert.ok(headings[0] > headings[1] + .025 && headings[1] > headings[2] + .025)
  }
})

test('garage braking reference responds to pressure and grip for all cars', () => {
  for (const config of Object.values(configs)) {
    const stop = (force, grip) => estimateBrakeDistance(config, { brakeForce: force, brakeBias: .6, absIntervention: .75 }, grip)
    assert.ok(stop(.6, 1) > stop(1, 1))
    assert.ok(stop(1, .4) > stop(1, 1))
  }
})

test('AE86 default dry tyre targets match the gearbox and the garage to one decimal place', () => {
  for (const [tire, target] of Object.entries({ hard: '3.4', mediumSoft: '3.6', soft: '3.7', fullWet: '4.0' })) {
    const car = createGearedRunner({ model: 'ae86', tire })
    const prediction = garage.estimateStraightLine(configs.ae86, { gearRatio: 1, tireCompound: tire })
    let firstHundred
    for (let i = 0; i < 400 && !firstHundred; i++) {
      const sample = car.step()
      if (sample.speedKmh >= 100) firstHundred = sample.time
    }
    assert.equal(firstHundred.toFixed(1), target, tire)
    assert.equal(prediction.acceleration.toFixed(1), target, tire)
  }
})
