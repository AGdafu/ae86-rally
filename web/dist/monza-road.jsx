import React,{useEffect,useMemo} from 'react'
import {useLoader} from '@react-three/fiber'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {RigidBody,TrimeshCollider} from '@react-three/rapier'
import {TriMeshFlags} from '@dimforge/rapier3d-compat'
import {mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import roadUrl from './assets/monza-city-road.glb?url'
import barriersUrl from './assets/monza-barriers.glb?url'
export const roadAssets=[roadUrl,barriersUrl]

export function CityRoad({gray,physics,wetRoad=0}){
  const [road,barriers]=useLoader(GLTFLoader,roadAssets)
  const wall=barriers.scene.children[0].geometry
  const contact=useMemo(()=>{
    const positions=new T.BufferGeometry()
    positions.setAttribute('position',wall.attributes.position)
    positions.setIndex(wall.index)
    const welded=mergeVertices(positions)
    return [welded.attributes.position.array,welded.index.array,TriMeshFlags.FIX_INTERNAL_EDGES]
  },[wall])
  const grain=useMemo(()=>{
    const pixels=new Uint8Array(64*64*4)
    let seed=17
    for(let i=0;i<pixels.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      pixels.fill(230+(seed>>>27)*.78,i,i+3);pixels[i+3]=255
    }
    const texture=new T.DataTexture(pixels,64,64)
    texture.wrapS=texture.wrapT=T.RepeatWrapping
    texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter
    texture.magFilter=T.LinearFilter;texture.needsUpdate=true
    return texture
  },[])
  const material=useMemo(()=>{
    const m=new T.MeshLambertMaterial({vertexColors:!gray,color:gray?'#aaa9a3':'white',map:grain})
    m.onBeforeCompile=shader=>{shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=position.xz*.42;')}
    return m
  },[grain,gray])
  useEffect(()=>{
    material.color.set(gray?'#aaa9a3':'white').multiplyScalar(1-wetRoad)
  },[material,gray,wetRoad])
  useEffect(()=>()=>material.dispose(),[material])
  useEffect(()=>()=>grain.dispose(),[grain])
  return <>
    {road.scene.children.map(m=><mesh key={m.uuid} geometry={m.geometry} material={material} matrixAutoUpdate={false} receiveShadow/>)}
    <mesh geometry={wall} receiveShadow><meshLambertMaterial flatShading vertexColors={!gray} color={gray?'#a8a8a4':'white'}/></mesh>
    {physics&&<RigidBody type="fixed" colliders={false}><TrimeshCollider args={contact} friction={.65}/></RigidBody>}
  </>
}
