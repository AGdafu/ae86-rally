import test from 'node:test'
import assert from 'node:assert/strict'
import { createGearedRunner, estimate, speedLimit } from './gearing-runtime-harness.mjs'
import { configs } from './brake-runtime-harness.mjs'
import * as gearing from '../dist/gearing.js'

function accelerate(ratio, fps = 60, seconds = 30, input = {}, model = 'ae86') {
  const car = createGearedRunner({ ratio, fps, model })
  const reached = {}, shifts = []
  let sample, priorGear = 1, lastShift = 0
  for (let i = 0; i < seconds * fps; i++) {
    sample = car.step(input)
    for (const speed of [60, 100, 120, 140, 160, 200, 230, 260]) if (reached[speed] == null && sample.speedKmh >= speed) reached[speed] = sample.time
    if (sample.gear !== priorGear) {
      shifts.push({ time: sample.time, speed: sample.speedKmh, gear: sample.gear, duration: sample.time - lastShift })
      priorGear = sample.gear; lastShift = sample.time
    }
  }
  return { ...sample, reached, shifts }
}
test('AE86 short gearing really gains acceleration at the SAME speed endpoints', () => {
  const short = accelerate(.85), base = accelerate(1), tall = accelerate(1.15)
  for (const speed of [60, 100, 120]) {
    assert.ok(short.reached[speed] < base.reached[speed], `${speed}: short must be quicker than base`)
    assert.ok(base.reached[speed] < tall.reached[speed], `${speed}: tall must give up acceleration`)
  }
  assert.ok(short.reached[100] < base.reached[100] * .85)
  assert.ok(base.reached[100] > 3.5 && base.reached[100] < 3.85, 'keep default 0–100 close to the established ~3.7 s')
  assert.equal(short.reached[140], undefined, 'short gearing has a real top-speed tradeoff')
  assert.ok(tall.reached[160] < 13, 'tall gearing must actually pass the old 154.8 km/h gear ceiling')
  for (const [ratio, result] of [[.85, short], [1, base], [1.15, tall]]) {
    assert.ok(result.speedKmh <= speedLimit(ratio))
    assert.ok(result.speedKmh > speedLimit(ratio) - 2, 'only real rolling/body drag separates speed from the limit')
    assert.equal(result.gear, 5)
    assert.equal(result.shifts.length, 4, 'no repeated automatic shift hunting')
  }
})
test('garage estimate uses the production AE86 power and shift rules', () => {
  for (let ratio = .85; ratio <= 1.151; ratio += .025) {
    const result = accelerate(ratio, 60, 8)
    assert.ok(Math.abs(result.reached[100] - estimate(ratio)) < .12, `ratio ${ratio}`)
  }
})
test('AE86 rev limits and up/down shift speeds scale together; minimum wait no longer dominates', () => {
  for (const ratio of [.85, 1, 1.15]) {
    assert.equal(gearing.getRatioGearTopScale(ratio, configs.ae86), gearing.getRatioShiftSpeedScale(ratio, configs.ae86))
    assert.equal(gearing.getMinimumGearTime(1.9, ratio, configs.ae86), .2)
    const result = accelerate(ratio, 60, 8)
    for (const shift of result.shifts) assert.ok(shift.duration > .2)
  }
})
test('FE and Rally gear limits, wheel force and shift points use the SAME ratio setting', () => {
  for (const model of ['fe_redline', 'delta_loose']) for (const ratio of [.85, 1, 1.15]) {
    const config = configs[model]
    assert.equal(gearing.getRatioGearTopScale(ratio, config), gearing.getRatioTopSpeedScale(ratio))
    assert.equal(gearing.getRatioAccelerationScale(ratio, config), gearing.getRatioTopSpeedScale(ratio) ** -3)
    assert.equal(gearing.getRatioShiftSpeedScale(ratio, config), gearing.getRatioGearTopScale(ratio, config))
    assert.equal(gearing.getMinimumGearTime(1.9, ratio, config, 1.0275, .78), .2 * 1.0275 * .78)
  }
})

