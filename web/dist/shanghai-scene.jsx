import {PaintedGrove} from './painted-scenery.jsx'
import React, { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { CuboidCollider, CylinderCollider, TrimeshCollider, RigidBody } from '@react-three/rapier'
import { useThree } from '@react-three/fiber'
import { ribbon, distanceToPath, shanghaiBarriers, shanghaiKerbs, workshopFrame } from './shanghai-track.js'
import { shanghaiEnvironment } from './shanghai-environment.js'
import { continuousBoundary, boundaryRibbon } from './track-boundary.js'
import { shanghaiSignage } from './shanghai-signage.js'
import { openingScenery, paintOpeningRoad } from './shanghai-opening.js'
import { landscapeGeometry } from './shanghai-landscape.js'

function Boxes({ items, roughness = .85, metalness = 0, foliage = false }) {
  const ref = useRef()
  useEffect(() => {
    if (!items.length || !ref.current) return
    const dummy = new THREE.Object3D()
    items.forEach((item, i) => {
      dummy.position.set(...item.position)
      dummy.rotation.set(0,item.rotation || 0,0)
      dummy.scale.set(...item.size)
      dummy.updateMatrix()
      ref.current.setMatrixAt(i,dummy.matrix)
      ref.current.setColorAt(i,new THREE.Color(item.color || '#c9ceca'))
    })
    ref.current.instanceMatrix.needsUpdate = true
    ref.current.instanceColor.needsUpdate = true
    ref.current.computeBoundingSphere()
  }, [items])
  if (!items.length) return null
  return <instancedMesh ref={ref} args={[undefined,undefined,items.length]}>
    {foliage ? <icosahedronGeometry args={[.7,1]}/> : <boxGeometry args={[1,1,1]} />}<meshStandardMaterial roughness={roughness} metalness={metalness} />
  </instancedMesh>
}

// Opaque glass and shared material batches keep the campus cheap on the iGPU:
// no realtime reflections, extra lights, transparent sorting, or per-window meshes.
const CAMPUS_MATERIALS={concrete:[.94,0],metal:[.72,.10],glass:[.52,.10],paint:[.72,.04]}
function CampusArchitecture({ campus }) {
  const groups=useMemo(()=>Object.keys(CAMPUS_MATERIALS).map(material=>({
    material,items:campus.boxes.filter(item=>(item.material||'concrete')===material)
  })),[campus])
  return <group>
    <Boxes items={campus.groundZones} roughness={1}/>
    {groups.map(({material,items})=><Boxes key={material} items={items} roughness={CAMPUS_MATERIALS[material][0]} metalness={CAMPUS_MATERIALS[material][1]}/>)}
    <CampusCylinders items={campus.cylinders}/>
  </group>
}

function CampusCylinders({ items }) {
  const ref=useRef()
  useEffect(()=>{
    if(!items.length || !ref.current)return
    const dummy=new THREE.Object3D()
    items.forEach((item,i)=>{
      dummy.position.set(...item.position)
      dummy.rotation.set(0,item.rotation||0,0)
      dummy.scale.set(item.radius,item.height,item.radius)
      dummy.updateMatrix()
      ref.current.setMatrixAt(i,dummy.matrix)
      ref.current.setColorAt(i,new THREE.Color(item.color))
    })
    ref.current.instanceMatrix.needsUpdate=true
    ref.current.instanceColor.needsUpdate=true
    ref.current.computeBoundingSphere()
  },[items])
  if(!items.length)return null
  return <instancedMesh ref={ref} args={[undefined,undefined,items.length]}><cylinderGeometry args={[1,1,1,20]}/><meshStandardMaterial roughness={.85}/></instancedMesh>
}

function Board({ text, position, rotation = 0, width = 4, height = 2, color = '#edeee6' }) {
  const gl=useThree(state=>state.gl)
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width=Math.min(4096,Math.max(256,Math.ceil(width/height*256)))
    canvas.height=Math.max(64,Math.round(canvas.width*height/width))
    const w=canvas.width,h=canvas.height
    const c=canvas.getContext('2d')
    c.fillStyle='#152023';c.fillRect(0,0,w,h)
    c.fillStyle=color;c.fillRect(0,0,h*.045,h)
    c.textAlign='center';c.textBaseline='middle'
    let font=h*.7
    do {c.font='bold '+font+'px Arial';font-=2}while(c.measureText(text).width>w*.92 && font>10)
    c.fillText(text,w/2,h*.53)
    const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace
    t.anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy())
    return t
  },[text,color,width,height,gl])
  useEffect(()=>()=>texture.dispose(),[texture])
  return <mesh position={position} rotation={[0,rotation,0]}>
    <planeGeometry args={[width,height]}/><meshBasicMaterial map={texture} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1}/>
  </mesh>
}

