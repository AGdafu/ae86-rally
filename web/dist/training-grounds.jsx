import React,{useMemo,useEffect} from 'react'
import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {RigidBody,CuboidCollider} from '@react-three/rapier'

// Each site is one baked scenery mesh. Only its solid volumes participate in physics.
function buildSite(kind){
  const parts=[],solids=[]
  const cube=new T.BoxGeometry(1,1,1).toNonIndexed()
  const sleeve=new T.LatheGeometry([[.30,0],[.49,0],[.54,.06],[.54,.22],[.49,.28],[.30,.28],[.30,0]].map(([r,y])=>new T.Vector2(r,y)),14).toNonIndexed()
  function part(shape,x,y,z,w,h,d,tint,pitch=0){
    const g=shape.clone().scale(w,h,d).rotateX(pitch).translate(x,y,z)
    const c=new T.Color(tint),colors=new Float32Array(g.attributes.position.count*3)
    for(let k=0;k<colors.length;k+=3){colors[k]=c.r;colors[k+1]=c.g;colors[k+2]=c.b}
    g.deleteAttribute('uv');g.setAttribute('color',new T.BufferAttribute(colors,3));parts.push(g)
  }
  function box(x,y,z,w,h,d,tint,solid=false,pitch=0){
    part(cube,x,y,z,w,h,d,tint,pitch)
    if(solid)solids.push({position:[x,y,z],args:[w/2,h/2,d/2],rotation:[pitch,0,0]})
  }
  function tyreWall(x,z,count){
    for(let j=0;j<count;j++)for(let row=0;row<3;row++){
      part(sleeve,x+j*1.03,row*.28,z,1,1,1,(Math.floor(j/3)%2===1&&row>0)?'#c4bbae':'#393c3a')
    }
    solids.push({position:[x+(count-1)*.515,.42,z],args:[count*.515,.42,.52]})
  }
  const sheet='#e3d5a9',iron='#486064',roof='#52736e',orange='#bf694d',glass='#74a0a0'
  const fences=[]
  function fence(x,z,length){
    fences.push({x,z,length})
    box(x,1.84,z,length,.055,.055,iron)
    box(x,.45,z,length,.045,.045,iron)
    const spans=Math.ceil(length/2.6)
    for(let i=0;i<=spans;i++)box(x-length/2+i*length/spans,.96,z,.072,1.92,.072,iron)
    solids.push({position:[x,.94,z],args:[length/2,.94,.04]})
  }
  if(kind==='pitRear'){
    // Track-facing exterior of the existing garage, opposite its working bays.
    box(0,3.48,.036,59.7,6.60,.07,'#d6cfb3')
    box(0,.56,.08,59.7,1.05,.08,'#626d6a')
    box(0,5.83,.08,59.8,.26,.10,orange)
    for(let bay=0;bay<8;bay++){
      const x=-25.90+7.4*bay
      box(x,4.63,.10,5.72,1.08,.12,iron)
      for(const dx of [-1.82,0,1.82])box(x+dx,4.63,.17,1.72,.87,.04,glass)
      if(bay===1||bay===6){
        box(x,1.28,.11,1.35,2.48,.14,'#536667')
        box(x,1.73,.20,.79,.53,.035,glass)
        box(x+.38,1.07,.21,.27,.045,.06,sheet)
      }else{
        box(x,2.18,.12,2.65,1.02,.14,'#768481')
        for(let j=0;j<5;j++)box(x,1.86+j*.16,.22,2.45,.065,.065,'#424f4e')
      }
    }
  }else if(kind==='marshal'){
    // Low concrete plinth, glazed observation room and projecting signal-orange canopy.
    box(0,.10,0,4.4,.20,3.05,'#a39f8e',true)
    box(0,.67,0,3.25,1.12,2.36,'#d2c7af',true)
    box(0,1.62,0,3.10,.80,2.22,glass,true)
    for(const x of [-1.57,0,1.57])for(const z of [-1.15,1.15])box(x,1.63,z,.085,.85,.085,iron)
    for(const y of [1.22,2.04])box(0,y,0,3.37,.09,2.4,iron)
    box(0,2.22,.19,4.16,.26,3.19,orange,true,-.035)
    box(-2.3,1.75,-.65,.075,3.5,.075,iron,true)
    box(-2.05,3.33,-.65,.50,.31,.024,'#e7ba38')
    tyreWall(-2.55,2.35,6)
  }else if(kind==='workshop'){
    // Three roller doors, glazed strips, ribbed fascia and a pitched sheet-metal roof.
    box(0,.035,1.6,27,.07,16,'#858780',true)
    box(0,2.13,-1.6,21,4.26,8.3,sheet,true)
    box(0,4.3,-3.69,22,.18,4.55,roof,false,-.14)
    box(0,4.3,.49,22,.18,4.55,roof,false,.14)
    box(0,4.0,2.62,21.7,.39,.24,orange)
    for(let x=-10.1;x<=10.1;x+=.53)box(x,1.98,-5.77,.045,3.78,.044,'#acae9f')
    for(const x of [-6.95,0,6.95]){
      box(x,1.72,2.58,5.35,3.36,.12,iron)
      box(x,1.63,2.66,4.92,3.10,.075,'#869490')
      for(let y=.38;y<3.0;y+=.38)box(x,y,2.709,4.88,.042,.018,'#657472')
      for(const dx of [-1.52,-.50,.50,1.52])box(x+dx,2.45,2.72,.82,.31,.025,'#42585e')
      box(x+.02,3.57,2.72,1.46,.14,.15,'#e2d3ae')
      for(const dx of [-2.80,2.80])box(x+dx,.46,3.15,.15,.92,.15,'#d1a147',true)
    }
    fence(-6.1,8.9,12.2);fence(9.1,8.9,6.1)
    tyreWall(-11.2,4.6,4)
  }else{
    // Painted steel freight containers and a service vehicle parked on the paved apron.
    box(0,.035,0,23,.07,13,'#807f75',true)
    for(const [x,z,color] of [[-4.6,-2.8,'#98513c'],[4.3,-2.8,'#54716b'],[-4.6,.35,'#566778']]){
      box(x,1.43,z,8.1,2.8,2.65,color,true)
      for(let i=-3.7;i<=3.7;i+=.39)box(x+i,1.43,z+1.34,.075,2.56,.07,color)
      for(const side of [-1,1])box(x+side*3.96,1.43,z+1.34,.12,2.78,.10,iron)
    }
    box(4.7,1.35,3,4.2,1.76,2.14,'#d4cfbc',true)
    box(7.55,1.05,3,1.57,1.39,2.04,orange,true)
    box(7.70,1.54,3,1.36,.58,2.08,glass)
    for(const x of [3.2,7.4])for(const z of [2.0,4.0])part(sleeve,x,.50,z,.89,.83,.89,'#343a38',Math.PI/2)
    fence(0,-5.8,22)
  }
  const geometry=mergeGeometries(parts)
  parts.forEach(p=>p.dispose());cube.dispose();sleeve.dispose()
  return {geometry,solids,fences}
}

