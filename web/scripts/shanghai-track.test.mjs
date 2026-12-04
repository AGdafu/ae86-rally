import { indexTrack } from '../dist/track-distance.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { shanghaiEnvironment } from '../dist/shanghai-environment.js'
import { shanghaiSignage } from '../dist/shanghai-signage.js'
import { continuousBoundary, boundaryRibbon } from '../dist/track-boundary.js'
import { openingScenery } from '../dist/shanghai-opening.js'
import { landscapeGeometry } from '../dist/shanghai-landscape.js'
import { SHANGHAI_CONFIG, SHANGHAI_TURNS, workshopFrame, insideWorkshop, ribbon, distanceToPath, shanghaiBarriers, shanghaiKerbs, timingProgress } from '../dist/shanghai-track.js'
const source=readFileSync(new URL('../dist/rally.jsx',import.meta.url),'utf8')
const runtimeCode=source.slice(source.indexOf('const createTrackRuntime = ')+27,source.indexOf('\nconst SURFACE_TUNING'))
const createRuntime=new Function('THREE','workshopFrame', 'indexTrack',`return (${runtimeCode.trim()})`)(THREE,workshopFrame, indexTrack)
const track=createRuntime(SHANGHAI_CONFIG)

test('the painted tree crowns and pavilion stay outside both Shanghai driving corridors',()=>{
  const env=shanghaiEnvironment(track),bank=landscapeGeometry(env.landscape)
  const apex=shanghaiSignage(track,shanghaiBarriers(track)).find(b=>b.turn===1).turnT
  const trees=[...env.landscape.trees]
  const mesh=openingScenery(track,env,apex,bank,trees)
  assert.ok(trees.length>env.landscape.trees.length)
  for(const tree of trees){
    const radius=tree.height*.53
    assert.ok(distanceToPath(tree.x,tree.z,track.surfaceSamples)-radius>track.width/2)
    assert.ok(distanceToPath(tree.x,tree.z,track.pitSurfaceSamples,false)-radius>track.pitLane.width/2)
  }
  const p=mesh.attributes.position
  for(let i=0;i<p.count;i++){
    assert.ok(distanceToPath(p.getX(i),p.getZ(i),track.surfaceSamples)>track.width/2)
    assert.ok(distanceToPath(p.getX(i),p.getZ(i),track.pitSurfaceSamples,false)>track.pitLane.width/2)
  }
  bank.dispose();mesh.dispose()
})

test('settings reads the live DPR value rather than the removed identifier',()=>{
  assert.equal(source.includes('adaptiveDpr'),false)
  assert.ok(source.includes('effectiveDpr.toFixed(2)'))
})

test('Shanghai scenery has covered stands and paddock, with complete footprints clear of driving lanes',()=>{
  const env=shanghaiEnvironment(track)
  assert.ok(env.footprints.filter(p=>p.kind==='stand').length>=9)
  assert.ok(env.footprints.some(p=>p.kind==='paddock'))
  assert.ok(env.heads.length>600)
  assert.ok(env.foliage.length>40)
  assert.ok(env.foliage.every(p=>p.position[1]+p.size[1]*.7<13.2),'human-scale woodland crowns on raised earthworks')
  assert.ok(env.foliage.every(p=>p.size[1]/Math.max(p.size[0],p.size[2])>.5),'no flattened tree canopies used as scenery filler')
  for(const {frame,width,depth} of env.footprints) for(let x=-width/2;x<=width/2;x+=1) for(let z=-depth/2;z<=depth/2;z+=1) {
    const p=new THREE.Vector3(x,0,z).applyAxisAngle(new THREE.Vector3(0,1,0),frame.yaw).add(frame.origin)
    assert.ok(distanceToPath(p.x,p.z,track.surfaceSamples)>7.8)
    assert.ok(distanceToPath(p.x,p.z,track.pitSurfaceSamples,false)>6.3)
    assert.equal(insideWorkshop(p.x,p.z,track.workshop),false)
  }
  assert.ok(env.boxes.length<2600,'expanded stands remain batched within the architecture budget')
  assert.equal(env.landscape.metadata.continuous,true,'a connected earthwork replaces isolated scenery blobs')
})

