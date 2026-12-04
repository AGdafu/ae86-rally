import { VisualWheels } from './visual-wheels.jsx'
import { vehicleFinishes as finishes } from './vehicle-finishes.js'
import React, { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Build the fixed bodywork once per car. Panels with the same finish share a draw call.
function buildFormulaBody() {
  const batches = new Map()
  function part(finish, geometry, position = [0,0,0], rotation = [0,0,0], scale = [1,1,1]) {
    const mesh = geometry.index ? geometry.toNonIndexed() : geometry
    mesh.deleteAttribute('uv')
    mesh.scale(...scale)
    mesh.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
    mesh.translate(...position)
    if (!batches.has(finish)) batches.set(finish, [])
    batches.get(finish).push(mesh)
  }
  function surface(finish, vertices) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices.flat(),3))
    g.computeVertexNormals()
    part(finish,g)
  }
  function quad(finish,a,b,c,d) { surface(finish,[a,b,c,a,c,d]) }
  // Cross sections run from nose to tail. All adjacent panels share their corners.
  function shell(stations, finishes, side = 1, inlet = false) {
    const rings = stations.map(([z,c,w,lo,hi]) => {
      const h = hi-lo
      return [[-1,0],[1,0],[1,.76],[.75,1],[-.75,1],[-1,.76]]
        .map(([x,y]) => [side*(c+x*w),lo+y*h,z])
    })
    function panel(f,a,b,c,d) { if(side>0) quad(f,a,b,c,d); else quad(f,d,c,b,a) }
    for(let n=1;n<rings.length;n++) for(let i=0;i<6;i++) {
      const j=(i+1)%6, a=rings[n-1], b=rings[n]
      panel(finishes[i],a[i],a[j],b[j],b[i])
    }
    for (const [n, direction] of [[0,-1],[rings.length-1,1]]) {
      const ring=rings[n], center=ring.reduce((s,p)=>s.map((v,k)=>v+p[k]/6),[0,0,0])
      const opening = n===0 && inlet
      const cap=opening ? ring.map(p=>[center[0]+(p[0]-center[0])*.82,center[1]+(p[1]-center[1])*.68,p[2]+.07]) : ring
      for(let i=0;i<6;i++) {
        const j=(i+1)%6
        if(opening) panel('red',ring[j],ring[i],cap[i],cap[j])
        const triangle=[cap[i],cap[j],cap[0]]
        if(i!==0 && j!==0) surface(opening?'vent':finishes[3],direction*side>0?triangle:triangle.reverse())
      }
    }
  }
  function rod(finish,a,b,r) {
    const start=new THREE.Vector3(...a), end=new THREE.Vector3(...b), axis=end.clone().sub(start)
    const g=new THREE.CylinderGeometry(r,r,axis.length(),5,1,true)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize()))
    part(finish,g,start.lerp(end,.5).toArray())
  }
  const livery=['carbon','red','white','red','white','red']
  const dark=Array(6).fill('carbon')
  shell([[-1.60,0,.38,.16,.24],[-.65,0,.93,.14,.25],[.94,0,1.01,.14,.27],[1.9,0,.71,.21,.38]],dark)
  shell([[-2.43,0,.13,.27,.35],[-1.39,0,.26,.35,.62],[-.77,0,.39,.31,.75],[-.31,0,.47,.27,.78],[-.14,0,.42,.26,.61]],livery)
  shell([[.50,0,.39,.27,.81],[.77,0,.43,.26,1.04],[1.46,0,.26,.29,.74],[1.91,0,.18,.38,.55]],livery)
  shell([[.52,0,.165,.88,1.16],[.78,0,.20,.90,1.19],[1.23,0,.105,.77,1.03],[1.54,0,.04,.64,.83]],livery,1,true)
  for(const side of [-1,1]) {
    shell([[-.52,.68,.265,.43,.72],[-.26,.69,.32,.29,.79],[.16,.69,.32,.25,.76],[1.22,.47,.17,.25,.41]],livery,side,true)
    for(const z of [-1.38,1.36]) {
      const hub=[side*1.08,z<0?.309:.334,z]
      for(const h of [.27,.48]) for(const dz of [-.30,.30]) {
        const anchor=[side*(z<0?.24:.30),h,z+dz]
        rod('satin',anchor,[hub[0],h-.045,z],.020)
      }
      rod('metal',[side*.30,.60,z+.10],hub,.021)

    }
  }
  // A continuous coaming surrounds the lowered seat and driver.
  const rim = (i,w,l,y) => [w*Math.sin(i), y+.05*Math.cos(i), .13+l*Math.cos(i)]
  for(let k=0;k<12;k++){
    const a=k*Math.PI/6,b=(k+1)*Math.PI/6
    const outer=t=>rim(t,.46,.64,.74), inner=t=>rim(t,.285,.45,.745)
    quad('red',outer(a),outer(b),inner(b),inner(a))
    quad('white',rim(b,.44,.64,.31),rim(b,.46,.64,.74),outer(a),rim(a,.44,.64,.31))
    quad('vent',inner(a),inner(b),rim(b,.25,.38,.48),rim(a,.25,.38,.48))
  }
  part('vent',new THREE.SphereGeometry(1,8,4),[0,.47,.14],[0,0,0],[.27,.12,.41])
  part('white',new THREE.SphereGeometry(.19,10,6),[0,.81,.22])
  part('visor',new THREE.SphereGeometry(.195,8,3,Math.PI*.12,Math.PI*.76,Math.PI*.34,Math.PI*.24),[0,.81,.22],[0,Math.PI,0])
  const halo=new THREE.CatmullRomCurve3([[.34,.78,.49],[.34,.98,.36],[.30,1.03,-.02],[0,1.01,-.32],[-.30,1.03,-.02],[-.34,.98,.36],[-.34,.78,.49]].map(v=>new THREE.Vector3(...v)))
  part('carbon',new THREE.TubeGeometry(halo,12,.035,5,false))
  rod('satin',[0,.75,-.43],[0,1.01,-.32],.032)
  // Airfoil sections sweep rearward at the tips; all blades have a closed trailing edge.
  function blade(finish,z,y,span,chord,sweep,rise) {
    const rings=[-1,-.45,.45,1].map(u=>{
      const end=u*u, c=chord*(1-.20*end), cy=y+rise*end, cz=z+sweep*end
      return [[0,0],[.16,.050],[.62,.065],[1,.095],[1,.075],[.18,.006]].map(([v,h])=>[span*u,cy+h,cz+c*v])
    })
    for(let i=1;i<rings.length;i++)for(let j=0;j<6;j++){
      const k=(j+1)%6
      quad(finish,rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j])
    }
  }
  blade('carbon',-2.54,.19,1.25,.29,.14,.035)
  blade('red',-2.37,.28,1.23,.22,.15,.065)
  blade('white',-2.22,.35,1.16,.17,.16,.105)
  blade('carbon',1.56,1.04,.98,.39,.09,.053)
  blade('red',1.78,1.15,.98,.24,.04,.03)
  for(const side of [-1,1]){
    shell([[-2.42,1.22,.032,.22,.36],[-2.19,1.22,.036,.23,.52],[-1.96,1.22,.031,.24,.50]],Array(6).fill('red'),side)
    rod('satin',[side*.15,.45,1.82],[side*.29,1.09,1.72],.046)
    shell([[1.62,.98,.035,.99,1.10],[1.78,.98,.035,.79,1.22],[2.05,.98,.035,.80,1.28]],Array(6).fill('white'),side)
    rod('carbon',[side*.40,.68,-.32],[side*.62,.83,-.40],.023)
    part('red',new THREE.SphereGeometry(1,8,4),[side*.64,.84,-.40],[0,0,0],[.11,.048,.07])
  }
  for(const side of [-1,1]) {
    shell([[-.58,.72,.24,.24,.28],[-.18,.82,.28,.20,.24],[.71,.76,.20,.20,.24],[1.15,.54,.11,.23,.28]],Array(6).fill('carbon'),side)
    rod('satin',[side*.40,.30,-1.53],[side*.98,.34,-1.36],.018)
  }
  for(const x of [-.48,-.24,0,.24,.48])part('carbon',new THREE.BoxGeometry(.027,.13,.56),[x,.235,1.72],[.12,0,0])
  return [...batches].map(([finish, pieces])=>[finish,mergeGeometries(pieces)])
}
export function FERaceModel({ headlightsOn, brakeLightsOn, motion }) {
  const parts=useMemo(buildFormulaBody,[])
  useEffect(()=>()=>parts.forEach(([,g])=>g.dispose()),[parts])
  return <group scale={[1.02,.98,1.04]}>
    <VisualWheels kind="fe" motion={motion}/>
    {parts.map(([finish,geometry])=>{
      const [color,metalness,roughness]=finishes[finish]
      return <mesh key={finish} geometry={geometry} castShadow>
        <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} side={THREE.DoubleSide} flatShading/>
      </mesh>
    })}
    {[-1,1].map(side=><mesh key={side} position={[side*.15,.385,-2.315]} rotation={[-.22,0,0]}>
      <boxGeometry args={[.08,.042,.033]}/><meshStandardMaterial color="#d4e0e8" emissive="#e0f4ff" emissiveIntensity={headlightsOn?2:.04}/>
    </mesh>)}
    <mesh position={[0,.48,1.925]}><boxGeometry args={[.19,.11,.035]}/>
      <meshStandardMaterial color="#ac1c27" emissive="#ff282e" emissiveIntensity={brakeLightsOn?2.8:.36}/>
    </mesh>
  </group>
}
