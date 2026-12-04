import React,{useEffect,useLayoutEffect,useMemo} from 'react'
import {useFrame,useLoader} from '@react-three/fiber'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as T from 'three'
import {RoofAntenna} from './roof-antenna.jsx'
import carUrl from './assets/a186.glb?url'

export function preloadAE86() {
  useLoader.preload(GLTFLoader, carUrl)
}

export const defaultAE86Wing='D'
const previewWing=new URLSearchParams(location.search).get('wing') || defaultAE86Wing

export function ImportedAE86({motion,headlightsOn=false,brakeLightsOn=false,ghostOpacity,wing=previewWing}){
  const {scene,scenes}=useLoader(GLTFLoader,carUrl)
  const car=useMemo(()=>{
    const root=scene.clone(true),materials=new Map()
    const accessory=scenes.find(option=>option.name==='Wing'+wing)
    if(accessory)root.add(accessory.children[0].clone(true))
    root.traverse(part=>{
      if(!part.isMesh)return
      const source=part.material
      part.castShadow=ghostOpacity===undefined
      if(!materials.has(source.name)){
        const material=source.clone()
        if(ghostOpacity!==undefined){
          material.transparent=true;material.opacity=ghostOpacity;material.depthWrite=false;material.side=T.FrontSide
        }
        materials.set(source.name,material)
      }
      part.material=materials.get(source.name)
    })
    const wheels=['Wheel_FL','Wheel_FR','Wheel_RL','Wheel_RR'].map(name=>root.getObjectByName(name))
    wheels.forEach(wheel=>{wheel.rotation.order='YXZ'})
    return {root,wheels,materials}
  },[scene,scenes,wing,ghostOpacity])
  useEffect(()=>()=>car.materials.forEach(material=>material.dispose()),[car])
  useLayoutEffect(()=>{
    if(ghostOpacity!==undefined)return
    car.materials.get('A186 headlight').emissive.set(headlightsOn?'#fff1bd':'#000000')
    car.materials.get('A186 brake light').emissive.set(brakeLightsOn?'#ff352d':headlightsOn?'#781b17':'#000000')
    car.materials.get('A186 amber tail').emissive.set(brakeLightsOn?'#ff9c19':headlightsOn?'#80510c':'#000000')
  },[car,headlightsOn,brakeLightsOn,ghostOpacity])
  useFrame(()=>{
    if(!motion)return
    car.wheels.forEach((wheel,i)=>{
      const offset=i===2?motion.current.rearLeftOffset:i===3?motion.current.rearRightOffset:0
      wheel.rotation.x=(motion.current.distance+offset)/.35
      if(i<2)wheel.rotation.y=motion.current.steer
    })
  })
  return <group name="A186">
    <group rotation={[0,Math.PI,0]}><primitive object={car.root} dispose={null}/></group>
    <RoofAntenna continuous motion={motion} position={[0,1.331,.5]} length={.40} opacity={ghostOpacity}/>
  </group>
}
