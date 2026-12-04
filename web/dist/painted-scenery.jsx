import React,{useLayoutEffect,useMemo,useRef} from 'react'
import {useFrame,useLoader} from '@react-three/fiber'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as T from 'three'
import cloudUrl from './assets/meadow-day-clouds.webp?url'
import treeUrl from './assets/painted-trees.glb?url'
export {treeUrl}

export function usePaintedTrees(){
  const {scene}=useLoader(GLTFLoader,treeUrl)
  return useMemo(()=>Object.fromEntries(scene.children.map(m=>[m.name,m.geometry])),[scene])
}
export function PaintedGrove({trees}){
  const kit=usePaintedTrees()
  const clusters=useMemo(()=>{
    const cells=new Map(),dummy=new T.Object3D()
    trees.forEach((t,i)=>{
      const kind=t.kind||(t.belt?'PineFar':i%3?'OakFar':'Pine')
      const key=kind+'/'+Math.floor(t.x/65)+'/'+Math.floor(t.z/65)
      if(!cells.has(key))cells.set(key,{key,kind,matrices:[]})
      dummy.position.set(t.x,t.baseHeight-.09,t.z)
      dummy.scale.setScalar(t.height)
      dummy.rotation.y=i*2.39996;dummy.updateMatrix()
      cells.get(key).matrices.push(dummy.matrix.clone())
    })
    return [...cells.values()]
  },[trees])
  return clusters.map(c=><TreeInstances key={c.key} geometry={kit[c.kind]} matrices={c.matrices}/>)
}
function TreeInstances({geometry,matrices}){
  const ref=useRef()
  useLayoutEffect(()=>{
    matrices.forEach((m,i)=>ref.current.setMatrixAt(i,m))
    ref.current.instanceMatrix.needsUpdate=true;ref.current.computeBoundingSphere()
  },[matrices])
  return <instancedMesh ref={ref} args={[geometry,undefined,matrices.length]} castShadow receiveShadow>
    <meshLambertMaterial vertexColors side={T.DoubleSide}/>
  </instancedMesh>
}
const vertexShader=`varying vec3 dir;
void main(){dir=position;vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=clip.xyww;}`
const fragmentShader=`uniform vec3 horizon,zenith;uniform bool softHorizon;varying vec3 dir;
#ifdef FIELD_CLOUDS
uniform sampler2D cloudMap;
uniform float cloudShift;
#endif
void main(){vec3 ray=normalize(dir);float t=softHorizon ? smoothstep(.40,1.,ray.y) : pow(clamp(ray.y,0.,1.),.33);
vec3 sky=mix(horizon,zenith,t);
#ifdef FIELD_CLOUDS
float elevation=ray.y/.64;
vec4 cloud=texture2D(cloudMap,vec2(atan(ray.z,ray.x)*.15915494+.5+cloudShift,clamp(elevation,0.,1.)));
sky=mix(sky,cloud.rgb,cloud.a*.89);
#endif
gl_FragColor=vec4(sky,1.);
#include <colorspace_fragment>
}`
const fieldCloudDefines={FIELD_CLOUDS:1}
export function PaintedSky({frozen,fieldClouds=false,horizon,zenith,softHorizon=false}){
  return fieldClouds ? <FieldSky/> : <SkyDome frozen={frozen} horizon={horizon} zenith={zenith} softHorizon={softHorizon}/>
}
function FieldSky(){
  const cloudMap=useLoader(T.TextureLoader,cloudUrl)
  useLayoutEffect(()=>{
    cloudMap.wrapS=T.RepeatWrapping
    cloudMap.colorSpace=T.SRGBColorSpace
    cloudMap.needsUpdate=true
  },[cloudMap])
  return <SkyDome cloudMap={cloudMap}/>
}
function SkyDome({frozen=false,cloudMap=null,horizon,zenith,softHorizon=false}){
  const uniforms=useMemo(()=>({softHorizon:{value:softHorizon},horizon:{value:new T.Color(horizon ?? (frozen?'#d8e3e9':'#e3e6d8'))},zenith:{value:new T.Color(zenith ?? (frozen?'#90b1ca':'#499bd6'))},cloudMap:{value:cloudMap},cloudShift:{value:0}}),[frozen,cloudMap,horizon,zenith,softHorizon])
  useFrame((_,dt)=>{if(cloudMap)uniforms.cloudShift.value=(uniforms.cloudShift.value+dt*.00022)%1})
  return <mesh frustumCulled={false} renderOrder={1000}>
    <sphereGeometry args={[1,32,20]}/>
    <shaderMaterial key={cloudMap?'clouds':'clear'} defines={cloudMap?fieldCloudDefines:undefined} uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader} side={T.BackSide} depthWrite={false} toneMapped={false}/>
  </mesh>
}
