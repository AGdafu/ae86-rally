import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createDriveInputStore } from '../dist/drive-input.js'
import { createRunner } from './brake-runtime-harness.mjs'

const source = readFileSync(new URL('../dist/rally.jsx', import.meta.url), 'utf8')
const hook = source.indexOf('function useDriveControls(')
const begin = source.indexOf('  useEffect(() => {', hook) + '  useEffect(() => {'.length
const end = source.indexOf('  }, [active, bindings, onCameraToggle])', begin)
assert.ok(hook > 0 && end > begin)
const events = () => {
  const listeners = new Map()
  return {
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn) },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn) },
    emit(type, event = {}) { for (const fn of listeners.get(type) || []) fn(event) },
    count() { return [...listeners.values()].reduce((sum, set) => sum + set.size, 0) },
  }
}
class Target {
  constructor(ui = false) { this.ui = ui; this.captures = [] }
  closest() { return this.ui ? this : null }
  setPointerCapture(id) { this.captures.push(id) }
}
function harness() {
  const state = { current: { forward: false, back: false, drift: false, left: false, backPulse: 0 } }
  const inputStore = createDriveInputStore(state.current), window = events(), document = events()
  document.visibilityState = 'visible'
  const bindings = { forward: 'KeyW', back: 'Mouse2', drift: 'Space', left: 'KeyA' }
  const setup = new Function('state', 'inputStore', 'active', 'bindings', 'onCameraToggle', 'normalizeCode', 'window', 'document', 'Element', 'lastSideButtonEventAt', 'performance',
    source.slice(begin, end))
  const cleanup = setup(state, inputStore, true, bindings, () => {}, c => c, window, document, Target, { current: 0 }, { now: () => 0 })
  const canvas = new Target(), ui = new Target(true)
  const emit = (type, properties = {}) => window.emit(type, { target: canvas, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}, ...properties })
  return { state: state.current, inputStore, window, document, canvas, ui, emit, cleanup }
}

test('real input listeners capture a mouse brake and recover a missed release from the physical button mask', () => {
  const h = harness()
  h.emit('keydown', { code: 'KeyW' })
  h.emit('pointerdown', { pointerType: 'mouse', pointerId: 1, button: 2, buttons: 2 })
  h.emit('mousedown', { button: 2, buttons: 2 })
  assert.equal(h.state.backPulse, 1, 'pointerdown + compatibility mousedown are one brake press')
  assert.deepEqual(h.canvas.captures, [1], 'canvas captures release even when the cursor leaves it')
  h.emit('pointermove', { pointerType: 'mouse', buttons: 2 })
  assert.equal(h.state.back, true, 'an actually held brake still wins over W')
  // Deliberately omit pointerup/mouseup, reproducing the intermittent path.
  h.emit('mousemove', { target: h.ui, buttons: 0 })
  assert.equal(h.state.back, false)
  assert.equal(h.state.forward, true, 'held W survives recovery without a second keydown')
  h.cleanup()
  assert.equal(h.window.count() + h.document.count(), 0)
})

test('W-after-brake regression drives the production motor loop, not only an input flag', () => {
  const h = harness(), car = createRunner({ speedKmh: 35 })
  car.scope.gear.mode = 1
  h.emit('keydown', { code: 'KeyW' })
  h.emit('pointerdown', { pointerType: 'mouse', pointerId: 1, button: 2, buttons: 2 })
  let sample
  for (let i = 0; i < 180; i++) sample = car.step({ gas: h.state.forward, brake: h.state.back })
  assert.equal(sample.speedKmh, 0)
  // The old implementation stayed here forever: W true + stale brake true.
  for (let i = 0; i < 12; i++) sample = car.step({ gas: h.state.forward, brake: h.state.back })
  assert.equal(sample.speedKmh, 0)
  h.emit('pointermove', { pointerType: 'mouse', buttons: 0 })
  for (let i = 0; i < 15; i++) sample = car.step({ gas: h.state.forward, brake: h.state.back })
  assert.ok(sample.speedKmh > 10, 'physical release must restore motor output without R or re-pressing W')
  assert.equal(sample.brakes.front.brakeTorque, 0)
  assert.equal(sample.brakes.rear.brakeTorque, 0)
  h.cleanup()
})