export function ShanghaiScenery({ track, children }) {
  const data = useMemo(() => {
    const road=ribbon(track.curve,-track.width/2,track.width/2,.026)
    const runoff=ribbon(track.curve,-track.width/2-3.7,track.width/2+3.7,.012)
    const paintedBoundary=continuousBoundary(track,distanceToPath,{step:.7,roadMargin:-.13,pitMargin:-.13,includeGarage:false,minArea:2,tolerance:.015,maxChord:3})
    const edge=boundaryRibbon(paintedBoundary,.16,.05)
    const pit=ribbon(track.pitCurve,-track.pitLane.width/2,track.pitLane.width/2,.029,false)
    const barriers=shanghaiBarriers(track)
    const boxes=barriers.map(b=>({...b,size:[b.length,1.1,.32],color:'#c1c8c7'}))
    const kerbs=shanghaiKerbs(track)
    const boards=shanghaiSignage(track,barriers)
    for(const b of boards) boxes.push({position:[b.position[0],1,b.position[2]],size:[.12,2,.12],color:'#526064'})
    const f=track.finishPoint,d=track.finishTangent,n=track.finishNormal
    for(const side of [-1,1]) {
      const p=f.clone().addScaledVector(n,side*(track.width/2+2))
      boxes.push({position:[p.x,3.8,p.z],size:[.5,7.6,.5],color:'#bac8c9'})
    }
    boxes.push({position:[f.x,7.3,f.z],rotation:track.startYaw,size:[track.width+5,.8,.5],color:'#19262c'})
    // Sparse, thicker mesh avoids subpixel stripes on integrated-GPU previews.
    for(const b of barriers) {
      boxes.push({position:[b.a[0],1.9,b.a[2]],rotation:b.rotation,size:[.11,2.4,.11],color:'#6e7c7c'})
      // Cover the concrete joint at bends, instead of leaving a triangular crack.
      boxes.push({position:[b.a[0],.55,b.a[2]],rotation:b.rotation,size:[.34,1.1,.34],color:'#c1c8c7'})
      for(const h of [1.3,2.1,3]) boxes.push({position:[b.position[0],h,b.position[2]],rotation:b.rotation,size:[b.length,.055,.055],color:'#687675'})
      const posts=Math.max(1,Math.ceil(b.length/2.4))
      for(let k=0;k<posts;k++) {const offset=((k+.5)/posts-.5)*(b.length-.04);boxes.push({position:[b.position[0]+Math.cos(b.rotation)*offset,2.05,b.position[2]-Math.sin(b.rotation)*offset],size:[.045,1.8,.045],color:'#687675'})}
    }
    const environment=shanghaiEnvironment(track)
    const landscape=landscapeGeometry(environment.landscape)
    boxes.push(...environment.boxes)
    boards.push(...environment.boards)
    const apexT=boards.find(b=>b.turn===1).turnT
    const trees=[...environment.landscape.trees]
    const opening=openingScenery(track,environment,apexT,landscape,trees)
    const asphaltPaint=paintOpeningRoad(road,track,apexT)
    const gravelPaint=paintOpeningRoad(runoff,track,apexT,true)
    const finishBoard=new THREE.Vector3(0,0,.34).applyAxisAngle(new THREE.Vector3(0,1,0),track.startYaw).add(f)
    finishBoard.y=7.4
    return {trees,road,runoff,edge,pit,kerbs,barriers,boxes,boards,environment,landscape,opening,asphaltPaint,gravelPaint,finishBoard}
  },[track])
  useEffect(()=>()=>{for(const name of ['road','runoff','edge','pit','kerbs','landscape','opening','asphaltPaint','gravelPaint'])data[name].dispose()},[data])
  return <group>
    <mesh geometry={data.opening} castShadow><meshStandardMaterial vertexColors flatShading roughness={1} side={THREE.DoubleSide}/></mesh>
    <mesh geometry={data.runoff} receiveShadow><meshStandardMaterial attach="material-0" map={data.gravelPaint} roughness={1}/><meshStandardMaterial attach="material-1" color="#b7a37f" roughness={1}/></mesh>
    <mesh geometry={data.road} receiveShadow><meshStandardMaterial attach="material-0" map={data.asphaltPaint} roughness={.92} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1}/><meshStandardMaterial attach="material-1" color="#49565c" roughness={.92} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1}/></mesh>
    <mesh geometry={data.pit} receiveShadow><meshStandardMaterial color="#49565c" roughness={.92} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1}/></mesh>
    <mesh geometry={data.edge}><meshBasicMaterial color="#e8e7dc" side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2}/></mesh>
    <mesh geometry={data.kerbs}><meshStandardMaterial vertexColors roughness={.95}/></mesh>
    <Boxes items={data.boxes}/>
    <CampusArchitecture campus={data.environment.architecture}/>
    <PaintedGrove trees={data.trees}/>
    <Boxes foliage items={data.environment.heads}/>
    <mesh geometry={data.landscape}><meshStandardMaterial vertexColors roughness={1}/></mesh>
    <RigidBody type="fixed" colliders={false}>
      <TrimeshCollider args={[data.landscape.attributes.position.array,data.landscape.index.array]} friction={.65}/>
      <TrimeshCollider args={[data.opening.attributes.position.array,data.opening.index.array]} friction={.65}/>
      {data.trees.map((tree,i)=><CylinderCollider key={'tree'+i} args={[tree.height*.28,tree.height*.042]} position={[tree.x,tree.baseHeight+tree.height*.28-.09,tree.z]} friction={.65}/>)}
      {data.barriers.map((b,i)=><CuboidCollider key={i} args={[b.length/2,.55,.16]} position={b.position} rotation={[0,b.rotation,0]} friction={.65}/>)}
    </RigidBody>
    {data.boards.map((b,i)=><Board key={`${b.text}-${i}`} {...b}/>)}
    <Board text="SHANGHAI / TRAINING" position={data.finishBoard.toArray()} rotation={track.startYaw} width={track.width+4} height={1.6} color="#85d2e5"/>
    {children}
  </group>
}

// Align the existing open workshop with the new pit lane, rather than making
// another solid-box garage. Its actual ramp/collider meshes are reused.
export function ShanghaiWorkshop({ track, children }) {
  const {origin,yaw}=workshopFrame(track.pitCurve)
  return <group position={[origin.x,0,origin.z]} rotation={[0,yaw,0]}>
    <group position={[-24,0,5]}>{children}</group>
    <mesh position={[-6.4,.018,0]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[10,66]}/><meshStandardMaterial color="#49565c" roughness={.92}/></mesh>
  </group>
}
