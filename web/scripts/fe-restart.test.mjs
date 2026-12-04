import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { createRunner, configs } from './brake-runtime-harness.mjs'
import { shouldRestoreFeLaunchGear } from '../dist/fe-launch.js'
import { createDriveInputStore } from '../dist/drive-input.js'
import { getMinimumGearTime, getUpshiftSpeedKmh, getDownshiftSpeedKmh } from '../dist/gearing.js'

const source = readFileSync(new URL('../dist/rally.jsx', import.meta.url), 'utf8')
const updateStart = source.indexOf('    const update = (event, value, inputCode = event.code) => {', source.indexOf('function useDriveControls'))
const updateEnd = source.indexOf('    const keyboardCode = ', updateStart)
function inputHarness(legacy = false) {
  const state = { current: { back: false, backPulse: 0 } }
  const code = source.slice(updateStart, updateEnd)
  const compiled = legacy ? code.replace("if (value && inputCode?.startsWith('Mouse')", "if (inputCode?.startsWith('Mouse')") : code
  const update = new Function('state', 'active', 'isInterfaceTarget', 'getControl', 'normalizeCode', 'lastSideButtonEventAt', 'onCameraToggle', 'inputStore',
    `${compiled}; return update`)(state, true, e => e.interface, c => c === 'Mouse2' ? 'back' : null, c => c, { current: 0 }, () => {}, createDriveInputStore(state.current))
  return { state, update }
}
const event = target => ({ interface: target, preventDefault() {} })

test('actual mouse input reproduces the old stuck brake and releases correctly even over a UI button', () => {
  const legacy = inputHarness(true), current = inputHarness()
  for (const input of [legacy, current]) {
    input.update(event(false), true, 'Mouse2')
    assert.equal(input.state.current.back, true)
    input.update(event(true), false, 'Mouse2')
  }
  assert.equal(legacy.state.current.back, true, 'old guard swallowed mouse-up and held the brake')
  assert.equal(current.state.current.back, false, 'release over UI must clear the driving input')
  current.update(event(true), true, 'Mouse2')
  assert.equal(current.state.current.back, false, 'a UI mouse-down must still not drive')
  assert.ok(source.includes("window.addEventListener('pointercancel', cancelPointer, true)"))
  assert.ok(source.includes("window.removeEventListener('pointercancel', cancelPointer, true)"))
})

const object = (start, end) => new Function(`return (${source.slice(source.indexOf(start) + start.length, source.indexOf(end)).trim()})`)()
const BASE_AUTO_SHIFT = object('const BASE_AUTO_SHIFT = ', '\n\nconst LOW_RPM_POWER_FLOOR')
const BASE_GEAR_TUNING = object('const BASE_GEAR_TUNING = ', '\n\nconst BASE_AUTO_SHIFT')
const start = source.indexOf('      const gear = gearState.current', source.indexOf('function RallyCar('))
const end = source.indexOf('      const throttleSteerRate = ', start)
const gearBlock = source.slice(start, end)
assert.ok(start > 0 && end > start)
const execute = new Function('scope', `with(scope) { ${gearBlock}; return { forwardThrottle, reverseThrottle, braking } }`)

function gearScope(model = 'fe_redline', mode = 6) {
  return {
    gearState: { current: { mode, locked: false, enteredAt: 0, shiftUntil: 1.5, manualUntil: 1.8,
      backPulse: 0, downshiftPulse: 0, upshiftPulse: 0, gearLockPulse: 0, headlightsPulse: 0, lastBackTap: -10 } },
    velocity: { x: 0, y: 0, z: 0 }, forward: { x: 0, z: -1 }, right: { x: 1, z: 0 },
    input: { forward: true, back: false, drift: false, backPulse: 0, downshiftPulse: 0, upshiftPulse: 0, gearLockPulse: 0, headlightsPulse: 0 },
    driveConfig: configs[model], tuning: configs[model].tuning, lastSpeed: { current: 0 }, brakeLightsRef: { current: false },
    setBrakeLightsOn() {}, setHeadlightsOn() {}, RESOURCE_SYSTEM_ENABLED: true, fuel: { current: 1 },
    state: { clock: { elapsedTime: .2 } }, BASE_AUTO_SHIFT, THREE, maxGear: configs[model].maxGear,
    surfaceSpeed: 1, ratioGearTopScale: 1, ratioShiftScale: 1, gearRatio: 1, tireShiftScale: 1, shouldRestoreFeLaunchGear, getMinimumGearTime, getUpshiftSpeedKmh, getDownshiftSpeedKmh, BASE_GEAR_TUNING,
  }
}

test('production FE automatic stop restart clears a stale high gear/shift delay without using reverse', () => {
  for (const mode of [2, 4, 6]) {
    const scope = gearScope('fe_redline', mode), result = execute(scope)
    assert.equal(scope.gearState.current.mode, 1)
    assert.equal(scope.gearState.current.shiftUntil, scope.state.clock.elapsedTime)
    assert.equal(result.forwardThrottle, true)
    assert.equal(result.braking, false)
    // The production driving clock never rewinds on restart. Previously this
    // harness set .2 once, then rewound to .016 on the next step, accidentally
    // reinstating a shift delay; the old huge launch impulse masked the error.
    const car = createRunner({ speedKmh: 0, elapsedTime: scope.state.clock.elapsedTime })
    car.scope.gear = scope.gearState.current
    car.scope.state.clock.elapsedTime = scope.state.clock.elapsedTime
    let sample
    for (let i = 0; i < 15; i++) sample = car.step({ brake: false, gas: true })
    assert.ok(sample.time > scope.state.clock.elapsedTime)
    assert.ok(sample.speedKmh > 10, 'forward must actually launch, not only display A1')
  }
})

test('restart protection respects brake, explicit gear lock/manual shift, fuel and the other cars', () => {
  for (const model of ['ae86', 'delta_loose']) {
    const scope = gearScope(model)
    execute(scope)
    assert.equal(scope.gearState.current.mode, 6)
    assert.equal(scope.gearState.current.shiftUntil, 1.5)
  }
  const locked = gearScope(); locked.gearState.current.locked = true
  execute(locked); assert.equal(locked.gearState.current.mode, 6)
  const braking = gearScope(); braking.input.back = true
  assert.equal(execute(braking).braking, true); assert.equal(braking.gearState.current.mode, 6)
  const manual = gearScope(); manual.input.downshiftPulse = 1
  execute(manual); assert.equal(manual.gearState.current.mode, 5)
  const empty = gearScope(); empty.fuel.current = 0
  assert.equal(execute(empty).forwardThrottle, false); assert.equal(empty.gearState.current.mode, 6)
})
