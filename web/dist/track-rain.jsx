import React, {useMemo, useRef} from 'react'
import {useFrame} from '@react-three/fiber'
import * as THREE from 'three'

const levels = {light: 1, medium: 1.65, heavy: 2.5}
const vertex = `
attribute vec4 seed;
attribute float band;
uniform float rainTime, rainAmount, bufferHeight;
uniform vec2 windVelocity, windTravel;
varying vec2 local;
varying float opacity;
void main() {
  local = uv;
  float width = band < .5 ? 27. : (band < 1.5 ? 78. : 208.);
  vec3 box = vec3(width, width*.57, width);
  float fall = mix(5.8,9.6,seed.w)*mix(1.,1.33,rainAmount);
  float phase = seed.z*6.28 + rainTime*.94;
  float driftScale = mix(.78,1.22,seed.w);
  vec2 travel = windTravel*driftScale + .32*vec2(sin(phase),cos(phase));
  vec2 lateral = windVelocity*driftScale + .3008*vec2(cos(phase),-sin(phase));
  vec3 velocity = vec3(lateral.x,-fall,lateral.y);
  vec3 drifting = seed.xyz*box + vec3(travel.x,-fall*rainTime,travel.y);
  // The camera selects the nearest periodic copy. Within that copy a drop's
  // world position is independent of the camera, including during turns.
  vec3 offset = mod(drifting-cameraPosition+box*.5,box)-box*.5;
  float dist = length(offset);
  float inner = band < .5 ? .9 : (band < 1.5 ? 7. : 22.);
  float edge = max(max(abs(offset.x)/box.x,abs(offset.z)/box.z),abs(offset.y)/box.y);
  opacity = smoothstep(inner,inner*1.42,dist)*(1.-smoothstep(.40,.495,edge));
  if(opacity < .006) { gl_Position=vec4(2.,2.,2.,1.); return; }
  vec3 head = cameraPosition + offset;
  vec3 tail = head - velocity * mix(.032,.071,seed.w)*mix(1.,1.3,rainAmount);
  vec4 h = projectionMatrix * viewMatrix * vec4(head,1.);
  vec4 t = projectionMatrix * viewMatrix * vec4(tail,1.);
  if(min(h.w,t.w)<.3) { gl_Position=vec4(2.,2.,2.,1.); return; }
  float aspect = projectionMatrix[1][1]/projectionMatrix[0][0];
  vec2 direction=(h.xy/h.w-t.xy/t.w)*vec2(aspect,1.);
  vec2 normal=normalize(vec2(-direction.y,direction.x)+vec2(.000001,0.));
  float pixelWidth=clamp((.005+.008*seed.w)*projectionMatrix[1][1]*bufferHeight/h.w,.90,2.9);
  vec4 clip=mix(t,h,uv.y);
  clip.xy+=normal/vec2(aspect,1.)*(uv.x*2.-1.)*pixelWidth/bufferHeight*clip.w;
  gl_Position=clip;
}`
const fragment = `
uniform vec3 rainTint;
uniform float nightScale;
varying vec2 local;
varying float opacity;
void main() {
  float edge=1.-smoothstep(.24,1.,abs(local.x*2.-1.));
  float trail=smoothstep(0.,.72,local.y)*(1.-smoothstep(.81,1.,local.y));
  vec3 tint=mix(vec3(.085,.13,.16),rainTint,smoothstep(.32,.75,local.y));
  gl_FragColor=vec4(tint,opacity*edge*trail*.76*nightScale);
  #include <colorspace_fragment>
}`

export function TrackRain({atmosphere, mode, night}) {
  const mesh=useRef()
  const wind=useMemo(()=>({
    velocity:new THREE.Vector2(), travel:new THREE.Vector2(),
    target:new THREE.Vector2(), sight:new THREE.Vector3(), initialized:false,
  }),[])
  const particles=useMemo(()=>{
    const count=Math.round(atmosphere.lightDrops*levels[mode]*24)
    const seeds=new Float32Array(count*4), bands=new Float32Array(count)
    let state=1986
    for(let i=0;i<count;i++){
      for(let j=0;j<4;j++){
        state=(Math.imul(state,1664525)+1013904223)>>>0
        seeds[i*4+j]=state/4294967296
      }
      bands[i]=i%24<2?0:i%24<9?1:2
    }
    return {seeds,bands,count}
  },[atmosphere,mode])
  const uniforms=useMemo(()=>({
    rainTime:{value:0}, rainAmount:{value:({light:0,medium:.5,heavy:1})[mode]},
    windVelocity:{value:wind.velocity}, windTravel:{value:wind.travel},
    bufferHeight:{value:1080}, rainTint:{value:new THREE.Color(atmosphere.rainTint)},
    nightScale:{value:night?.68:1},
  }),[atmosphere,mode,night,wind])
  useFrame(({clock,gl,camera},dt)=>{
    const active=mesh.current.material.uniforms
    camera.getWorldDirection(wind.sight)
    wind.target.set(-wind.sight.x,-wind.sight.z).normalize().multiplyScalar(6.5+5*active.rainAmount.value)
    if (!wind.initialized) {
      wind.velocity.copy(wind.target)
      wind.initialized=true
    }
    wind.velocity.lerp(wind.target,1-Math.exp(-dt*6))
    wind.travel.addScaledVector(wind.velocity,dt)
    active.windVelocity.value.copy(wind.velocity)
    active.windTravel.value.copy(wind.travel)
    active.rainTime.value=clock.elapsedTime
    active.bufferHeight.value=gl.domElement.height
  },.75)
  return <mesh ref={mesh} frustumCulled={false} renderOrder={6}>
    <instancedBufferGeometry instanceCount={particles.count}>
      <bufferAttribute attach="index" args={[indices,1]} />
      <bufferAttribute attach="attributes-position" args={[positions,3]} />
      <bufferAttribute attach="attributes-uv" args={[uvs,2]} />
      <instancedBufferAttribute attach="attributes-seed" args={[particles.seeds,4]} />
      <instancedBufferAttribute attach="attributes-band" args={[particles.bands,1]} />
    </instancedBufferGeometry>
    <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}
      depthTest depthWrite={false} transparent side={THREE.DoubleSide} forceSinglePass toneMapped={false} />
  </mesh>
}

const indices=new Uint16Array([0,1,2,2,1,3])
const positions=new Float32Array([0,0,0,1,0,0,0,1,0,1,1,0])
const uvs=new Float32Array([0,0,1,0,0,1,1,1])