test('nose crossing the line does not mark a whole lap of progress before the first checkpoint',()=>{
  assert.equal(timingProgress(.998,0,true),0)
  assert.equal(timingProgress(.998,7,true),.998)
  assert.equal(timingProgress(.2,1,true),.2)
})

test('Shanghai is a closed, longer training lap with all sixteen corners',()=>{
  assert.deepEqual(SHANGHAI_TURNS.map(t=>t.number),Array.from({length:16},(_,i)=>i+1))
  assert.ok(track.lengthKm>1.4 && track.lengthKm<1.9)
  assert.ok(track.curve.getPointAt(0).distanceTo(track.curve.getPointAt(1))<1e-6)
  assert.ok(track.curve.getTangentAt(0).angleTo(track.curve.getTangentAt(1))<.01)
  assert.ok(distanceToPath(track.startPosition[0],track.startPosition[2],track.surfaceSamples)<.3)
  assert.ok(new THREE.Vector3(0,0,-1).applyAxisAngle(new THREE.Vector3(0,1,0),track.startYaw).dot(track.finishTangent)>.999)
})

test('racing ribbon is upward-facing with a seamless join and no crossing branches',()=>{
  const geo=ribbon(track.curve,-track.width/2,track.width/2,.026)
  const p=geo.attributes.position,n=geo.attributes.normal
  for(let i=0;i<n.count;i++) assert.ok(n.getY(i)>.99,`inverted road at ${i}`)
  assert.ok(new THREE.Vector3().fromBufferAttribute(p,0).distanceTo(new THREE.Vector3().fromBufferAttribute(p,p.count-2))<1e-5)
  const pts=track.surfaceSamples,len=track.lengthKm*1000
  for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++){
    const along=Math.min(j-i,pts.length-j+i)*len/pts.length
    if(along>40) assert.ok(pts[i].distanceTo(pts[j])>track.width+1,`branches too close ${i},${j}`)
  }
})

test('barrier collision boxes leave road and pit clear; garage has a working service region',()=>{
  const barriers=shanghaiBarriers(track)
  assert.ok(barriers.length>100)
  assert.ok(barriers.length<700)
  for(const contour of new Set(barriers.map(b=>b.contour))) {
    const ring=barriers.filter(b=>b.contour===contour)
    for(let i=0;i<ring.length;i++)assert.deepEqual(ring[i].b,ring[(i+1)%ring.length].a,'every barrier end connects, including closure')
    const area=Math.abs(ring.reduce((s,b)=>s+b.a[0]*b.b[2]-b.b[0]*b.a[2],0))/2
    assert.ok(area>=18,'no stray sliver-island rail loops')
  }
  for(const b of barriers) {
    for(const offset of [-.5,-.25,0,.25,.5]) {
      const x=b.position[0]+Math.cos(b.rotation)*b.length*offset
      const z=b.position[2]-Math.sin(b.rotation)*b.length*offset
      assert.ok(distanceToPath(x,z,track.surfaceSamples)>track.width/2+1.8)
      assert.ok(distanceToPath(x,z,track.pitSurfaceSamples,false)>track.pitLane.width/2+1.8)
    }
  }
  const cross=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])
  for(let i=0;i<barriers.length;i++)for(let j=i+1;j<barriers.length;j++){
    const a=barriers[i],b=barriers[j]
    const crossing=cross(a.a,a.b,b.a)*cross(a.a,a.b,b.b)<-1e-9 && cross(b.a,b.b,a.a)*cross(b.a,b.b,a.b)<-1e-9
    assert.equal(crossing,false,'no intersecting fence spans anywhere on the circuit')
  }
  assert.ok(track.pitCurve.getPointAt(0).distanceTo(track.curve.getPointAt(track.pitLane.entryT))<1e-5)
  assert.ok(track.pitCurve.getPointAt(1).distanceTo(track.curve.getPointAt(track.pitLane.exitT))<1e-5)
  assert.ok(insideWorkshop(track.workshop.origin.x,track.workshop.origin.z,track.workshop))
  assert.equal(insideWorkshop(track.finishPoint.x,track.finishPoint.z,track.workshop),false)
})

