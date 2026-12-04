import React,{useEffect,useMemo,useRef} from 'react'
import {useFrame} from '@react-three/fiber'
import * as T from 'three'
import {createAE86Whip} from './ae86-antenna-rod.js'

export function RoofAntenna({motion, position=[0,1.638,.686], length=.30, opacity=1, continuous=false}){
  const lower=length*.4, upper=length*.6
  const finish={transparent:opacity<1,opacity,depthWrite:opacity===1}
  const stem=useRef(), tip=useRef()
  const whip=useMemo(()=>continuous?createAE86Whip(length):null,[continuous,length])
  useEffect(()=>()=>whip?.geometry.dispose(),[whip])
  const whipBend=useRef({x:0,z:0})
  const rates=useRef({pitch:0,roll:0})
  useFrame((_,delta)=>{
    if(!motion)return
    const pitchLoad=T.MathUtils.clamp(motion.current.forwardAccel*.019,-.26,.26)*170
    const pitchStiffness=pitchLoad>0?140:170
    const roll=T.MathUtils.clamp(motion.current.rightAccel*.022,-.30,.30)
    const bend=whip?whipBend.current:stem.current.rotation, rate=rates.current
    const frame=Math.min(delta,.05), steps=Math.max(1,Math.ceil(frame*120)), dt=frame/steps
    for(let i=0;i<steps;i++){
      rate.pitch+=(pitchLoad-bend.x*pitchStiffness-rate.pitch*11)*dt
      rate.roll+=((roll-bend.z)*170-rate.roll*11)*dt
      bend.x+=rate.pitch*dt
      bend.z+=rate.roll*dt
    }
    if(whip)whip.bend(bend.x*1.7,bend.z*1.7)
    else tip.current.rotation.set(bend.x*.75,0,bend.z*.75)
  })
  return <group name="RoofAntenna" position={position}>
    <mesh position-y={.017}><cylinderGeometry args={[.031,.042,.038,8]}/><meshStandardMaterial {...finish} color="#23282b" roughness={.77}/></mesh>
    <group position-y={.032} rotation-x={T.MathUtils.degToRad(18)}>{whip?
      <mesh name="AntennaStem" frustumCulled={false}><primitive object={whip.geometry} attach="geometry"/><meshStandardMaterial {...finish} color="#343c3e" roughness={.68}/></mesh>
      :<group ref={stem} name="AntennaStem">
      <mesh position-y={lower/2}><cylinderGeometry args={[.00864,.01368,lower,7]}/><meshStandardMaterial {...finish} color="#30393c" roughness={.62}/></mesh>
      <group ref={tip} position-y={lower}><mesh position-y={upper/2}><cylinderGeometry args={[.0054,.00864,upper,7]}/><meshStandardMaterial {...finish} color="#40494c" roughness={.58}/></mesh></group>
    </group>}</group>
  </group>
}
