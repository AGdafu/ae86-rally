import React,{useEffect,useMemo} from 'react'
import * as T from 'three'
import {VisualWheels} from './visual-wheels.jsx'

const white='#fcfaf5', black='#20272c', cyan='#18d0e3', red='#e93c29', blue='#174795', yellow='#fbd446'
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
const belt=z=>1.05-.135*Math.max(0,(-z-.76)/1.23)
function buildHatch(){
  const verts=[],colors=[],doorVertices=[],doorUV=[]
  function face(color,...points){
    const c=new T.Color(color)
    for(let i=1;i+1<points.length;i++)for(const p of [points[0],points[i],points[i+1]]){
      verts.push(...p);colors.push(c.r,c.g,c.b)
    }
  }
  function panel(corners,u,v){
    return mix(mix(corners[0],corners[1],u),mix(corners[3],corners[2],u),v)
  }
  function patch(color,c,u0,v0,u1,v1){
    face(color,panel(c,u0,v0),panel(c,u1,v0),panel(c,u1,v1),panel(c,u0,v1))
  }
  function windowPanel(c,side=false){
    // Adjacent strips share edges; the glazing and trim never overlap.
    const us=side?[0,.058,.57,.61,.938,1]:[0,.034,.966,1]
    const vs=[0,.045,.76,.942,1]
    for(let i=1;i<us.length;i++)for(let j=1;j<vs.length;j++){
      const pillar=side&&i===3
      const trim=i===1||i===us.length-1||j===1||j===4||pillar
      patch(trim?(j===4?white:black):j===3&&!side?black:side?(i===4?'#128da9':'#20aed1'):cyan,c,us[i-1],vs[j-1],us[i],vs[j])
    }
  }
  // A continuous, flared body with wheel arches centred on the existing axles.
  const stations=[-1.99,-.76,-.72,.72,.73,1.94]
  for(const axle of [-1.28,1.28])for(let i=0;i<=8;i++)stations.push(axle+.492*Math.cos(i*Math.PI/8))
  stations.sort((a,b)=>a-b)
  for(const sign of [-1,1]){
    const edge=z=>{
      const d=Math.abs(Math.abs(z)-1.28),arch=d<=.493
      const bottom=arch?.299+Math.sqrt(Math.max(0,.492**2-d*d)):.205
      const x=1.018+.105*Math.max(0,1-(d/.68)**2)
      return [[sign*x,bottom,z],[sign*x,belt(z)-.082,z],[sign*(x-.075),belt(z),z],[0,belt(z),z]]
    }
    for(let i=1;i<stations.length;i++){
      const a=edge(stations[i-1]),b=edge(stations[i])
      const door=stations[i-1]>=-.72 && stations[i]<=.72
      for(let k=door?1:0;k<3;k++)face(white,a[k],b[k],b[k+1],a[k+1])
      if(door){
        for(const [point,v] of [[a[0],0],[b[0],0],[b[1],1],[a[0],0],[b[1],1],[a[1],1]]){
          doorVertices.push(...point);doorUV.push(.5-sign*point[2]/1.44,v)
        }
      }
      const c=[a[0],b[0],b[1],a[1]]
      const mid=(stations[i-1]+stations[i])/2
      if(Math.abs(mid)>.71){
        // Print the edge stripes directly on the tapered quarters.
        const stripe=c.map(([x,y,z])=>[x+sign*.006,y,z])
        patch(red,stripe,0,.84,1,1);patch(blue,stripe,0,.75,1,.84);patch(yellow,stripe,0,.70,1,.75)
        if(mid>.73){
          patch('#168fbb',stripe,0,.04,1,.69)
          if(mid<1.10)patch(black,stripe,.07,.28,.93,.68)
        }
      }
    }
    const c=[[sign*.958,1.05,-.79],[sign*.958,1.05,1.55],[sign*.707,1.94,1.01],[sign*.707,1.94,-.24]]
    windowPanel(c,true)
    // Rear quarter badge sits on the painted pillar, clear of the rear window.
    const badgeX=sign*.917, badgeY=1.195, badgeZ=1.575
    const fan=(r,lift)=>Array.from({length:9},(_,k)=>{
      const a=Math.PI*k/8
      return [badgeX+sign*lift-.265*sign*r*Math.sin(a),badgeY+r*Math.sin(a),badgeZ+r*Math.cos(a)]
    })
    const base=[badgeX+sign*.004,badgeY-.032,badgeZ]
    const outer=fan(.11,.004),inner=fan(.082,.009)
    for(let j=0;j<8;j++){
      face('#bf4435',base,outer[j],outer[j+1])
      face('#eebc40',[base[0]+sign*.007,base[1],base[2]],inner[j],inner[j+1])
    }
    const glazing=c.map(([x,y,z])=>[x+sign*.006,y,z])
    for(const [u0,v0,u1,v1] of [[.16,.22,.44,.235],[.16,.55,.44,.565],[.16,.23,.169,.55],[.431,.23,.44,.55]])
      patch('#c6e6e8',glazing,u0,v0,u1,v1)
    // Side blades extend the bumper outboard, with a folded return into the valance.
    const blade=[[sign*.67,.29,-2.08],[sign*1.05,.29,-2.08],[sign*1.13,.16,-2.32],[sign*.74,.16,-2.32]]
    face(white,...blade);face('#dbdbd2',blade[2],blade[3],[sign*.74,.12,-2.31],[sign*1.13,.12,-2.31])
    // Hood vents have a dark throat, with the two sloped sides catching the light.
    const x=sign*.61, z=-1.38, lo=belt(z)+.014
    face('#373b3c',[x-.104,lo,z-.16],[x+.104,lo,z-.16],[x+.104,lo+.096,z-.16],[x-.104,lo+.096,z-.16])
    face(white,[x-.104,lo+.096,z-.16],[x+.104,lo+.096,z-.16],[x+.104,lo+.05,z+.15],[x-.104,lo+.05,z+.15])
    for(const dx of [-.104,.104])face('#d3d4d0',[x+dx,lo,z-.16],[x+dx,lo+.096,z-.16],[x+dx,lo+.05,z+.15])
    face(white,[sign*.958,1.05,1.55],[sign*.92,1.05,1.93],[sign*.707,1.94,1.01])
  }
  windowPanel([[-.958,1.05,-.79],[.958,1.05,-.79],[.707,1.94,-.24],[-.707,1.94,-.24]])
  windowPanel([[.958,1.05,1.55],[-.958,1.05,1.55],[-.707,1.94,1.01],[.707,1.94,1.01]])
  face(white,[-.707,1.94,-.24],[.707,1.94,-.24],[.707,1.94,1.01],[-.707,1.94,1.01])
  const outline=[[-1.04,1.08],[-.97,.96],[.97,.96],[1.04,1.08],[1.08,1.79],[.92,1.90],[-.92,1.90],[-1.08,1.79]]
  const wing=outline.map(([x,z])=>[x,2.026+.07*(z-1),z])
  face('#25292b',...wing)
  for(let i=0;i<wing.length;i++){
    const a=wing[i],b=wing[(i+1)%wing.length]
    face('#151a1c',a,b,[b[0],b[1]-.076,b[2]],[a[0],a[1]-.076,a[2]])
  }
  face('#24272a',...wing.map(([x,y,z])=>[x,y-.076,z]).reverse())
  for(const z of [-1.99,1.94])face(white,[-1.015,.23,z],[1.015,.23,z],[1.015,belt(z)-.08,z],[.94,belt(z),z],[-.94,belt(z),z],[-1.015,belt(z)-.08,z])
  // Chevron follows the hood plane around its central point.
  for(const [k,color] of [red,blue,yellow,cyan].entries())for(const sign of [-1,1]){
    const widths=[0,.097,.174,.207,.301],line=(x,t)=>{
      const z=-.99-.33*Math.abs(x)/.79-t
      return [x,belt(z)+.007,z]
    }
    face(color,line(0,widths[k]),line(sign*.79,widths[k]),line(sign*.79,widths[k+1]),line(0,widths[k+1]))
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  const doors=new T.BufferGeometry()
  doors.setAttribute('position',new T.Float32BufferAttribute(doorVertices,3))
  doors.setAttribute('uv',new T.Float32BufferAttribute(doorUV,2));doors.computeVertexNormals()
  return [g,doors]
}

function livery(part){
  const c=document.createElement('canvas');c.width=512;c.height=320
  const ctx=c.getContext('2d')
  ctx.textAlign='center'
  if(part==='door'){
    ctx.fillStyle=white;ctx.fillRect(0,0,512,320)
    ctx.fillStyle='#158fc0';ctx.fillRect(0,257,512,63)
    ctx.fillStyle='#141a20';ctx.font='900 257px Arial Black, Arial';ctx.fillText('5',255,242)
    ctx.font='bold 24px Arial';ctx.fillStyle='#fff';ctx.fillText('ESKU    ·    BLISTERS',256,297)
  }else if(part==='hood'){
    ctx.fillStyle='#14191c';ctx.font='italic 900 164px Arial Black, Arial'
    ctx.fillText('Snell',256,218,504)
  }else{
    const grd=ctx.createLinearGradient(0,0,0,320)
    grd.addColorStop(0,'#d6e0dc');grd.addColorStop(.49,'#e3e8e1');grd.addColorStop(.52,'#99a8ab');grd.addColorStop(1,'#dce0d6')
    ctx.fillStyle=grd;ctx.fillRect(0,0,512,320);ctx.fillStyle='#849496'
    for(let x=8;x<512;x+=14)ctx.fillRect(x,0,2,320)
    ctx.strokeStyle='#373e42';ctx.lineWidth=11;ctx.strokeRect(0,0,512,320)
  }
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex
}
function Block({at,size,color,tilt=0,glow=0}){
  return <mesh position={at} rotation={[tilt,0,0]} castShadow><boxGeometry args={size}/><meshStandardMaterial color={color} roughness={.86} emissive={color} emissiveIntensity={glow}/></mesh>
}
export function RetroRally({motion,headlightsOn,brakeLightsOn}){
  const [body,doors]=useMemo(buildHatch,[]),[graphic,hood,lens]=useMemo(()=>['door','hood','lens'].map(livery),[])
  useEffect(()=>()=>{body.dispose();doors.dispose();graphic.dispose();hood.dispose();lens.dispose()},[body,doors,graphic,hood,lens])
  return <group name="RallyNo5">
    <mesh geometry={body} castShadow><meshStandardMaterial vertexColors side={T.DoubleSide} roughness={.95} flatShading/></mesh>
    <mesh geometry={doors} castShadow><meshStandardMaterial map={graphic} side={T.DoubleSide} roughness={.9}/></mesh>
    <VisualWheels kind="rally" motion={motion}/>
    <Block at={[0,.64,-2]} size={[1.83,.38,.038]} color={black}/>
    <group position={[0,belt(-1.76)+.011,-1.76]} rotation={[0,Math.PI,0]}>
      <mesh rotation={[-Math.PI/2+.109,0,0]}><planeGeometry args={[1.14,.49]}/><meshStandardMaterial map={hood} transparent alphaTest={.45} roughness={.72}/></mesh>
    </group>
    {[.55,.66,.77].map(y=><Block key={y} at={[0,y,-2.024]} size={[1.02,.047,.012]} color={white}/>)}
    <Block at={[0,.66,-2.04]} size={[.10,.32,.027]} color="#202325"/>
    <Block at={[0,.32,-2.015]} size={[2.1,.16,.19]} color={white}/>
    <Block at={[0,.33,1.958]} size={[2.07,.19,.12]} color={white}/>
    <Block at={[0,.7,1.953]} size={[1.88,.24,.05]} color={black}/>
    <Block at={[0,.70,1.989]} size={[.46,.12,.014]} color="#ffcf45"/>
    <Block at={[0,1.972,.16]} size={[.9,.064,.43]} color={black} tilt={-.05}/>
    {[.59,.65,.71,.77].map(y=><Block key={y} at={[0,y,1.982]} size={[1.04,.019,.027]} color="#7e8886"/>)}
    {[-.24,-.08,.08,.24].map(x=><Block key={x} at={[x,1.054,-.86]} size={[.125,.013,.095]} color={black} tilt={-.105}/>)}
    {[-1,1].map(side=><group key={side}>
      <mesh position={[side*.76,.665,-2.044]} rotation={[0,Math.PI,0]}><planeGeometry args={[.43,.30]}/><meshStandardMaterial map={lens} emissive="#e5faf2" emissiveIntensity={headlightsOn?1.4:.025} roughness={.31}/></mesh>
      <Block at={[side*.968,.66,-2.028]} size={[.068,.235,.031]} color="#f6a52d"/>
      <Block at={[side*.78,.71,1.99]} size={[.37,.16,.028]} color="#df443a" glow={brakeLightsOn?1.7:.18}/>
      <Block at={[side*.63,1.84,1.22]} size={[.09,.38,.16]} tilt={.38} color={black}/>
      <Block at={[side*1.036,1.12,-.59]} size={[.215,.142,.20]} color={black}/>
      <Block at={[side*1.023,.91,.46]} size={[.028,.04,.136]} color="#4e5960"/>
      <Block at={[side*.99,.286,1.77]} size={[.25,.39,.055]} color="#bd6435"/>
    </group>)}
  </group>
}
