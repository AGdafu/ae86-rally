import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as T from 'three'
import {buildCity} from '../dist/monza-city-geometry.js'
import R from '@dimforge/rapier3d-compat'
import {buildStage,trainingLevels,MOUNTAIN,MONZA_TRAINING,onPitApron,roadY,trainingY} from '../dist/mountain-stage.js'

test('Fir Pass collision rays agree with the rendered ground at the crest, both shoulders and the loop seam',async()=>{
  await R.init()
  const curve=new T.CatmullRomCurve3(MOUNTAIN.points.map(([x,z])=>new T.Vector3(x,0,z)),true,'centripetal',.32)
  const stage=buildStage(curve),g=stage.land
  const world=new R.World({x:0,y:-22,z:0})
  const ground=world.createCollider(R.ColliderDesc.trimesh(g.attributes.position.array,g.index.array,R.TriMeshFlags.FIX_INTERNAL_EDGES))
  for(let i=0;i<=100;i++)for(const off of [0,3.98,4.02,-5.64,-5.66,8]){
    const p=stage.pathAt(i/100,off),ray=new R.Ray({x:p.x,y:50,z:p.z},{x:0,y:-1,z:0})
    const toi=ground.castRay(ray,100,true)
    assert.ok(toi>=0)
    assert.ok(Math.abs((50-toi)-stage.groundAt(p.x,p.z))<.0003)
    if(Math.abs(off)<=5.66)assert.ok(Math.abs((50-toi)-roadY(p.x,p.z))<.004)
  }
  world.free()
})
test('training pit apron covers the service rectangle and the garage rests on the level straight',()=>{
  for(const z of [-68.9,-38,0,27,75.9])for(const x of [14.3,22,30.1])assert.ok(onPitApron(x,z))
  for(const z of [-38,0,27])assert.equal(trainingY(24,z),0)
  assert.ok(trainingY(80,-150)>3.6)
})

test('Monza keeps its painted kerbs on asphalt grip and its loose shoulders on gravel grip',async()=>{
  const curve=new T.CatmullRomCurve3(MONZA_TRAINING.points.map(([x,z])=>new T.Vector3(x,0,z)),true,'centripetal',.32)
  const stage=buildStage(curve,true)
  assert.deepEqual(Object.keys(stage.objects),[],'no residual woodland instances or obstacle placements')
  const city=buildCity(stage),centerline=curve.getSpacedPoints(1800)
  for(const h of city.hulls){
    const footprint=Array.from({length:8},(_,i)=>new T.Vector3().fromArray(h,3*i))
    const bounds=new T.Box3().setFromPoints(footprint),center=bounds.getCenter(new T.Vector3())
    if(center.y-stage.groundAt(center.x,center.z)>5)continue // timing arm above the driving envelope
    assert.ok(footprint.every(p=>!onPitApron(p.x,p.z)))
    assert.ok(centerline.every(p=>Math.hypot(Math.max(0,bounds.min.x-p.x,p.x-bounds.max.x),Math.max(0,bounds.min.z-p.z,p.z-bounds.max.z))>stage.verge+.5))
  }
  city.meshes.forEach(({geometry})=>geometry.dispose())
  const land=stage.land,levels=trainingLevels()
  const roadFile=await readFile(new URL('../dist/assets/monza-city-road.glb',import.meta.url))
  const {scene}=await new GLTFLoader().parseAsync(roadFile.buffer.slice(roadFile.byteOffset,roadFile.byteOffset+roadFile.byteLength),'')
  scene.updateMatrixWorld(true)
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0))
  const baseColor=new T.Color('#47555d')
  for(const [x,z] of [[0,0],[16,0],[21,72],[49.8,69],[62,-160]]){
    ray.ray.origin.set(x,12,z)
    const hit=ray.intersectObjects(scene.children)[0],g=hit.object.geometry
    const sampled=new T.Color().fromBufferAttribute(g.attributes.color,hit.face.a)
    assert.ok(Math.abs(sampled.r-baseColor.r)+Math.abs(sampled.g-baseColor.g)+Math.abs(sampled.b-baseColor.b)<.0001,'the main and pit lanes use the same asphalt at '+[x,z])
  }
  for(let i=0;i<120;i++)for(const offset of [-8,-6.8,0,6.8,8]){
    const p=stage.pathAt((i+.37)/120,offset)
    ray.ray.origin.set(p.x,12,p.z)
    const hits=ray.intersectObjects(scene.children)
    assert.ok(hits.length>0,'continuous road and shoulders')
    assert.ok(Math.abs(hits[0].point.y-stage.groundAt(p.x,p.z))<.0001,'visible road follows the physical surface')
  }
  scene.traverse(node=>{if(node.isMesh){node.geometry.dispose();node.material.dispose()}})
  assert.ok(land.index.count/3<150)
  const contact=new T.Mesh(land,new T.MeshBasicMaterial())
  for(let i=0;i<120;i++)for(const offset of [-8,0,8]){
    const p=stage.pathAt((i+.37)/120,offset)
    ray.ray.origin.set(p.x,12,p.z)
    const hit=ray.intersectObject(contact)[0]
    assert.ok(hit&&Math.abs(hit.point.y-stage.groundAt(p.x,p.z))<.0001)
  }
  contact.material.dispose()
  for(let i=0;i<levels.length-1;i++){
    const [z,y]=levels[i],next=levels[i+1]
    for(const u of [0,.33,.75,1])assert.ok(Math.abs(stage.groundAt(34,z+(next[0]-z)*u)-(y+(next[1]-y)*u))<.00001)
  }
  for(const z of [-160,-122,-85,-30,32,95]){
    for(const x of [-152,-44,18,72,122,169])assert.ok(Math.abs(stage.groundAt(x,z)-trainingY(x,z))<.003)
  }
  for(const [progress,side] of [[.25,1],[.485,-1],[.606,1],[.70,-1],[.785,1],[.89,1]]){
    for(const [offset,expected] of [[0,'asphalt'],[6.65,'asphalt'],[7.38,'asphalt'],[8.2,'gravel']]){
      const p=stage.pathAt(progress,offset*side)
      assert.equal(stage.stageSurfaceAt(p.x,p.z),expected)
    }
  }
  for(const geometry of [stage.land,stage.ridges,...Object.values(stage.variants)])geometry.dispose()
})