test('all 16 corner signs and all 8 braking markers are supported and ordered by real distance',()=>{
  const barriers=shanghaiBarriers(track),boards=shanghaiSignage(track,barriers)
  assert.deepEqual(boards.filter(b=>b.text.startsWith('T')).map(b=>b.text),Array.from({length:16},(_,i)=>'T'+String(i+1).padStart(2,'0')))
  assert.equal(boards.filter(b=>b.meters).length,8)
  for(const b of boards){
    assert.ok(distanceToPath(b.position[0],b.position[2],track.surfaceSamples)>6.7)
    if(b.meters)assert.ok(Math.abs(((b.turnT-b.t+1)%1)*track.curve.getLength()-b.meters)<.001)
    const eye=track.curve.getPointAt((b.t-20/track.curve.getLength()+1)%1)
    const sign=new THREE.Vector3(...b.position),ray=sign.clone().sub(eye);ray.y=0
    for(const fence of barriers){
      const a=new THREE.Vector3(...fence.a),v=new THREE.Vector3(...fence.b).sub(a),delta=a.clone().sub(eye)
      const denominator=ray.x*v.z-ray.z*v.x
      if(Math.abs(denominator)<1e-8)continue
      const t=(delta.x*v.z-delta.z*v.x)/denominator,u=(delta.x*ray.z-delta.z*ray.x)/denominator
      assert.ok(!(t>0&&t<1&&u>0&&u<1),'sign must be visible from the approach, not behind a fence')
    }
  }
})

test('road and pit painted edges form closed shared joins without blocked merge lines',()=>{
  const edges=continuousBoundary(track,distanceToPath,{step:.7,roadMargin:-.13,pitMargin:-.13,includeGarage:false,minArea:2,tolerance:.015,maxChord:3})
  for(const id of new Set(edges.map(e=>e.contour))){
    const ring=edges.filter(e=>e.contour===id)
    for(let i=0;i<ring.length;i++)assert.deepEqual(ring[i].b,ring[(i+1)%ring.length].a)
  }
  const geo=boundaryRibbon(edges),p=geo.attributes.position
  for(let i=0;i<p.count;i++)assert.ok(Number.isFinite(p.getX(i))&&Number.isFinite(p.getZ(i)))
  for(const e of edges){
    assert.ok(distanceToPath(e.position[0],e.position[2],track.surfaceSamples)>track.width/2-.3)
    assert.ok(distanceToPath(e.position[0],e.position[2],track.pitSurfaceSamples,false)>track.pitLane.width/2-.3)
  }
})

test('red/white kerbs share exact corner vertices instead of disconnected tangent boxes',()=>{
  const geometry=shanghaiKerbs(track),p=geometry.attributes.position,n=geometry.attributes.normal
  assert.ok(p.count>1000)
  for(let i=0;i<n.count;i++)assert.ok(n.getY(i)>.99)
  const runs=geometry.userData.runs
  for(let i=1;i<runs.length;i++){
    const a=runs[i-1],b=runs[i]
    if(a.side!==b.side || b.index!==a.index+1)continue
    for(const offset of [0,1])assert.ok(new THREE.Vector3().fromBufferAttribute(p,a.base+2+offset).distanceTo(new THREE.Vector3().fromBufferAttribute(p,b.base+offset))<1e-6)
  }
})
