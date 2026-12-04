import React,{useMemo,useRef,useEffect} from 'react'
import * as T from 'three'
import {paintCanvas} from './rally-five-paint.js'
import {useFrame} from '@react-three/fiber'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

function wheelGeometry(kind,r,w){
  const isRally=kind==='rally', isFormula=kind==='fe', count=isRally?10:8
  const rim=r*(isRally?.78:isFormula?.62:.67)
  // Positive X faces outboard. Mirror the completed wheel for the left side.
  function lathe(profile,segments=isRally||isFormula?20:40){
    return new T.LatheGeometry(profile.map(([ax,rad])=>new T.Vector2(rad,ax)),segments).rotateZ(-Math.PI/2).toNonIndexed()
  }
  const tire=lathe([[-w*.50,rim],[-w*.53,r*.83],[-w*.47,r*.96],[-w*.32,r],[w*.32,r],[w*.47,r*.96],[w*.53,r*.83],[w*.50,rim]])
  const alloy=[lathe([[w*.50,rim*1.03],[w*.535,rim],[w*.53,rim*.92],[w*.39,rim*.89]])]
  const hub=lathe([[w*.39,0],[w*.39,rim*.32],[w*.52,rim*.31],[w*.54,0]])
  const rotor=lathe([[w*.26,0],[w*.26,rim*.83],[w*.28,rim*.83],[w*.28,0]])
  if(isRally){
    const disc=new T.Shape()
    disc.absarc(0,0,rim*.97,0,2*Math.PI,false)
    for(let i=0;i<10;i++){
      const angle=i*Math.PI/5,hole=new T.Path()
      hole.absarc(rim*.72*Math.cos(angle),rim*.72*Math.sin(angle),rim*.106,0,2*Math.PI,true)
      disc.holes.push(hole)
    }
    alloy.push(new T.ShapeGeometry(disc,10).rotateY(Math.PI/2).translate(w*.526,0,0).toNonIndexed())
  }else for(let j=0;j<count;j++){
    const a=j*2*Math.PI/count, point=(ax,rad,da)=>[w*ax,rad*Math.cos(a+da),rad*Math.sin(a+da)]
    const v=[point(.45,rim*.24,-.21),point(.48,rim*.96,-.10),point(.48,rim*.96,.09),point(.46,rim*.24,.15)]
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([...v[0],...v[1],...v[2],...v[0],...v[2],...v[3]],3));g.computeVertexNormals();alloy.push(g)
  }
  alloy.forEach(g=>g.deleteAttribute('uv'))
  const spokes=mergeGeometries(alloy);alloy.forEach(g=>g.dispose())
  return [tire,rotor,spokes,hub]
}
function AxleWheel({kind,r,w,position,side,front,motion,sidewall,geos}){
  const turn=useRef(),spin=useRef()
  useFrame(()=>{
    if(!motion)return
    if(front)turn.current.rotation.y=motion.current.steer
    spin.current.rotation.x=-motion.current.distance/r
  })
  const palette=['#25282b','#42494c',kind==='rally'?'#f9f5e3':kind==='fe'?'#666d74':'#a4afb0',kind==='fe'?'#be3039':'#778184']
  return <group name={(front?'Front':'Rear')+(side<0?'Left':'Right')} position={position} ref={turn}>
    <group ref={spin}><group rotation={[0,side<0?Math.PI:0,0]}>
      {geos.map((g,i)=><mesh key={i} geometry={g} castShadow={i===0}><meshStandardMaterial side={T.DoubleSide} color={palette[i]} flatShading={kind==='fe'&&i!==0} metalness={kind==='rally'?.03:i?.51:.01} roughness={i?.38:.86}/></mesh>)}
      {sidewall&&<mesh position={[w*.55,0,0]} rotation={[0,Math.PI/2,0]}><planeGeometry args={[2*r,2*r]}/><meshStandardMaterial map={sidewall} transparent alphaTest={.48} roughness={.86}/></mesh>}
    </group></group>
  </group>
}
export function VisualWheels({kind,motion,frontWheelX=.981,rearWheelX,frontZ=-1.28,rearZ=1.28,rallyRadius=.414}){
  const fe=kind==='fe', rally=kind==='rally'
  const frontRadius=fe?.409:rally?rallyRadius:.374,frontWidth=fe?.32:rally?.29:.245
  const frontGeos=useMemo(()=>wheelGeometry(kind,frontRadius,frontWidth),[kind,frontRadius,frontWidth])
  const rearGeos=useMemo(()=>fe?wheelGeometry(kind,.434,.39):frontGeos,[kind,fe,frontGeos])
  useEffect(()=>()=>{for(const g of new Set([...frontGeos,...rearGeos]))g.dispose()},[frontGeos,rearGeos])
  const sidewall=useMemo(()=>{
    if(!rally)return null
    const canvas=paintCanvas(256,256)
    const ctx=canvas.getContext('2d');ctx.translate(128,128);ctx.fillStyle='#eadfc9';ctx.font='900 19px Arial';ctx.textAlign='center'
    for(const rotation of [0,Math.PI])for(const [i,letter] of Array.from('RALLY 05').entries()){
      ctx.save();ctx.rotate(rotation+(i-3.5)*.135);ctx.fillText(letter,0,-105);ctx.restore()
    }
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;return map
  },[rally])
  useEffect(()=>()=>sidewall?.dispose(),[sidewall])
  return [-1,1].flatMap(side=>[true,false].map(front=>{
    const r=fe&&!front?.434:frontRadius
    const z=fe?(front?-1.38:1.36):(front?frontZ:rearZ)
    const x=fe?1.08:rally?(front?frontWheelX:rearWheelX??.981):front?.887:.908
    return <AxleWheel key={side+':'+front} kind={kind} side={side} front={front} r={r} sidewall={sidewall}
      geos={front?frontGeos:rearGeos} w={fe&&!front?.39:frontWidth} position={[side*x,r-(fe?.10:.115),z]} motion={motion}/>
  }))
}

