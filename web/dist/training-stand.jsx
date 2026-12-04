import React,{useMemo,useEffect,useRef} from 'react'
import * as T from 'three'
import {useFrame} from '@react-three/fiber'
import {RigidBody,CuboidCollider} from '@react-three/rapier'
import {buildGrandstand} from './stand-geometry.js'

// Permanent timber grandstand on the outside of the pit straight.
export const TrainingStand=React.memo(function TrainingStand({showCrowd=true}){
  const stand=useMemo(buildGrandstand,[])
  const spectators=useRef()
  useFrame(({camera})=>{
    const dx=Math.max(0,Math.abs(camera.position.x+22)-6)
    const dz=Math.max(0,Math.abs(camera.position.z)-34)
    const distance=dx*dx+dz*dz
    if(distance>55**2)spectators.current.geometry=stand.farCrowd
    else if(distance<45**2)spectators.current.geometry=stand.crowd
  })
  const banner=useMemo(()=>{
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=96
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#223c38';ctx.fillRect(0,0,1024,96)
    ctx.fillStyle='#c69f63';ctx.fillRect(0,84,1024,6)
    ctx.textAlign='center';ctx.fillStyle='#f3f1e6';ctx.font='bold 50px Arial'
    ctx.fillText('MONZA   /   TRAINING CIRCUIT',512,65)
    const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t
  },[])
  useEffect(()=>()=>banner.dispose(),[banner])
  useEffect(()=>()=>{stand.body.dispose();stand.crowd.dispose();stand.farCrowd.dispose()},[stand])
  return <>
    <group>
      {[-8.8,8.8].map(x=><mesh key={x} position={[x,3.15,-44.86]} castShadow><boxGeometry args={[.20,6.3,.29]}/><meshStandardMaterial color="#56645d" metalness={.33} roughness={.58}/></mesh>)}
      <mesh position={[0,6.12,-44.86]} castShadow><boxGeometry args={[17.8,1.13,.32]}/><meshStandardMaterial color="#263d38"/></mesh>
      <mesh position={[0,6.12,-45.029]} rotation={[0,Math.PI,0]}><planeGeometry args={[15.0,1.10]}/><meshStandardMaterial map={banner} roughness={.85}/></mesh>
      <mesh geometry={stand.body} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={.84}/></mesh>
      <mesh ref={spectators} userData={{warmLods:[stand.crowd,stand.farCrowd]}} geometry={stand.crowd} visible={showCrowd} receiveShadow><meshStandardMaterial vertexColors roughness={.94}/></mesh>
    </group>
    <RigidBody type="fixed" colliders={false}>
      {[-8.8,8.8].map(x=><CuboidCollider key={x} args={[.10,3.15,.145]} position={[x,3.15,-44.86]}/>)}
      <CuboidCollider args={[8.9,.565,.16]} position={[0,6.12,-44.86]}/>
      <CuboidCollider args={[.14,.54,34.1]} position={[-15.8,.54,0]}/>
      <CuboidCollider args={[5.7,.47,33]} position={[-21.9,.47,0]}/>
      {Array.from({length:6},(_,row)=>{
        const h=1.02+row*.65
        return <CuboidCollider key={row} args={[.775,h/2,33]} position={[-17.5-row*1.52,h/2,0]}/>
      })}
      {[-24.6,-8.2,8.2,24.6].map(z=><React.Fragment key={z}>
        <CuboidCollider args={[6,.12,8.05]} position={[-22,7.31,z]} rotation={[0,0,-.068]}/>
        {[-7.25,7.25].map(dz=><CuboidCollider key={dz} args={[.095,3.79,.095]} position={[-27,3.79,z+dz]}/>)}
      </React.Fragment>)}
    </RigidBody>
  </>
})

