import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createStableRoadPaint, ROAD_PAINT_CLEARANCE } from '../dist/road-paint.js'

test('paint clearance is six WORLD millimetres even with GLB node and outer track scaling', () => {
  const parent=new THREE.Group(), mesh=new THREE.Mesh(new THREE.BoxGeometry(100,20,100),new THREE.MeshStandardMaterial({color:'white'}))
  parent.position.set(12,-.4,-5); parent.rotation.y=.4; parent.scale.set(1.5,.8,.7)
  mesh.scale.setScalar(.01); parent.add(mesh); parent.updateMatrixWorld(true)
  const bytes=Array.from(mesh.geometry.attributes.position.array), originalMaterial=mesh.material.toJSON()
  const originalTop=new THREE.Box3().setFromObject(mesh).max.y
  for (const scale of [1,2,4]) {
    const paint=createStableRoadPaint(mesh,scale), p=paint.geometry.attributes.position
    assert.equal(p.count,6,'only the two upper triangles remain, not the underside or sidewalls')
    for(let i=0;i<p.count;i++) {
      const world=new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld)
      assert.ok(Math.abs((world.y-originalTop)*scale-ROAD_PAINT_CLEARANCE)<1e-6)
      const normal=new THREE.Vector3().fromBufferAttribute(paint.geometry.attributes.normal,i).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld))
      assert.ok(normal.y>.999,'top paint faces upward')
    }
    assert.equal(paint.material.depthTest,true,'paint must not show through vehicles/buildings')
    assert.equal(paint.material.depthWrite,false,'soft paint edges must not become invisible occluders')
    assert.equal(paint.material.forceSinglePass,true,'avoid a second full paint draw for a flat surface')
    assert.equal(paint.material.polygonOffsetFactor,0,'do not introduce camera-dependent slope displacement')
    assert.equal(paint.material.polygonOffsetUnits,-2)
    paint.geometry.dispose(); paint.material.dispose()
  }
  assert.deepEqual(Array.from(mesh.geometry.attributes.position.array),bytes)
  assert.deepEqual(mesh.material.toJSON(),originalMaterial,'never modify the cached GLB material')
})

test('analytic antialias feathers real paint boundaries but not internal triangle diagonals', () => {
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(100,20,100),new THREE.MeshStandardMaterial())
  mesh.updateMatrixWorld(true)
  const paint=createStableRoadPaint(mesh), mask=paint.geometry.attributes.roadPaintBoundary, bary=paint.geometry.attributes.roadPaintBarycentric
  for(let triangle=0;triangle<2;triangle++) {
    const first=new THREE.Vector3().fromBufferAttribute(mask,triangle*3).toArray()
    assert.equal(first.reduce((a,b)=>a+b),2,'each half of a rectangle has two exposed edges')
    for(let corner=0;corner<3;corner++) {
      assert.deepEqual(new THREE.Vector3().fromBufferAttribute(mask,triangle*3+corner).toArray(),first)
      assert.equal(new THREE.Vector3().fromBufferAttribute(bary,triangle*3+corner).toArray().reduce((a,b)=>a+b),1)
    }
  }
  const shader={vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>'}
  paint.material.onBeforeCompile(shader)
  assert.match(shader.vertexShader,/roadPaintBarycentric/)
  assert.match(shader.fragmentShader,/fwidth\(vPaintBarycentric\)/)
  assert.match(shader.fragmentShader,/mix\(vec3\(1.0\), paintCoverage, vPaintBoundary\)/)
  assert.match(shader.fragmentShader,/diffuseColor.a \*=/)
  assert.equal(paint.material.transparent,true)
})

test('real Monza paint keeps its exact XZ outline and every top triangle without touching road geometry', async () => {
  globalThis.ProgressEvent ??= class ProgressEvent {}
  globalThis.self ??= globalThis
  const bytes=readFileSync(new URL('../dist/assets/maps/monza_stylized/ryze3d_race_track.glb',import.meta.url))
  const {scene}=await new Promise((resolve,reject)=>new GLTFLoader().parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'',resolve,reject))
  scene.updateMatrixWorld(true)
  const mesh=scene.getObjectByName('Road_Linee_0'), road=scene.getObjectByName('Road_Asfalto_0')
  const roadSource=Array.from(road.geometry.attributes.position.array), paintSource=Array.from(mesh.geometry.attributes.position.array)
  const paint=createStableRoadPaint(mesh,2), p=paint.geometry.attributes.position
  assert.equal(p.count/3,592,'retain the whole painted top, not an approximate track outline')
  const top=new THREE.Box3().setFromObject(mesh).max.y
  const xz=new Set(), input=mesh.geometry.attributes.position
  const key=v=>`${v.x.toFixed(4)},${v.z.toFixed(4)}`
  for(let i=0;i<input.count;i++) {
    const v=new THREE.Vector3().fromBufferAttribute(input,i).applyMatrix4(mesh.matrixWorld)
    if(Math.abs(v.y-top)<1e-5) xz.add(key(v))
  }
  for(let i=0;i<p.count;i++) {
    const v=new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld)
    assert.ok(Math.abs((v.y-top)*2-.006)<1e-6)
    assert.ok(xz.has(key(v)),'paint must follow the original road edge exactly')
  }
  assert.deepEqual(Array.from(mesh.geometry.attributes.position.array),paintSource)
  assert.deepEqual(Array.from(road.geometry.attributes.position.array),roadSource)
  assert.ok(paint.geometry.attributes.uv,'retain source UVs')
})