export function TrainingGrounds({stage,physics,gray}){
  const sites=useMemo(()=>Object.fromEntries(['workshop','marshal','depot','pitRear'].map(k=>[k,buildSite(k)])),[])
  const meshMap=useMemo(()=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64
    const c=canvas.getContext('2d');c.strokeStyle='#62706e';c.lineWidth=2.4
    c.beginPath();c.moveTo(0,0);c.lineTo(64,64);c.moveTo(64,0);c.lineTo(0,64);c.stroke()
    const t=new T.CanvasTexture(canvas);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace
    t.repeat.set(32,4);return t
  },[])
  useEffect(()=>()=>{meshMap.dispose();Object.values(sites).forEach(s=>s.geometry.dispose())},[sites,meshMap])
  return [...stage.facilities,{kind:'pitRear',x:33.03,z:-5,yaw:Math.PI/2}].map(({kind,x,z,yaw},i)=>{
    const site=sites[kind],y=stage.groundAt(x,z)
    return <group key={i} position={[x,y,z]} rotation={[0,yaw,0]}>
      <mesh geometry={site.geometry} castShadow receiveShadow><meshLambertMaterial vertexColors={!gray} color={gray?'#aaa9a3':'white'}/></mesh>
      {site.fences.map((f,j)=><mesh key={j} position={[f.x,.95,f.z]}><planeGeometry args={[f.length,1.76]}/><meshBasicMaterial map={meshMap} alphaTest={.18} side={T.DoubleSide}/></mesh>)}
      {physics&&site.solids.length>0&&<RigidBody type="fixed" colliders={false}>{site.solids.map((s,j)=><CuboidCollider key={j} {...s}/>)}</RigidBody>}
    </group>
  })
}
