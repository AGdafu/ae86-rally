import {usePaintedTrees,treeUrl} from './painted-scenery.jsx'
import React,{useMemo,useEffect,useLayoutEffect,useRef} from 'react'
import * as T from 'three'
import {useFrame,useLoader} from '@react-three/fiber'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {RigidBody,TrimeshCollider,CuboidCollider,ConvexHullCollider} from '@react-three/rapier'
import {prepareMountainStage} from './prepared-stage.js'

import {TriMeshFlags} from '@dimforge/rapier3d-compat'
import {CityRoad,roadAssets} from './monza-road.jsx'
import {stageSurface} from './stage-surface.js'
import {CityCircuit} from './monza-city.jsx'
import {TrainingGrounds} from './training-grounds.jsx'
import {mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export function preloadMountain(track) {
  useLoader.preload(GLTFLoader,track.id==='monza_stylized'?roadAssets:treeUrl)
  return prepareMountainStage(track)
}

function Batch({geometry,farGeometry,matrices,color,vertexColors,double,gray,micro=false,distant=false}){
  const ref=useRef()
  useLayoutEffect(()=>{
    matrices.forEach((matrix,i)=>ref.current.setMatrixAt(i,matrix))
    ref.current.instanceMatrix.needsUpdate=true;ref.current.computeBoundingSphere()
  },[matrices])
  useFrame(({camera})=>{
    if(!micro&&!farGeometry)return
    const mesh=ref.current,sphere=mesh.boundingSphere
    const dist=camera.position.distanceToSquared(sphere.center)
    if(micro)mesh.visible=dist<(sphere.radius+42)**2
    if(farGeometry){
      if(dist>(sphere.radius+68)**2)mesh.geometry=farGeometry
      else if(dist<(sphere.radius+54)**2)mesh.geometry=geometry
    }
  })
  return <instancedMesh ref={ref} args={[geometry,undefined,matrices.length]} castShadow={!micro&&!distant} receiveShadow={!distant}>
    <meshLambertMaterial color={gray?'#aaa9a3':color} vertexColors={!gray&&vertexColors} side={double?T.DoubleSide:T.FrontSide}/>
  </instancedMesh>
}
function MountainPlanting({data,gray}){
  const trees=usePaintedTrees()
  const clusters=useMemo(()=>{
    const cells=new Map()
    for(const [source,matrices] of Object.entries(data.objects)){
      const kind=/^pine\d$/.test(source)?'pine0':source==='pineBelt'?'farPine':source==='birchBelt'?'farBirch':source
      const size=kind==='chip'||kind==='grass'?42:/^(pine0|birch[01])$/.test(kind)?64:128
      for(const m of matrices){
        const cell=kind+':'+Math.floor(m.elements[12]/size)+':'+Math.floor(m.elements[14]/size)
        if(!cells.has(cell))cells.set(cell,{cell,kind,instances:[]})
        cells.get(cell).instances.push(m)
      }
    }
    return [...cells.values()]
  },[data])
  return clusters.map(({cell,kind,instances})=><Batch key={cell} geometry={/pine/i.test(kind)?(/far|belt/i.test(kind)?trees.PineFar:trees.Pine):/birch/i.test(kind)?(/far|belt/i.test(kind)?trees.OakFar:kind==='birch0'?trees.OakA:trees.OakB):data.variants[kind]} farGeometry={kind==='farPine'?data.variants.pineSilhouette:kind==='farBirch'?data.variants.birchSilhouette:kind==='pine0'?trees.PineFar:/^birch[01]$/.test(kind)?trees.OakFar:undefined} matrices={instances} color={kind==='chip'?'#877c65':'white'} vertexColors={kind!=='chip'} micro={kind==='chip'||kind==='grass'} distant={kind.startsWith('far')||kind.endsWith('Belt')} double={kind==='grass'||/pine|birch/i.test(kind)} gray={gray}/>)
}
export const MountainScene=React.memo(function MountainScene({track,gray=false,physics=true,lowPower=false,wetRoad=0,weathered=false}){
  const training=track.id==='monza_stylized'
  // Resolve the child loader before building terrain. A suspended first mount
  // discards useMemo results, including the terrain and collision geometry.
  useLoader(GLTFLoader,training?roadAssets:treeUrl)
  const data=React.use(prepareMountainStage(track))
  const surface=useMemo(()=>training?null:stageSurface(data,gray,lowPower),[data,gray,lowPower,training])
  useLayoutEffect(()=>{if(surface)surface.userData.wetRoad.value=wetRoad},[surface,wetRoad])
  const signFaces=useMemo(()=>{
    if(!training)return []
    return [50,25].map(distance=>{
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=160
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#eeeade';ctx.fillRect(0,0,256,160)
      ctx.fillStyle='#a64938';ctx.fillRect(8,8,240,10)
      ctx.fillStyle='#243333';ctx.textAlign='center';ctx.font='bold 134px Arial';ctx.fillText(String(distance),128,135)
      const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map
    })
  },[training])
  useEffect(()=>()=>signFaces.forEach(t=>t.dispose()),[signFaces])
  useLayoutEffect(()=>{
    track.groundAt=data.groundAt
    track.stageSurfaceAt=data.stageSurfaceAt
    return ()=>{delete track.groundAt;delete track.stageSurfaceAt}
  },[track,data])
  const box=useMemo(()=>new T.BoxGeometry(1,1,1),[])
  const obstacles=useMemo(()=>{
    if(!physics||training)return null
    const positions=[],indices=[],rocks=[],point=new T.Vector3()
    for(const [kind,matrices] of Object.entries(data.objects)){
      const rock=kind.startsWith('rock'),pine=/pine/i.test(kind)
      if(!rock && !pine && !/birch/i.test(kind))continue
      const shape=rock?data.variants[kind].clone():new T.CylinderGeometry(pine?.010:.025,pine?.034:.052,pine?.87:.59,7).translate(0,pine?.435:.295,0)
      for(const key of Object.keys(shape.attributes))if(key!=='position')shape.deleteAttribute(key)
      const welded=mergeVertices(shape)
      for(const matrix of matrices){
        if(rock){
          const position=new T.Vector3(),scale=new T.Vector3(),rotation=new T.Quaternion()
          matrix.decompose(position,rotation,scale)
          rocks.push({args:[welded.attributes.position.array],position:position.toArray(),scale:scale.toArray(),quaternion:rotation})
          continue
        }
        const base=positions.length/3
        for(let j=0;j<welded.attributes.position.count;j++){
          point.fromBufferAttribute(welded.attributes.position,j).applyMatrix4(matrix)
          positions.push(point.x,point.y,point.z)
        }
        for(const j of welded.index.array)indices.push(base+j)
      }
      welded.dispose();shape.dispose()
    }
    return {trunks:[new Float32Array(positions),new Uint32Array(indices)],rocks}
  },[data,physics,training])
  const hardware=useMemo(()=>{
    const matrix=(p,size,q=new T.Quaternion())=>new T.Matrix4().compose(p,q,new T.Vector3(...size))
    const post=(p,y,w,h,d)=>matrix(p.clone().add(new T.Vector3(0,y,0)),[w,h,d])
    const rail=data.rails.map(([a,b])=>{
      const v=b.clone().sub(a),len=v.length(),q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),v.normalize())
      const mid=a.clone().lerp(b,.5);mid.y+=.70
      return {position:mid.toArray(),rotation:new T.Euler().setFromQuaternion(q).toArray().slice(0,3),length:len,
        beam:matrix(mid,[.095,.25,len+.035],q), lip:matrix(mid.clone().add(new T.Vector3(0,.078,0)),[.145,.039,len+.04],q)}
    })
    return {rail,metal:[...rail.flatMap(r=>[r.beam,r.lip]),...data.posts.map(p=>post(p,.40,.1,.8,.11)),...data.boards.map(b=>post(new T.Vector3(b.x,b.y,b.z),.56,.075,1.12,.075))],
      white:data.markers.map(p=>post(p,.39,.14,.78,.12)),stripe:data.markers.map(p=>post(p,.58,.145,.16,.125))}
  },[data])
  useEffect(()=>()=>{for(const g of [data.land,data.ridges,...Object.values(data.variants)])g.dispose()},[data])
  useEffect(()=>()=>surface?.dispose(),[surface])
  useEffect(()=>()=>box.dispose(),[box])
  return <group>
    {!training&&<mesh geometry={data.ridges}><meshStandardMaterial vertexColors={!gray} color={gray?'#a9aaad':'white'} flatShading roughness={1} side={T.DoubleSide}/></mesh>}
    {training?<CityRoad gray={gray} physics={physics} wetRoad={wetRoad}/>:<mesh geometry={data.land} material={surface} receiveShadow/>}
    {training&&<TrainingGrounds stage={data} physics={physics} gray={gray}/>}
    {training?<CityCircuit weathered={weathered} stage={data} physics={physics} gray={gray}/>:<MountainPlanting data={data} gray={gray}/>}
    {['metal','white','stripe'].map((name,i)=><Batch key={name} geometry={box} matrices={hardware[name]} color={['#a0a7a0','#e9e4cf','#885734'][i]} gray={gray}/>)}
    {data.boards.map((b,i)=><group key={i} position={[b.x,b.y+1.16,b.z]} rotation={[0,b.yaw,0]}>
      <mesh geometry={box} scale={[1.26,.78,.055]}><meshLambertMaterial color="#727971"/></mesh>
      <mesh position={[0,0,.031]}><planeGeometry args={[1.24,.76]}/><meshLambertMaterial map={signFaces[b.metres===50?0:1]}/></mesh>
    </group>)}
    {physics&&<RigidBody type="fixed" colliders={false}>
      <TrimeshCollider args={[data.land.attributes.position.array,data.land.index.array,TriMeshFlags.FIX_INTERNAL_EDGES]} friction={.08}/>
      {obstacles&&<TrimeshCollider args={obstacles.trunks} friction={.65}/>}
      {obstacles?.rocks.map((rock,i)=><ConvexHullCollider key={'rock'+i} {...rock} friction={.65}/>)}
      {data.markers.map((p,i)=><CuboidCollider key={'marker'+i} args={[.07,.39,.06]} position={[p.x,p.y+.39,p.z]}/>)}
      {data.boards.map((b,i)=><React.Fragment key={'board'+i}>
        <CuboidCollider args={[.038,.56,.038]} position={[b.x,b.y+.56,b.z]}/>
        <CuboidCollider args={[.63,.39,.028]} position={[b.x,b.y+1.16,b.z]} rotation={[0,b.yaw,0]}/>
      </React.Fragment>)}
      {hardware.rail.map((r,i)=><CuboidCollider key={i} args={[.075,.35,r.length/2]} position={[r.position[0],r.position[1]-.2,r.position[2]]} rotation={r.rotation} friction={.65}/>)}
    </RigidBody>}
  </group>
})

