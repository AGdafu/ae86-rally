import assert from 'node:assert/strict'
import test from 'node:test'
import {meadowContactState,stepMeadowContact,meadowCurve,meadowFrame,meadowJumps,barnCenter,updateMeadowObstacles} from '../dist/meadow-run.js'

const dt=1/60,flat=()=>0,jump=meadowJumps[0],pos={x:jump.p.x,y:0,z:jump.p.z}
const along=speed=>({x:jump.dir.x*speed,z:jump.dir.z*speed})
function advance(f,support,vy,vx=24,y=support>=0?.35:2){
  return stepMeadowContact(f,support,support>=0,{...pos,y},{...along(vx),y:vy},flat,dt)
}
test('ramp flight carries a level or nose-up attitude even on descent',()=>{
  const f=meadowContactState()
  advance(f,1,4)
  for(let i=0;i<5;i++)advance(f,-1,4-i*.16)
  assert.equal(f.pitch,0)
  assert(f.wheelTravel<-.06)
  for(let i=0;i<50;i++)advance(f,-1,3-i*.18)
  assert.equal(f.pitch,0)
  assert.equal(f.grip,0)
  assert(f.wheelTravel>=-.115)
})
test('one landing compresses, rebounds, restores grip and accounts for native speed loss',()=>{
  const f=meadowContactState()
  advance(f,1,4)
  for(let i=0;i<31;i++)advance(f,-1,4-i*.31)
  advance(f,0,0,23.5)
  const landingSpeed=23.5*(1-f.loss)
  assert(landingSpeed<24 && landingSpeed>=24*.94)
  assert(f.grip>=.65 && f.grip<=.86)
  let min=0,max=0
  for(let i=0;i<40;i++){
    advance(f,0,0)
    assert.equal(f.loss,0)
    assert.equal(f.heave+f.wheelTravel,0)
    min=Math.min(min,f.heave);max=Math.max(max,f.heave)
  }
  assert(min<-.02 && max>.003)
  assert.equal(f.grip,1)
})
test('spawning and a one-tick terrain seam do not trigger a landing',()=>{
  const f=meadowContactState()
  advance(f,-1,-4)
  assert.equal(f.wheelTravel,0)
  advance(f,0,0);advance(f,-1,-4);advance(f,0,0)
  assert.equal(f.hit,0)
  assert.equal(f.loss,0)
  assert.equal(f.heave,0)
})

test('repeated low hops keep steering and carry speed back onto dirt',()=>{
  const f=meadowContactState()
  for(let hop=0;hop<4;hop++){
    advance(f,0,0)
    for(let i=0;i<10;i++)advance(f,-1,1-i*.37,24,.35+.38*Math.sin(i*Math.PI/10))
    assert.equal(f.grip,.90)
    advance(f,0,0)
    assert.equal(f.grip,1)
    assert.equal(f.loss,0)
  }
})

test('a level ramp lip adds no upward speed',()=>{
  for(const [support,speedLimit] of [[0,.55],[1,0]]){
    const f=meadowContactState(),v={...along(24),y:4}
    advance(f,support,0)
    stepMeadowContact(f,-1,false,{...pos,y:.52},v,flat,dt)
    assert(Math.abs(v.y-speedLimit)<1e-8)
    assert.equal(f.rampFlight,support===1)
  }
})

const stage={groundAt:()=>0,driveHeight:()=>0}
test('normal driving lines finish all three jumps and the barn without a recovery',()=>{
  const length=meadowCurve.getLength()
  for(const side of [-2.5,0,2.5]){
    const lap={running:true,checkpoint:0}
    for(let m=0;m<=length;m+=2){
      const {p}=meadowFrame(m,side)
      p.y=.4
      assert.equal(updateMeadowObstacles(lap,p,stage,m/length),null)
    }
    assert.equal(lap.jumpsCleared,3)
    assert.equal(lap.barnDone,true)
  }
})
test('recover a skipped ramp or barn only at the obstacle exit',()=>{
  const lap={running:true,checkpoint:0},length=meadowCurve.getLength()
  const p=meadowFrame(430).p
  assert.equal(updateMeadowObstacles(lap,p,stage,.92),null)
  const j=meadowJumps[0]
  const bypass=j.p.clone().addScaledVector(j.dir,26)
  assert(updateMeadowObstacles(lap,bypass,stage,(j.m+26)/length))
  Object.assign(lap,{jumpsCleared:2,jumpDone:true})
  assert.equal(updateMeadowObstacles(lap,p,stage,.92),null)
  const door=barnCenter.clone();door.z-=25
  assert(updateMeadowObstacles(lap,door,stage,.7))
})

test('brief contact loss up the ramp does not engage the prolonged jump',()=>{
  const f=meadowContactState(),v={...along(24),y:4}
  advance(f,1,4)
  const before={x:pos.x-jump.dir.x*6,z:pos.z-jump.dir.z*6,y:.52}
  stepMeadowContact(f,-1,false,before,v,flat,dt)
  assert.equal(f.rampFlight,false)
  assert(v.y<=.55)
  assert.equal(f.air,0)
  assert.equal(f.grip,1)
})

test('a descending landing face cannot cancel takeoff velocity at the lip',()=>{
  const f=meadowContactState(),v={...along(18),y:.4}
  const deck=(x,z)=>{
    const a=(x-jump.p.x)*jump.dir.x+(z-jump.p.z)*jump.dir.z
    return a<=0?a*.28:-a*.55
  }
  advance(f,1,0)
  stepMeadowContact(f,-1,false,{...pos,y:.5},v,flat,dt,deck)
  assert(f.rampFlight)
  assert(Math.abs(v.y/Math.hypot(v.x,v.z)-.28)<1e-6)
  assert(Math.abs(Math.hypot(v.x,v.y,v.z)-Math.hypot(18,.4))<1e-6)
})
