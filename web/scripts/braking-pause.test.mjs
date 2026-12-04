import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {advanceDrivingClock} from '../dist/driving-clock.js'
import {roadBrakeVelocity,formulaBrakeVelocity,applyShiftCoast,validSkidSpan} from '../dist/road-braking.js'
const source=readFileSync(new URL('../dist/rally.jsx',import.meta.url),'utf8')
const readObject=(start,end)=>new Function(`return (${source.slice(source.indexOf(start)+start.length,source.indexOf(end)).trim()})`)()
const base=readObject('const AE86_BEGINNER_TUNING = ','\n\nconst DRIVE_CONFIGS')
const configs=new Function('AE86_BEGINNER_TUNING','HEADLIGHT_PROFILES',`return (${source.slice(source.indexOf('const DRIVE_CONFIGS = ')+22,source.indexOf('\nconst DEFAULT_CAR_SETUP')).trim()})`)(base,{halogen:{},led:{}})

test('AE86 and Rally1 retain their v174 linear braking calibration',()=>{
  assert.equal(configs.ae86.tuning.brakeResponse,5.1*.5)
  assert.equal(configs.delta_loose.tuning.brakeResponse,4.9*.5)
  assert.equal(configs.ae86.tuning.roadBrakeDeceleration,16)
  assert.equal(configs.delta_loose.tuning.roadBrakeDeceleration,15.4)
  for(const car of [configs.ae86,configs.delta_loose]){
    const a=car.tuning.roadBrakeDeceleration
    for(const fps of [30,60,120])for(const speed of [20,60,100,150]){
      let v=speed/3.6,time=0
      while(v>0 && time<10){v=roadBrakeVelocity(v,1/fps,a);time+=1/fps;assert.ok(v>=0)}
      assert.equal(v,0)
      if(speed===20)assert.ok(time<.38,'low-speed brake does not drag on')
      if(speed===100)assert.ok(time>1.5 && time<1.85)
    }
    for(const kmh of [40,80,140])assert.ok(Math.abs((kmh/3.6-roadBrakeVelocity(kmh/3.6,.1,a))-a*.1)<1e-9)
    assert.equal(roadBrakeVelocity(.1,1/30,a),0)
    assert.equal(roadBrakeVelocity(0,1/60,a),0)
  }
})

const simulateFormulaStop=(tuning,start,end,fps,force=1)=>{
  let speed=start/3.6,pedal=0,time=0,distance=0
  const dt=1/fps
  while(speed>end/3.6 && time<30){
    pedal+=(1-pedal)*Math.min(1,dt*tuning.brakeInputRate)
    const next=formulaBrakeVelocity(speed,dt,{deceleration:tuning.brakeDeceleration,lowSpeedScale:tuning.lowSpeedBrakeScale,pedal,force})
    distance+=(speed+next)*.5*dt;time+=dt;speed=next
  }
  return {time,distance,speed}
}
test('FE circuit brake cuts high-speed stopping distance without instant stopping',()=>{
  const tuning=configs.fe_redline.tuning
  const old={brakeDeceleration:13.5,brakeInputRate:3.8,lowSpeedBrakeScale:.34}
  assert.equal(tuning.brakeDeceleration,22 * 1.2)
  assert.equal(tuning.brakeInputRate,6.5)
  // v182 sets base turn to 1.0, preserving the v181 pedal/hold calibration.
  assert.equal(tuning.normalTurnScale,1.0)
  assert.equal(tuning.brakeSteerBoost,2.4)
  assert.equal(tuning.brakeGripBoost,1.15)
  assert.equal(tuning.maxYawRateHigh,1.05)
  assert.equal(tuning.throttleTurnScale,.72)
  assert.equal(tuning.handbrakeDrag,.38)
  for(const [start,end] of [[240,80],[200,60],[100,0]]){
    const baseline=simulateFormulaStop(old,start,end,60)
    const results=[30,60,120].map(fps=>simulateFormulaStop(tuning,start,end,fps))
    for(const result of results){
      assert.ok(result.distance<baseline.distance*.68)
      assert.ok(result.time>.6)
      assert.ok(result.speed>=0)
    }
    assert.ok(Math.max(...results.map(r=>r.distance))-Math.min(...results.map(r=>r.distance))<2)
  }
  assert.equal(formulaBrakeVelocity(.1,.1,{deceleration:22}),0)
  assert.equal(formulaBrakeVelocity(0,.1,{deceleration:22}),0)
  assert.ok(formulaBrakeVelocity(40,1/60,{deceleration:22,pedal:.1})>39)
  const dry=simulateFormulaStop(tuning,200,60,60,1),wet=simulateFormulaStop(tuning,200,60,60,.7)
  assert.ok(wet.distance>dry.distance,'existing wet-weather braking penalty retained')
})
test('wheel braking cannot be overwritten by shift coasting on any car',()=>{
  assert.equal(applyShiftCoast(true,true,true,'fe'),false)
  assert.equal(applyShiftCoast(true,true,false,'fe'),true)
  assert.equal(applyShiftCoast(true,true,true,'ae86'),false)
  assert.equal(applyShiftCoast(true,true,true,'rally1'),false)
  assert.equal(applyShiftCoast(false,true,true,'fe'),false)
  assert.ok(source.includes('if (applyShiftCoast(shifting, forwardThrottle, braking, driveConfig.model))'))
})
test('tyre marks reject teleport-length streaks and accept ordinary driving spans',()=>{
  assert.equal(validSkidSpan(1,30,1/30),true)
  assert.equal(validSkidSpan(80,30,1/30),false)
  assert.equal(validSkidSpan(10,60,2),false)
})
test('game clock survives repeated menu, garage and tab pauses without resetting deadlines',()=>{
  let time=120
  const reportAt=time,shiftUntil=time+.1,lapStart=60
  for(let n=0;n<5;n++)time=advanceDrivingClock(time,30,false)
  assert.equal(time,120)
  for(let n=0;n<12;n++)time=advanceDrivingClock(time,1/60,true)
  assert.ok(time>shiftUntil)
  assert.ok(time-reportAt>.09)
  assert.ok(time-lapStart>60 && time-lapStart<61)
  assert.equal(advanceDrivingClock(time,NaN,true),time)
  assert.equal(advanceDrivingClock(time,-1,true),time)
  assert.ok(source.includes('clock: { elapsedTime: drivingClock.current }'))
  assert.ok(source.includes('if (!capturing || !settingsOpen)'))
})
