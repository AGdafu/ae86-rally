import React,{useEffect,useMemo} from 'react'
import * as T from 'three'
import {RigidBody,CuboidCollider} from '@react-three/rapier'
import {monzaRim} from './monza-envelope.js'

function buildBoundary(stage){
  const ring=[],walls=[],base=[],baseColors=[],panels=[],tints=[],lines=[],lineColors=[]
  const color=new T.Color(),cx=36,cz=-3,height=168
  function face(positions,colors,a,b,c,tint,alpha){
    positions.push(...a,...b,...c)
    color.set(tint)
    for(let i=0;i<3;i++){colors.push(color.r,color.g,color.b);if(alpha!==undefined)colors.push(alpha)}
  }
  function seam(a,b,tint){
    lines.push(...a,...b)
    color.set(tint);lineColors.push(color.r,color.g,color.b,color.r,color.g,color.b)
  }
  const miters=monzaRim.map(([x,z],i)=>{
    const [px,pz]=monzaRim[(i+monzaRim.length-1)%monzaRim.length],[nx,nz]=monzaRim[(i+1)%monzaRim.length]
    const a=new T.Vector2(pz-z,x-px).normalize(),b=new T.Vector2(z-nz,nx-x).normalize()
    return a.clone().add(b).multiplyScalar(1/(1+a.dot(b)))
  })
  monzaRim.forEach(([x,z],i)=>{
    const [ex,ez]=monzaRim[(i+1)%monzaRim.length],dx=ex-x,dz=ez-z,len=Math.hypot(dx,dz)
    const count=Math.ceil(len/42)
    for(let j=0;j<count;j++)ring.push([x+dx*j/count,z+dz*j/count])
    walls.push({position:[x+dx/2,3,z+dz/2],rotation:[0,Math.atan2(dx,dz),0],args:[.42,4.9,len/2+.10]})
    // The bevelled plinth, service strip and luminous sill all follow the same outline.
    const point=(u,offset,h)=>{
      const m=miters[i],n=miters[(i+1)%miters.length]
      const px=x+u*dx+(m.x+(n.x-m.x)*u)*offset,pz=z+u*dz+(m.y+(n.y-m.y)*u)*offset
      return [px,stage.groundAt(px,pz)+h,pz]
    }
    const steps=Math.ceil(len/4),bands=[[-2.8,.018,-.78,.018,'#889ca6'],[-.78,.018,-.50,.18,'#556b79'],
      [-.50,.18,-.50,1.18,'#384e61'],[-.50,1.18,-.50,1.32,'#72d7e5'],[-.50,1.32,-.34,1.55,'#496477'],
      [-.34,1.55,.36,1.55,'#afced5'],[.36,1.55,.45,.1,'#475f73'],[.45,.1,0,-2.4,'#566d7b'],
      [0,-2.4,-2.6,-5.8,'#344759'],[-2.6,-5.8,-5.4,-7.2,'#273847']]
    for(let j=0;j<steps;j++)for(const [o,y,p,h,tint] of bands){
      const a=point(j/steps,o,y),b=point((j+1)/steps,o,y),c=point((j+1)/steps,p,h),d=point(j/steps,p,h)
      face(base,baseColors,a,b,d,tint);face(base,baseColors,b,c,d,tint)
    }
  })
  function node(i,angle){
    const [x,z]=ring[i%ring.length],r=Math.cos(angle),s=Math.sin(angle)
    return [cx+(x-cx)*r,1.55+height*s+stage.groundAt(x,z)*r,cz+(z-cz)*r]
  }
  // One transparent skin. Every panel is drawn once from either side of the enclosure.
  const angles=[0,.24,.51,.82,1.15,Math.PI/2],palette=['#188c9d','#5266ab','#46b6bc','#4b8ac6']
  for(let i=0;i<ring.length;i+=2){
    const [x,z]=ring[i],y=stage.groundAt(x,z),peak=[x,5.25+y,z]
    const footing=[[x-.71,y+1.28,z],[x,y+1.28,z+.71],[x+.71,y+1.28,z],[x,y+1.28,z-.71]]
    const gem=footing.map(([px,,pz])=>[x+(px-x)*.74,y+3.55,z+(pz-z)*.74])
    for(let j=0;j<4;j++){
      const k=(j+1)%4
      face(base,baseColors,footing[j],footing[k],gem[k],'#344d60')
      face(base,baseColors,footing[j],gem[k],gem[j],'#4d7986')
      face(base,baseColors,gem[j],gem[k],peak,['#267c9e','#48c6c6','#a0e6dc','#6597d3'][j])
    }
  }
  for(let row=0;row<angles.length-1;row++)for(let i=0;i<ring.length;i++){
    const a=node(i,angles[row]),b=node(i+1,angles[row]),c=node(i+1,angles[row+1]),d=node(i,angles[row+1])
    const k=(i*7+row*3)%4,l=(k+1+row)%4,alpha=row===0?.16:.13
    if((i+row)%2===0){
      face(panels,tints,a,b,d,palette[k],alpha)
      if(row<angles.length-2){face(panels,tints,b,c,d,palette[l],alpha*.72);seam(b,d,'#71a3b4')}
    }else{
      face(panels,tints,a,b,c,palette[k],alpha)
      if(row<angles.length-2){face(panels,tints,a,c,d,palette[l],alpha*.72);seam(a,c,'#71a3b4')}
    }
    seam(a,b,row===0?'#7ce5eb':'#82b9cc');seam(a,d,i%3===0?'#92d8e2':'#82b1c2')
    if(i%3===0){
      const next=node(i+1,angles[row]),upper=node(i+1,angles[row+1])
      const width=.54/Math.max(1,Math.hypot(next[0]-a[0],next[2]-a[2]))
      const edge=a.map((v,j)=>v+(next[j]-v)*width),cap=d.map((v,j)=>v+(upper[j]-v)*width)
      face(panels,tints,a,edge,d,'#28748a',.58)
      face(panels,tints,edge,cap,d,'#81c9cf',.58)
    }
  }
  function geometry(pos,col,size){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(col,size))
    g.computeBoundingSphere();return g
  }
  return {base:geometry(base,baseColors,3),skin:geometry(panels,tints,4),seams:geometry(lines,lineColors,3),walls}
}

