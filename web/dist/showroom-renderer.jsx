import React,{Suspense,useEffect} from 'react'
import {createRoot,extend} from '@react-three/fiber'
import * as T from 'three'
import {FERaceModel} from './fe-model.jsx'
import {ClosedWheelModel} from './closed-wheel-model.jsx'
import {ImportedAE86} from './imported-ae86.jsx'

export function DisplayCar({model,motion,wing}){
  if(model==='fe')return <FERaceModel motion={motion} headlightsOn={false} brakeLightsOn={false}/>
  if(model==='rally1')return <ClosedWheelModel rally motion={motion} headlightsOn={false}/>
  return <group position={[0,-.15,0]}><ImportedAE86 motion={motion} wing={wing}/></group>
}

function Built({prepare}){
  useEffect(()=>{prepare()},[prepare])
  return null
}

export function createShowroom(canvas,options,notify){
  extend(T)
  const gl=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  gl.toneMapping=T.ACESFilmicToneMapping
  gl.toneMappingExposure=1.08
  const camera=new T.PerspectiveCamera(33,1,.1,80)
  const target=new T.Vector3(0,.72,0)
  const orbit=new T.Spherical().setFromVector3(new T.Vector3(-4.8,2.6,-4.8).sub(target))
  let goalTheta=orbit.theta,goalPhi=orbit.phi,lastDraw=0
  const aim=()=>{camera.position.setFromSpherical(orbit).add(target);camera.lookAt(target)}
  aim()
  const scene=new T.Scene()
  const root=createRoot(canvas)
  const nodes={},motions={}
  let parked=options.selected,selected=parked,run=null,ready=false,closed=false,frame=0,store
  const schedule=()=>{if(ready && !frame && !closed)frame=requestAnimationFrame(draw)}
  function draw(now){
    frame=0
    const dt=Math.min(40,Math.max(1,now-lastDraw))
    lastDraw=now
    const follow=1-Math.exp(-dt/19)
    const rotating=Math.abs(goalTheta-orbit.theta)+Math.abs(goalPhi-orbit.phi)>.0001
    orbit.theta=rotating?orbit.theta+(goalTheta-orbit.theta)*follow:goalTheta
    orbit.phi=rotating?orbit.phi+(goalPhi-orbit.phi)*follow:goalPhi
    aim()
    if(!run && selected!==parked){
      run={from:parked,to:selected,start:now}
      nodes[selected].position.z=15
      nodes[selected].visible=true
    }
    if(run){
      const t=Math.min(1,(now-run.start)/920)
      const out=Math.min(1,t/.74),enter=T.MathUtils.clamp((t-.18)/.82,0,1)
      for(const [id,z] of [[run.from,-15*out*out],[run.to,15*(1-enter)**2]]){
        motions[id].current.distance+=nodes[id].position.z-z
        nodes[id].position.z=z
      }
      nodes[run.from].visible=out<1
      gl.shadowMap.needsUpdate=true
      if(t===1){parked=run.to;run=null;if(parked===selected)notify({type:'park',id:parked})}
    }
    store.getState().advance(now/1000,false)
    if(run || parked!==selected || rotating)schedule()
  }
  async function prepare(){
    await gl.compileAsync(scene,camera)
    if(closed)return
    // Draw with the real framebuffer and lighting to upload all wheels, decals and glass.
    // Compiling alone leaves vertex buffers and textures pending until first use.
    const viewport=gl.getViewport(new T.Vector4())
    gl.setViewport(0,0,8,8)
    gl.shadowMap.needsUpdate=true
    gl.render(scene,camera)
    gl.setViewport(viewport)
    for(const id in nodes)nodes[id].visible=id===parked
    gl.shadowMap.needsUpdate=true
    gl.render(scene,camera)
    ready=true
    notify({type:'ready'})
    schedule()
  }
  let dimensions=options
  function resize(size){
    dimensions=size
    if(!store)return
    store.getState().setDpr(size.dpr)
    store.getState().setSize(size.width,size.height)
    camera.aspect=size.width/size.height
    camera.updateProjectionMatrix()
    schedule()
  }
  const init=async()=>{
    await root.configure({gl,scene,camera,frameloop:'never',dpr:options.dpr,size:{width:options.width,height:options.height,top:0,left:0},
      shadows:{enabled:true,autoUpdate:false,type:T.PCFShadowMap}})
    if(closed)return
    store=root.render(<Suspense fallback={null}>
      <color attach="background" args={['#12181c']}/>
      <ambientLight intensity={1.25} color="#dce8ec"/>
      <directionalLight position={[-4,7,-5]} intensity={4.5} color="#fff0c9" castShadow shadow-mapSize={[512,512]}/>
      <directionalLight position={[4,3,4]} intensity={2.2} color="#85b9ff"/>
      {Object.entries(options.models).map(([id,model])=>{
        motions[id]={current:{distance:0,steer:0,rearLeftOffset:0,rearRightOffset:0,forwardAccel:0,rightAccel:0}}
        return <group key={id} ref={n=>{nodes[id]=n}} name={'ShowroomCar-'+id} position-y={-.05}>
          <DisplayCar model={model} motion={motions[id]} wing={options.wing}/>
        </group>
      })}
      <mesh rotation={[-Math.PI/2,0,0]} position={[0,-.2,0]} receiveShadow><circleGeometry args={[5.2,48]}/><meshStandardMaterial color="#283138" roughness={.82}/></mesh>
      <Built prepare={()=>prepare().catch(error=>notify({type:'error',reason:error.message}))}/>
    </Suspense>)
    resize(dimensions)
  }
  init().catch(error=>notify({type:'error',reason:error.message}))
  return {
    input(message){
      if(message.type==='size')resize(message)
      if(message.type==='select')selected=message.id
      if(message.type==='drag'){
        goalTheta-=message.x
        goalPhi=T.MathUtils.clamp(goalPhi-message.y,.00001,Math.PI*.49)
      }
      schedule()
    },
    close(){closed=true;cancelAnimationFrame(frame);root.unmount()}
  }
}
