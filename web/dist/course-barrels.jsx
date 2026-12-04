import React, {useLayoutEffect, useMemo, useRef} from 'react'
import {CylinderCollider, RigidBody} from '@react-three/rapier'
import * as T from 'three'

// Surveyed road shoulders: world x, ground y, world z, and ground gradients in x and z.
const barrelSites={
  countryside:[
    [-59.15124, 7.94412, 42.44611, 0.10929, -0.04647],
    [-107.87626, 6.53999, -37.81590, 0.01401, 0.00068],
    [-105.95247, 6.58804, -43.05277, 0.01323, -0.01370],
    [104.41924, 23.11028, -41.39937, 0.05267, 0.04298],
    [66.02645, 18.16064, 53.15875, 0.07129, -0.07334],
  ],
  alpine_snow:[
    [-60.42087, 9.63920, 84.49969, 0.08698, -0.08406],
    [-88.76049, 29.05668, -97.03355, 0.00742, -0.12816],
    [-61.40998, 39.43980, -170.26005, -0.02794, -0.16278],
    [-54.84141, 39.47862, -171.14584, -0.01133, -0.14660],
    [184.78070, 29.71131, -11.13514, -0.02678, -0.16209],
  ],
  fir_pass:[
    [-52.65893, 1.44484, 26.05304, -0.00702, -0.03580],
    [26.39860, 10.67064, -58.90295, -0.01240, -0.02962],
    [52.22068, 9.79465, -41.06673, -0.01849, -0.02239],
    [47.22045, 9.73153, -35.89904, -0.00977, -0.03077],
    [31.27791, 1.28883, 58.78462, 0.05166, -0.09393],
  ],
  monza_stylized:[
    [10.52000, 0.00000, -25.16470, -0.00000, -0.00000],
    [21.12575, 0.00000, 109.70942, 0.00000, 0.00000],
    [31.84524, 0.00000, 115.87729, 0.00000, 0.00000],
    [135.53535, 3.76697, -149.69198, 0.00000, -0.00884],
    [59.09130, 3.75798, -148.72601, -0.00000, -0.00931],
  ],
}

function barrelGeometry() {
  // Profile from the lower rolled lip to the recessed lid.
  const profile=[[.43,-.03],[.47,.015],[.47,.062],[.45,.075],[.46,.235],
    [.47,.251],[.46,.266],[.46,.467],[.47,.484],[.46,.499],
    [.45,.66],[.47,.677],[.47,.716],[.43,.716],[.423,.699],[0,.699]]
  const sides=32
  const geometry=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y+.03)),sides).toNonIndexed()
  const colors=[]
  const red=new T.Color('#b53028'),white=new T.Color('#ede5d9'),lip=new T.Color('#b8a599'),lid=new T.Color('#c2aa96')
  for(let side=0;side<sides;side++){
    for(let row=0;row<profile.length-1;row++){
      const band=row<5?0:row<8?1:2
      const paint=(Math.floor(side/4)+band)%2===0?red:white
      const color=row>=13?lid:(row<2||row>=11?lip:paint)
      for(let v=0;v<6;v++)colors.push(color.r,color.g,color.b)
    }
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return geometry
}

export function CourseBarrels({track}) {
  const mesh=useRef()
  const geometry=useMemo(barrelGeometry,[])
  const poses=useMemo(()=>barrelSites[track.id].map(([x,y,z,gx,gz],i)=>{
    const up=new T.Vector3(0,1,0)
    const normal=new T.Vector3(-gx,1,-gz).normalize()
    const rotation=new T.Quaternion().setFromUnitVectors(up,normal)
    rotation.multiply(new T.Quaternion().setFromAxisAngle(up,i*1.72))
    const base=new T.Vector3(x,y-.014,z)
    const matrix=new T.Matrix4().compose(base,rotation,new T.Vector3(1,1,1))
    const center=base.clone().addScaledVector(normal,.373)
    return {matrix,center:center.toArray(),rotation:new T.Euler().setFromQuaternion(rotation)}
  }),[track.id])
  useLayoutEffect(()=>{
    poses.forEach(({matrix},i)=>mesh.current.setMatrixAt(i,matrix))
    mesh.current.instanceMatrix.needsUpdate=true
    mesh.current.computeBoundingSphere()
  },[poses])
  return <>
    <instancedMesh ref={mesh} name="CourseBarrels" args={[geometry,undefined,poses.length]} receiveShadow>
      <meshStandardMaterial vertexColors roughness={.82}/>
    </instancedMesh>
    <RigidBody type="fixed" colliders={false}>
      {poses.map(({center,rotation},i)=><CylinderCollider key={i} position={center} rotation={rotation} args={[.373,.47]}/>)}
    </RigidBody>
  </>
}
