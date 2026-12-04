import fs from 'node:fs/promises'
import * as THREE from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import R from '@dimforge/rapier3d-compat'
import assert from 'node:assert/strict'
import {countryside,alpine,sample} from '../../dist/rally-environments.js'
const cfg={sample,countryside,alpine}[process.argv[2]],dir=new URL('../../dist/assets/stages/',import.meta.url)
async function load(name){
 const b=await fs.readFile(new URL(name+'.glb',dir));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).scene
}
const visual=await load(cfg.id),physics=await load(cfg.id+'-collision')
await R.init()
const world=new R.World({x:0,y:-22,z:0})
const col=name=>{
 const g=physics.getObjectByName(name).geometry
 return world.createCollider(R.ColliderDesc.trimesh(g.attributes.position.array,g.index.array,R.TriMeshFlags.FIX_INTERNAL_EDGES))
}
const land=col('Terrain'),objects=col('Solids'),road=visual.getObjectByName('Road')
if(cfg===alpine){
 const poles=visual.children.filter(mesh=>mesh.name.startsWith('SnowPole'))
 assert.ok(poles.length>0,'snow course needs marker poles')
 for(const pole of poles){
  const {x,y,z}=pole.position
  for(const height of [.22,.84,1.59]){
   for(const side of [-1,1]){
    const ray=new R.Ray({x:x+.25*side,y:y+height,z},{x:-side,y:0,z:0})
    const toi=objects.castRay(ray,.26,true)
    assert.ok(toi>=0 && Math.abs(toi-.17)<.012,`${pole.name} missing or misaligned collider at height ${height}`)
   }
  }
 }
 console.log(`Verified both sides of ${poles.length} snow poles at three heights`)
}
const c=new THREE.CatmullRomCurve3(cfg.points.map(([x,z])=>new THREE.Vector3(x,0,z)),true,'centripetal',.32)
const visualLand=visual.getObjectByName('Terrain').geometry,physicalLand=physics.getObjectByName('Terrain').geometry
// Colour seams may duplicate a visual vertex. Compare the actual triangle
// corners in order, including winding, against the welded physics surface.
assert.equal(visualLand.index.count,physicalLand.index.count)
const drawnPos=visualLand.attributes.position.array,solidPos=physicalLand.attributes.position.array
for(let corner=0;corner<visualLand.index.count;corner++){
 const drawn=visualLand.index.array[corner]*3,solid=physicalLand.index.array[corner]*3
 for(let axis=0;axis<3;axis++)assert.equal(drawnPos[drawn+axis],solidPos[solid+axis])
}
function surface(mesh){
 const g=mesh.geometry
 return world.createCollider(R.ColliderDesc.trimesh(g.attributes.position.array,g.index.array))
}
const strip=surface(road),shoulders=['Left','Right'].map(s=>surface(visual.getObjectByName('Shoulder'+s)))
const viewRay=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0))
let gap=0,grade=0,bad=0,min=Infinity,max=-Infinity,shoulderGap=0
const steps=1440
for(let i=0;i<steps;i++){
 const p=c.getPointAt(i/steps),q=c.getTangentAt(i/steps),next=c.getPointAt((i+1)%steps/steps)
 const h=cfg.elevation(p.x,p.z)
 min=Math.min(min,h);max=Math.max(max,h);grade=Math.max(grade,Math.abs(cfg.elevation(next.x,next.z)-h)/p.distanceTo(next))
 for(const offset of [-.495,-.33,-.16,0,.16,.33,.495].map(f=>cfg.width*f)){
  const x=p.x+q.z*offset,z=p.z-q.x*offset,ray=new R.Ray({x,y:210,z},{x:0,y:-1,z:0})
  const depth=land.castRay(ray,400,true);assert.ok(depth>=0)
  if(objects.castRay(ray,400,true)>=0)bad++
  let drawn=strip.castRay(ray,400,true)
  if(drawn<0){
   viewRay.ray.origin.set(x,210,z)
   const hit=viewRay.intersectObject(road)[0];assert.ok(hit,`road gap at ${i}, offset ${offset}, x ${x}, z ${z}`)
   drawn=hit.distance
  }
  gap=Math.max(gap,Math.abs(drawn-depth))
 }
 for(const side of [-1,1]){
  const offset=(cfg.width/2+.75)*side
  const ray=new R.Ray({x:p.x+q.z*offset,y:210,z:p.z-q.x*offset},{x:0,y:-1,z:0})
  const drawn=Math.max(...shoulders.map(s=>s.castRay(ray,400,true)))
  assert.ok(drawn>=0,'shoulder gap at '+i)
  assert.equal(objects.castRay(ray,400,true),-1,'solid on shoulder at '+i)
  shoulderGap=Math.max(shoulderGap,Math.abs(drawn-land.castRay(ray,400,true)))
 }
}
assert.equal(bad,0);assert.ok(gap<.035,'visual gap '+gap);assert.ok(shoulderGap<.035,'shoulder gap '+shoulderGap)
assert.ok(c.getPointAt(1).distanceTo(c.getPointAt(0))<.001)
world.free();console.log(JSON.stringify({id:cfg.id,roadChecks:steps*7,shoulderChecks:steps*2,obstaclesOnRoad:bad,length:c.getLength(),min,max,maxGrade:grade,maxVisibleOffset:gap,maxShoulderOffset:shoulderGap,drawnNodes:visual.children.length}))