test('unpressed touch release and cancelling a different pointer cannot cancel keyboard W', () => {
  const h = harness()
  h.emit('keydown', { code: 'KeyW' })
  h.inputStore.set('forward', 'touch:12:forward', false)
  assert.equal(h.state.forward, true)
  h.inputStore.set('left', 'touch:10:left', true)
  h.inputStore.set('forward', 'touch:12:forward', true)
  h.emit('pointercancel', { pointerType: 'touch', pointerId: 10 })
  assert.equal(h.state.left, false)
  assert.equal(h.state.forward, true)
  h.emit('keyup', { code: 'KeyW' })
  assert.equal(h.state.forward, true, 'a still-held touch accelerator must survive keyboard release')
  h.inputStore.set('forward', 'touch:12:forward', false)
  assert.equal(h.state.forward, false)
  h.cleanup()
})

test('real mouse release over UI is accepted, UI press stays inert and touch snapshots do not clear a mouse brake', () => {
  const h = harness()
  h.emit('pointerdown', { pointerType: 'mouse', pointerId: 1, button: 2, buttons: 2 })
  h.emit('pointermove', { pointerType: 'touch', buttons: 0 })
  assert.equal(h.state.back, true)
  h.emit('mousemove', { buttons: 0, sourceCapabilities: { firesTouchEvents: true } })
  assert.equal(h.state.back, true)
  h.emit('pointerup', { target: h.ui, pointerType: 'mouse', button: 2, buttons: 0 })
  assert.equal(h.state.back, false)
  h.emit('pointerdown', { target: h.ui, pointerType: 'mouse', pointerId: 1, button: 2, buttons: 2 })
  assert.equal(h.state.back, false)
  h.cleanup()
})

test('middle/right button masks, intentional pedal overlap, aliases and pulses keep their own semantics', () => {
  const values = { back: false, forward: false, boost: false, backPulse: 0 }, store = createDriveInputStore(values)
  store.set('forward', 'key:KeyW', true)
  store.set('back', 'key:KeyS', true)
  store.set('back', 'mouse:Mouse2', true)
  store.set('boost', 'mouse:Mouse1', true)
  store.reconcileMouseButtons(2)
  assert.equal(values.boost, false, 'middle button is bit 4, not bit 2')
  assert.equal(values.back, true)
  store.reconcileMouseButtons(0)
  assert.equal(values.back, true, 'physical keyboard brake remains held')
  store.set('back', 'key:KeyS', false)
  assert.equal(values.back, false)
  assert.equal(values.forward, true)
  assert.equal(values.backPulse, 1)
  store.set('back', 'mouse:Mouse2', true)
  assert.equal(values.backPulse, 2, 'a deliberate second brake tap still counts for reverse')
})

test('blur/hidden state clears all held sources but does not create pedal taps; controls can resume cleanly', () => {
  const h = harness()
  for (const reason of ['blur', 'hidden']) {
    h.emit('keydown', { code: 'KeyW' })
    h.emit('pointerdown', { pointerType: 'mouse', pointerId: 1, button: 2, buttons: 2 })
    const pulse = h.state.backPulse
    if (reason === 'blur') h.emit('blur')
    else { h.document.visibilityState = 'hidden'; h.document.emit('visibilitychange') }
    assert.equal(h.state.forward, false)
    assert.equal(h.state.back, false)
    assert.equal(h.state.backPulse, pulse)
    h.document.visibilityState = 'visible'
    h.emit('keydown', { code: 'KeyW' })
    assert.equal(h.state.forward, true)
  }
  h.cleanup()
})