// The shell is translucent. Fade its contribution through the same linear fog as
// the circuit behind it; mixing an extra fog-coloured layer would brighten it.
function fadeShellInFog(shader){
  shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
    #ifdef USE_FOG
      gl_FragColor.a *= 1. - smoothstep(fogNear, fogFar, vFogDepth);
    #endif`)
}
export function CrystalBoundary({stage,gray,physics,weathered=false}){
  const city=useMemo(()=>buildBoundary(stage),[stage])
  useEffect(()=>()=>{city.base.dispose();city.skin.dispose();city.seams.dispose()},[city])
  return <>
    <mesh geometry={city.base}><meshBasicMaterial vertexColors={!gray} color={gray?'#969b9c':'white'} side={T.DoubleSide}/></mesh>
    <mesh geometry={city.skin} renderOrder={2}><meshBasicMaterial vertexColors transparent key={String(weathered)} fog={weathered} onBeforeCompile={fadeShellInFog} depthWrite={false} side={T.DoubleSide} forceSinglePass/></mesh>
    <lineSegments geometry={city.seams} renderOrder={3}><lineBasicMaterial vertexColors transparent key={String(weathered)} fog={weathered} onBeforeCompile={fadeShellInFog} opacity={.82} depthWrite={false}/></lineSegments>
    {physics&&<RigidBody type="fixed" colliders={false}>{city.walls.map((wall,i)=><CuboidCollider key={i} {...wall}/>)}</RigidBody>}
  </>
}
