import React,{useEffect,useMemo} from 'react'
import * as T from 'three'
import {useThree} from '@react-three/fiber'
import {ConvexHullCollider,RigidBody} from '@react-three/rapier'
import {CrystalBoundary} from './monza-perimeter.jsx'
import {buildCity} from './monza-city-geometry.js'

function glazing(){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const c=canvas.getContext('2d'),light=c.createLinearGradient(0,0,110,128)
  light.addColorStop(0,'#d8e5e9');light.addColorStop(.43,'#f5faf9');light.addColorStop(.44,'#c6d8dc');light.addColorStop(1,'#859ea9')
  c.fillStyle=light;c.fillRect(0,0,128,128)
  c.fillStyle='#7c939d';c.fillRect(0,0,128,15)
  c.fillStyle='#425d6d';c.fillRect(0,0,128,4);c.fillRect(0,14,128,3);c.fillRect(0,0,4,128)
  c.fillStyle='#c9d5d7';c.fillRect(4,0,2,128);c.fillRect(0,124,128,3)
  const texture=new T.CanvasTexture(canvas)
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.colorSpace=T.SRGBColorSpace
  return texture
}
function Board({sign}){
  const gl=useThree(state=>state.gl)
  const map=useMemo(()=>{
    const c=document.createElement('canvas');c.width=1024;c.height=Math.round(c.width*sign.h/sign.w)
    const ctx=c.getContext('2d')
    const w=c.width,h=c.height
    ctx.fillStyle='#102534';ctx.fillRect(0,0,w,h)
    let left=0
    if(sign.chevrons){
      ctx.fillStyle='#f5c568'
      for(const x of [.055,.22]){
        ctx.beginPath()
        for(const [i,[dx,y]] of [[.10,.16],[.17,.16],[.08,.50],[.17,.84],[.10,.84],[.01,.50]].entries()){
          if(i===0)ctx.moveTo((x+dx)*w,y*h);else ctx.lineTo((x+dx)*w,y*h)
        }
        ctx.closePath();ctx.fill()
      }
      left=.43*w
    }
    ctx.font='900 '+h+'px Arial, sans-serif'
    const ink=ctx.measureText(sign.label)
    const scale=Math.min(h*.76/(ink.actualBoundingBoxAscent+ink.actualBoundingBoxDescent),(w-left)*.9/ink.width)
    ctx.translate((w+left)/2,h/2);ctx.scale(scale,scale)
    ctx.textAlign='center';ctx.fillStyle='#fffbed'
    ctx.fillText(sign.label,0,(ink.actualBoundingBoxAscent-ink.actualBoundingBoxDescent)/2)
    const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace
    t.anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy());return t
  },[sign,gl])
  useEffect(()=>()=>map.dispose(),[map])
  return <mesh position={sign.position} rotation={[0,Math.PI,0]}><planeGeometry args={[sign.w,sign.h]}/><meshBasicMaterial map={map}/></mesh>
}
export function CityCircuit({stage,physics,gray,weathered=false}){
  const city=useMemo(()=>buildCity(stage),[stage]),glass=useMemo(glazing,[])
  const materials=useMemo(()=>[null,glass].map(map=>new T.MeshLambertMaterial({
    vertexColors:!gray,color:gray?'#aaa9a3':'white',map:gray?null:map
  })),[glass,gray])
  useEffect(()=>()=>materials.forEach(material=>material.dispose()),[materials])
  useEffect(()=>()=>city.meshes.forEach(m=>m.geometry.dispose()),[city])
  useEffect(()=>()=>glass.dispose(),[glass])
  return <>
    <CrystalBoundary weathered={weathered} stage={stage} gray={gray} physics={physics}/>
    {city.meshes.map(({geometry,glazed})=><mesh key={geometry.uuid} geometry={geometry} material={materials[Number(glazed)]} matrixAutoUpdate={false} receiveShadow/>)}
    {!gray&&city.signs.map(s=><Board key={s.label} sign={s}/>)}
    {physics&&<RigidBody type="fixed" colliders={false}>{city.hulls.map((h,i)=><ConvexHullCollider key={i} args={[h]} friction={.65}/>)}</RigidBody>}
  </>
}
