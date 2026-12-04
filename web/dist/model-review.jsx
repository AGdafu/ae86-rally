import React,{useLayoutEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Canvas,useThree} from '@react-three/fiber'
import {OrbitControls,ContactShadows} from '@react-three/drei'
import * as T from 'three'
import {ClosedWheelModel as RallyHatch} from './closed-wheel-model.jsx'
import {ImportedAE86,defaultAE86Wing} from './imported-ae86.jsx'
import {FERaceModel} from './fe-model.jsx'
import {MountainScene} from './mountain-scene.jsx'
import {MOUNTAIN,roadY} from './mountain-stage.js'

const track={curve:new T.CatmullRomCurve3(MOUNTAIN.points.map(([x,z])=>new T.Vector3(x,0,z)),true,'centripetal',.32)}
function mountainCamera(t,side,lift,lookAhead){
  const p=track.curve.getPointAt(t),d=track.curve.getTangentAt(t),target=track.curve.getPointAt(t+lookAhead)
  p.x+=side*d.z;p.z-=side*d.x;p.y=roadY(p.x,p.z)+lift;target.y=roadY(target.x,target.z)+.5
  return [p.toArray(),target.toArray()]
}
const landViews=[mountainCamera(.043,-2,2.3,.073),mountainCamera(.275,-30,37,.072),mountainCamera(.568,8,1.48,.034),[[0,167,118],[4,4,-3]]]
const carViews=[[[4.6,2.45,-5.9],[0,.74,0]], [[-4.4,2.24,5.95],[0,.78,0]], [[6.9,1.65,.04],[0,.77,0]], [[0,1.27,6.25],[0,.76,.44]]]
const rallyRearViews=[[[0,4.02,6.22],[0,.76,-.12]],[[0,1.08,5.45],[0,.84,.1]]]
function Camera({land,view,rally}){
  const {camera,size}=useThree(), orbit=useRef()
  useLayoutEffect(()=>{
    const [eye,at]=(rally&&view>=3)?rallyRearViews[view-3]:rally&&view===0?[[-3.95,4.56,-5.96],[0,.70,-.30]]:(land?landViews:carViews)[view]
    camera.position.fromArray(eye);camera.near=.07;camera.far=1000
    camera.fov=land?54:rally?T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(16))*Math.max(1,1.18*size.height/size.width))):32
    camera.updateProjectionMatrix()
    orbit.current.target.fromArray(at);orbit.current.update()
  },[camera,land,view,rally,size.width,size.height])
  return <OrbitControls ref={orbit} makeDefault minDistance={land?1:2.3} maxDistance={land?320:14} maxPolarAngle={Math.PI*.49}/>
}
function Review(){
  const query=new URLSearchParams(location.search)
  const requested=query.get('asset')||'land'
  const [wing,setWing]=useState(['A','B','C','D'].includes(query.get('wing'))?query.get('wing'):defaultAE86Wing)
  const [asset,setAsset]=useState(['land','ae86','rally','fe'].includes(requested)?requested:'ae86'),land=asset==='land'
  const [view,setView]=useState(Math.max(0,Math.min(asset==='rally'?4:3,parseInt(query.get('view'),10)||0))),[gray,setGray]=useState(query.has('clay'))
  const select=id=>{setAsset(id);setView(0)}
  return <main><Canvas shadows dpr={[1,1.5]} camera={{position:[5,2,-6],far:1000}} gl={{antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:true}}>
    <color attach="background" args={[land?(gray?'#c6c8c6':'#adc5d1'):'#b9c1bc']}/>
    <fog attach="fog" args={[land?(gray?'#c6c8c6':'#adc5d1'):'#b9c1bc',land?(view===3?170:65):18,land?(view===3?540:350):50]}/>
    <hemisphereLight args={['#f2f6fa',land?'#777858':'#8f9592',1.75]}/>
    <directionalLight position={land?[-60,88,38]:[-4,7,-4]} intensity={2.25} color="#fff2dd" castShadow shadow-mapSize={[2048,2048]} shadow-bias={-.00025} shadow-normalBias={.025} shadow-camera-left={land?-95:-6} shadow-camera-right={land?95:6} shadow-camera-top={land?95:6} shadow-camera-bottom={land?-95:-6} shadow-camera-far={land?255:30}/>
    <directionalLight position={[6,4,6]} intensity={land?.32:1.25} color="#d9e5f2"/>
    {land?<MountainScene track={track} gray={gray} physics={false}/>:<>
      <mesh rotation={[-Math.PI/2,0,0]} receiveShadow><planeGeometry args={[180,180]}/><meshStandardMaterial color="#a3afa6" roughness={.88}/></mesh>
      <group position={[0,asset==='fe'?.10:asset==='ae86'?0:.117,0]}>
        {asset==='fe'?<FERaceModel/>:asset==='rally'?<RallyHatch rally/>:<ImportedAE86 wing={wing}/>}
      </group>
      <ContactShadows key={asset==='ae86'?asset+wing:asset} position={[0,.005,0]} scale={9} far={3.3} opacity={.53} blur={2.3} resolution={512} frames={1}/>
    </>}
    <Camera land={land} view={view} rally={asset==='rally'}/>
  </Canvas>
  <nav aria-label="模型">{[['land','杉岭山路'],['ae86','AE86'],['rally','Rally1'],['fe','FE']].map(([key,title])=><button key={key} aria-pressed={asset===key} onClick={()=>select(key)}>{title}</button>)}<a href={'./?track=fir_pass'+(asset==='rally'?'&car=delta_loose':asset==='ae86'?'&car=ae86&wing='+wing:'')+(gray?'&clay':'')}>进入驾驶 ↗</a></nav>
  {asset==='ae86'&&<div className="wing-choices" role="group" aria-label="尾翼款式">{[['A','低位单翼'],['B','低拱桥翼'],['C','银灰鸥翼'],['D','象牙白后掠翼']].map(([id,label])=><button key={id} aria-pressed={wing===id} onClick={()=>setWing(id)}>{id} · {label}</button>)}</div>}
  <footer>{(land?['路面','发卡弯','路肩细节','全景']:(asset==='rally'?['前侧','后侧','正侧','居中后上方','正后']:['前侧','后侧','正侧','正后'])).map((label,i)=><button key={label} aria-pressed={view===i} onClick={()=>setView(i)}>{label}</button>)}{land&&<button aria-pressed={gray} onClick={()=>setGray(!gray)}>灰模</button>}</footer></main>
}
createRoot(document.getElementById('root')).render(<Review/>)