test('Monza barriers enclose the lap and allow a car-width route through both pit junctions',async()=>{
  const bytes=await readFile(new URL('../dist/assets/monza-barriers.glb',import.meta.url))
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  const mesh=scene.children[0],g=mesh.geometry
  const curve=new T.CatmullRomCurve3(MONZA_TRAINING.points.map(([x,z])=>new T.Vector3(x,0,z)),true,'centripetal',.32)
  await R.init()
  const world=new R.World({x:0,y:-22,z:0})
  const wall=world.createCollider(R.ColliderDesc.trimesh(g.attributes.position.array,g.index.array,R.TriMeshFlags.FIX_INTERNAL_EDGES))
  const flatVertices=g.attributes.position.array.slice()
  for(let i=0;i<flatVertices.length;i+=3)flatVertices[i+1]-=trainingY(flatVertices[i],flatVertices[i+2])
  const footprint=world.createCollider(R.ColliderDesc.trimesh(flatVertices,g.index.array))
  for(let i=0;i<730;i++){
    const pos=curve.getPointAt(i/730),v=curve.getTangentAt(i/730)
    for(const side of [-1,1]){
      const ray=new R.Ray({x:pos.x,y:.58,z:pos.z},{x:v.z*side,y:0,z:-v.x*side})
      const distance=footprint.castRay(ray,300,true)
      assert.ok(distance>=6.86,'lane must be clear and both sides enclosed at '+[i,side,distance])
      const hit=ray.pointAt(distance)
      ray.origin.y+=trainingY(hit.x,hit.z)
      assert.ok(Math.abs(wall.castRay(ray,300,true)-distance)<.03,'solid wall follows the local grade')
    }
  }
  const aisle=new T.CatmullRomCurve3([[5,-93],[5,-86],[9,-81],[16,-75],[20,-65],[20,-45],[16,0],[18,42],[22,68],[21,76],[18,82],[16,86],[23,95]].map(([x,z])=>new T.Vector3(x,0,z)))
  for(let i=0;i<260;i++){
    const p=aisle.getPointAt(i/260),v=aisle.getTangentAt(i/260)
    for(const side of [-1,1]){
      const hit=wall.castRay(new R.Ray({x:p.x,y:trainingY(p.x,p.z)+.56,z:p.z},{x:v.z*side,y:0,z:-v.x*side}),1.35,true)
      assert.equal(hit,-1,'pit entry, service aisle and exit need space for the car at '+[p.x,p.z])
    }
  }
  for(let z=-70;z<=71;z+=2){
    const x=21,hit=wall.castRay(new R.Ray({x,y:trainingY(x,z)+.6,z},{x:-1,y:0,z:0}),14,true)
    assert.ok(hit>=0,'divider separates pit from racing line at '+z)
  }
  world.free();g.dispose();mesh.material.dispose()
})