test('Rally and FE short/base/tall gains are measured at equal speed, not different finish speeds', () => {
  for (const model of ['delta_loose', 'fe_redline']) {
    const short = accelerate(.85,60,35,{},model), base = accelerate(1,60,35,{},model), tall = accelerate(1.15,60,35,{},model)
    for (const target of [60,100,120,160]) {
      assert.ok(short.reached[target] < base.reached[target], `${model} ${target}: short beats base`)
      assert.ok(base.reached[target] < tall.reached[target], `${model} ${target}: base beats tall`)
    }
    assert.ok(Math.abs(base.reached[100] - (model === 'delta_loose' ? 2.30 : 2.23)) < .12, 'retain established default 0–100 performance')
    assert.ok(tall.speedKmh > base.speedKmh && base.speedKmh > short.speedKmh)
    assert.ok(model === 'delta_loose' ? tall.reached[200] < 12 : tall.reached[260] < 19)
  }
})

test('all 13 Rally/FE ratios actually reach sixth without 5/6 hunting, and garage agrees with live 0–100', () => {
  for (const model of ['delta_loose','fe_redline']) for (let tick=0;tick<=12;tick++) {
    const ratio = .85 + tick * .025, result = accelerate(ratio,60,35,{},model)
    assert.equal(result.gear,6,`${model}/${ratio}`)
    assert.deepEqual(result.shifts.map(shift => shift.gear),[2,3,4,5,6], 'one clean pass through every forward gear')
    assert.ok(result.speedKmh <= speedLimit(ratio,model))
    assert.ok(result.speedKmh > speedLimit(ratio,model) - 2.5, 'actual terminal speed must approach the displayed ceiling')
    assert.ok(Math.abs(result.reached[100] - estimate(ratio,model)) < .1, `${model}/${ratio}: UI estimator diverged`)
  }
})

test('Rally/FE 0–100, 0–160 and shift count stay stable at 30/60/120/240 FPS', () => {
  for (const model of ['delta_loose','fe_redline']) for (const ratio of [.85,1,1.15]) {
    const results = [30,60,120,240].map(fps => accelerate(ratio,fps,20,{},model))
    for (const speed of [100,160]) {
      const times = results.map(result => result.reached[speed])
      assert.ok(Math.max(...times) - Math.min(...times) < .25, `${model}/${ratio}/${speed}`)
    }
    for (const result of results) assert.equal(result.shifts.length,5)
  }
})

test('Rally/FE boost and manual gear lock still work without bypassing the new rev limits', () => {
  for (const model of ['delta_loose','fe_redline']) for (const ratio of [.85,1,1.15]) {
    const normal = accelerate(ratio,60,25,{},model), boosted = accelerate(ratio,60,25,{boost:true},model)
    assert.ok(boosted.reached[100] < normal.reached[100])
    assert.deepEqual(boosted.shifts.map(shift => shift.gear),[2,3,4,5,6])
    assert.ok(boosted.speedKmh <= speedLimit(ratio,model))
    const locked = createGearedRunner({model,ratio,initialGear:3,speedKmh:90})
    locked.scope.gear.locked = true
    for (let i=0;i<120;i++) assert.equal(locked.step().gear,3,'explicit gear lock must be respected')
  }
})
test('AE86 acceleration remains stable at 30/60/120/240 FPS and steering slows instead of adding energy', () => {
  for (const ratio of [.85, 1, 1.15]) {
    const times = [30, 60, 120, 240].map(fps => accelerate(ratio, fps, 8).reached[100])
    assert.ok(Math.max(...times) - Math.min(...times) < .20)
  }
  assert.ok(accelerate(1, 60, 5, { steering: 1 }).speedKmh < accelerate(1, 60, 5).speedKmh)
  const overspeed = gearing.stepAe86Drive(40, 30, 30, 8, 1 / 60)
  assert.ok(overspeed < 40 && overspeed > 30, 'downshifts shed speed smoothly, not a teleport to the new cap')
})
