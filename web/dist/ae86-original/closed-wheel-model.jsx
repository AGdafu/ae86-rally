import React, { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { createCabinGeometry } from './vehicle-cabin.js'
import { vehicleFinishes } from './vehicle-finishes.js'

const finishes = {
  ...vehicleFinishes,
  blue: ['#78cce7', .15, .43], navy: ['#4d7598', .16, .42],
  amber: ['#db912f', .16, .36], lamp: ['#b9cbd0', .24, .24], tail: ['#8e1924', .10, .23], reverse: ['#d9d8cd', .13, .26],
}
const axle = 1.28

const hatchRise = .186
const hatchEnd = 1.810
// The rally model measures 2.4336 m across its mirrors. Keep the axle positions on the driving rig.
const streetWidthScale = 2.4336 / 1.997

function buildBody(rally) {
  const batches = new Map()
  function add(finish, geometry, position = [0,0,0], rotation = [0,0,0]) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    g.deleteAttribute('uv')
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
    g.translate(...position)
    if (!batches.has(finish)) batches.set(finish, [])
    batches.get(finish).push(g)
  }
  function face(finish, corners) {
    const positions = []
    for (let i = 2; i < corners.length; i++) positions.push(...corners[0], ...corners[i-1], ...corners[i])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.computeVertexNormals()
    add(finish, g)
  }
  function box(finish, x,y,z, w,h,l, tilt = 0) {
    add(finish, new THREE.BoxGeometry(w,h,l), [x,y,z], [tilt,0,0])
  }
  // A single sequence of sections defines both the fender cut-outs and the deck above them.
  const front = rally ? -2.05 : -2.035
  const rear = rally ? 1.98 : hatchEnd
  const paint = rally ? 'blue' : 'white'
  const shoulder = rally ? 1.055 : .922
  const rearQuarterWidth = .770
  // The hatch narrows behind the rear axle. Its bumper and lamp panel follow the last section.
  const doorWidth = rally ? 1.03 : .838
  // Roll the tail corners forward and tuck the number plate into the hatch skin.
  const smooth=THREE.MathUtils.smoothstep
  function tailZ(x,y){
    const recess=(1-smooth(Math.abs(x),.250,.315))*smooth(y,.487,.513)*(1-smooth(y,.634,.690))
    const upperReturn=.036*THREE.MathUtils.clamp((y-1.049)/.059,0,1)
    const lowerReturn=.034*(1-smooth(y,.40,.53))
    return rear-.097*THREE.MathUtils.clamp((Math.abs(x)-.648)/.122,0,1)-upperReturn-lowerReturn-.046*recess
  }
  const stations = [front, -.82, .555, .566, ...(rally?[]:[-1.80,-1.55,-1.00,-.73,.59,.97,1.40,1.725,1.765]), rear]
  for (const center of [-axle, axle]) {
    const radius = rally ? .475 : .353
    for(let i=0;i<=16;i++) stations.push(center+radius*Math.cos(i*Math.PI/16))
    stations.push(center-radius-.065,center+radius+.065)
  }
  const sections = stations.sort((a,b)=>a-b).map(z=>{
    const distance = Math.abs(Math.abs(z)-axle)
    const radius=rally?.475:.353, hubY=rally?.365:.223
    const cut=distance<=radius ? hubY+Math.sqrt(Math.max(0,radius*radius-distance*distance))
      : THREE.MathUtils.lerp(hubY,.19,THREE.MathUtils.smoothstep(distance,radius,radius+.065))
    const flare = THREE.MathUtils.clamp((.57-distance)/.09,0,1)
    const hood = Math.max(0,(-.82-z)/(-.82-front))
    const ramp=(start,end)=>THREE.MathUtils.clamp((z-start)/(end-start),0,1)
    const width = rally ? doorWidth + .135*flare
      : doorWidth+.030*(ramp(-1.80,-1.55)-ramp(-1.00,-.73))+.051*(ramp(.59,.97)-ramp(1.40,rear))+(rearQuarterWidth-doorWidth)*ramp(1.40,rear)
    const rearRise = rally ? 0 : hatchRise * THREE.MathUtils.clamp((z+.82)/(1.67+.82),0,1)
    return {z,cut,width,height:shoulder-(rally?.115:.190)*hood+rearRise,rearRise}
  })
  for (const side of [-1,1]) {
    const profiles = sections.map(({z,cut,width,height,rearRise})=>{
      const tuck=rally?0:smooth(z,1.52,rear)
      const point=(x,y)=>{
        const px=x-tuck*.060*(1-smooth(y,.19,.47))*smooth(x,.45,.70)
        return [side*px,y+tuck*.052*(1-smooth(y,.19,.42)),z+tuck*(tailZ(px,y+tuck*.052*(1-smooth(y,.19,.42)))-rear)]
      }
      const belt=Math.max(cut+.018,rally?.54:.431+rearRise*.45)
      // Ease the wider steel shoulders down to the original glass sill.
      const cabinShoulder=smooth(z,-1.26,-.84)*(1-smooth(z,1.29,1.75))
      const deckWidth = rally ? .965 : width-.030-.041*cabinShoulder
      return [
        point(.64,.19),point(.64,cut),point(width-.012,cut),point(width,belt),
        point(width-.005,rally?height-.105:height-.083-.025*cabinShoulder),point(deckWidth,height),
        point(.48,height),point(.44,height),point(0,height),
      ]
    })
    for(let i=1;i<profiles.length;i++){
      const a=profiles[i-1], b=profiles[i]
      const colors=['vent','vent',rally?'navy':'carbon',paint,paint,paint,paint,paint]
      if(rally && sections[i].z<=-.82) { colors[6]='white'; colors[7]='navy' }
      if(sections[i].z===.566) { colors[2]='satin'; colors[3]='satin' }
      for(let j=0;j<colors.length;j++){
        const patch=[a[j],a[j+1],b[j+1],b[j]]
        face(colors[j],side>0?patch:patch.reverse())
      }
      const floor=[[0,a[0][1],sections[i-1].z],a[0],b[0],[0,b[0][1],sections[i].z]]
      face('carbon',side>0?floor:floor.reverse())
    }
    for(const i of [0,sections.length-1]){
      const ring=profiles[i], z=sections[i].z
      if(!rally && i===sections.length-1){
        // Each row joins the matching body edge. Extra vertices define the plate recess.
        const levels=[ring[2],ring[3]]
        for(const y of [.487,.513,.634,.690,.819,.967,1.049]){
          const t=(y-ring[3][1])/(ring[4][1]-ring[3][1])
          if(t>0 && t<1)levels.push([THREE.MathUtils.lerp(ring[3][0],ring[4][0],t),y,THREE.MathUtils.lerp(ring[3][2],ring[4][2],t)])
        }
        levels.push(ring[4],ring[5])
        const rows=levels.map(([edge,y,edgeZ],row)=>{
          const w=Math.abs(edge)
          return [0,.250,.315,.48,.64,.648,Math.min(.71,w-.001),w].map(x=>{
            let z=THREE.MathUtils.lerp(tailZ(x,y),edgeZ,smooth(x,.65,w))
            // Match the straight deck and underbody edges at their shared vertices.
            if(row===levels.length-1)z=THREE.MathUtils.lerp(ring[6][2],edgeZ,THREE.MathUtils.clamp((x-.48)/(w-.48),0,1))
            if(row===0)z=x<.64?THREE.MathUtils.lerp(rear,ring[0][2],x/.64):THREE.MathUtils.lerp(ring[0][2],edgeZ,(x-.64)/(w-.64))
            return [side*x,y,z]
          })
        })
        for(let row=1;row<rows.length;row++)for(let col=1;col<rows[row].length;col++){
          const a=rows[row-1],b=rows[row]
          const patch=[a[col-1],a[col],b[col],b[col-1]]
          face(row===1?'carbon':paint,side>0?patch:patch.reverse())
        }
        continue
      }
      for(let j=2;j<5;j++){
        const strip=[[0,ring[j][1],z],ring[j],ring[j+1],[0,ring[j+1][1],z]]
        face(j===2?'carbon':paint,(side>0)===(i===0)?strip.reverse():strip)
      }
    }
    // Wheels are set into open arches, with a rounded sidewall and a recessed alloy dish.
    for (const z of [-axle,axle]) {
      const radius = rally ? .445 : .306, y = rally ? .365 : .223
      const x = side*(rally ? .995 : z>0 ? .740 : .735), width = rally ? .32 : .194
      const segments = rally ? 12 : 32
      const profile = [[.46,-.50],[.84,-.50],[1,-.32],[1,.32],[.84,.50],[.46,.50]]
      add('rubber', new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r*radius,h*width)),segments), [x,y,z],[0,0,-side*Math.PI/2])
      const outer = x + side*width*.49
      add('vent',new THREE.CylinderGeometry(radius*.70,radius*.70,.08,segments),[outer-side*.033,y,z],[0,0,Math.PI/2])
      add('metal',new THREE.TorusGeometry(radius*.625,.015,3,segments),[outer+side*.009,y,z],[0,Math.PI/2,0])
      const spokes = rally ? 5 : 6
      for(let j=0;j<spokes;j++) {
        const angle = j*2*Math.PI/spokes
        const spoke = (r,a,depth) => [outer+side*depth,y+r*Math.cos(angle+a),z+r*Math.sin(angle+a)]
        face(rally?'white':'metal',[spoke(.07,-.24,.024),spoke(radius*.61,rally?-.23:-.12,.009),spoke(radius*.61,rally?.17:.11,.009),spoke(.07,.25,.024)])
      }
      const lugs = rally ? 0 : 4
      for(let j=0; j<lugs; j++) {
        const a=(j+.5)*2*Math.PI/lugs
        add('metal',new THREE.CylinderGeometry(.017,.017,.018,6),
          [outer+side*.043,y+.051*Math.sin(a),z+.051*Math.cos(a)],[0,0,Math.PI/2])
      }
      add('satin',new THREE.CylinderGeometry(.079,.079,.035,8),[outer+side*.023,y,z],[0,0,Math.PI/2])
    }

    const xf = side*(rally ? .63 : .570)
    if (rally) {
      // A single flush vent on each side of the flat hood.
      const hoodSlope=.115/(-.82-front)
      box('vent',side*.39,shoulder-.53*hoodSlope+.004,-1.35,.29,.018,.33,-Math.atan(hoodSlope))
      box('vent',side*.60,.797,front+.003,.47,.095,.036)
      box('lamp',side*.60,.801,front-.018,.424,.056,.016)
      box('satin',side*.67,.801,front-.030,.017,.060,.014)
      box('vent',side*.713,.46,front+.004,.18,.16,.036)
      add('lamp',new THREE.CylinderGeometry(.047,.057,.029,8),[side*.713,.46,front-.017],[Math.PI/2,0,0])
      box('carbon',side*.91,.26,1.71,.31,.31,.052)
    } else {
      // The lamp housing rises out of the hood and slopes down flush at the hinge.
      const lip=-1.90, hinge=-1.50, w=.173
      const points=[[-w,.748,lip],[w,.748,lip],[w,.939,lip],[-w,.939,lip],[-w,.814,hinge],[w,.814,hinge]].map(([a,b,c])=>[xf+a,b,c])
      for(const [finish,ids] of [['carbon',[0,1,2,3]],['white',[3,2,5,4]],['satin',[0,3,4]],['satin',[1,5,2]]]) face(finish,ids.map(i=>points[i]))
      box('lamp',xf,.847,lip-.008,.298,.105,.019)
      for(const offset of [-.115,0,.115]) box('metal',xf+offset,.782,lip-.018,.008,.036,.006)
      box('amber',xf,.591,front-.009,.268,.065,.021)
    }
    const doorX = side*(rally?1.03:doorWidth)
    box('vent',doorX,.728,.415,.025,.072,.201)
    box('satin',doorX+side*.013,.742,.415,.027,.043,.161)
    if(rally){
      box('satin',side*.925,1.052,-.54,.39,.054,.058)
      box(paint,side*1.075,1.098,-.54,.145,.093,.153)
      box('vent',side*1.075,1.098,-.46,.125,.061,.012)
    }else{
      // The inboard face of the mirror is bedded directly into the steel door shoulder.
      const sections=[[.704,.910,.982,-.650,-.494],[.753,.927,1.028,-.676,-.483],[.847,.943,1.017,-.653,-.496]]
      const rings=sections.map(([x,lo,hi,nose,back])=>[[side*x,lo,nose],[side*x,hi,nose+.026],[side*x,hi,back],[side*x,lo,back]])
      for(let i=1;i<rings.length;i++)for(let j=0;j<4;j++){
        const k=(j+1)%4
        face(j===2?'satin':paint,[rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j]])
      }
      face(paint,rings.at(-1))
      face('metal',[[side*.759,.942,-.481],[side*.759,1.012,-.481],[side*.837,1.003,-.492],[side*.837,.952,-.492]])
    }
    if(rally) box('carbon',side*.79,1.255,1.59,.065,.43,.105,.17)
    if (rally) {
      // Both lens segments are mirrored from one housing center and one baseline.
      const center = .70, height = .835, lensZ = rear+.037
      box('satin',side*center,height,rear+.011,.59,.178,.038)
      box('tail',side*(center+.08),height,lensZ,.38,.128,.024)
      box('tail',side*(center-.196),height,lensZ,.132,.128,.024)
    } else {
      // One curved housing. The three lens colours meet edge-to-edge on the same crown.
      const lensPoint=(x,y,depth)=>[side*x,y,tailZ(x,y)+depth]
      const stations=[.310,.322,.367,.48,.64,.648,.684,.720,.743,.754]
      const profile=(x)=>{
        const inset=.014*(1-smooth(x,.310,.322)+smooth(x,.743,.754))
        const bottom=.844+inset, top=.946-inset
        return [[bottom-.007,-.003],[bottom-.007,.009],[bottom,.013],[bottom+.009,.022],
          [top-.010,.024],[top,.013],[top+.007,.009],[top+.007,-.003]].map(([y,d])=>lensPoint(x,y,d))
      }
      const rings=stations.map(profile)
      for(let i=1;i<rings.length;i++){
        const a=rings[i-1],b=rings[i]
        const lens=stations[i]<=.367?'reverse':stations[i]<=.684?'tail':'amber'
        for(let j=0;j<a.length-1;j++){
          const finish=j>=2&&j<=4?lens:'vent'
          const patch=[a[j],b[j],b[j+1],a[j+1]]
          face(finish,side>0?patch:patch.reverse())
        }
      }
      face('vent',rings[0]);face('vent',rings.at(-1))
    }
  }
  if (!rally) {
    // A wraparound bumper with a narrow highlight and a lower edge swept in at the corners.
    const xs=[-.767,-.71,-.64,-.48,0,.48,.64,.71,.767]
    const rings=xs.map(x=>{
      const end=smooth(Math.abs(x),.50,.777), z=tailZ(x,.36)
      return [[x,.473,z-.087],[x,.463,z+.021],[x,.437,z+.048],
        [x*.984,.343+.025*end,z+.037],[x*.966,.311+.035*end,z-.026],[x*.966,.325+.035*end,z-.087]]
    })
    for(let i=1;i<rings.length;i++)for(let j=0;j<6;j++){
      const k=(j+1)%6
      face(j===1?'satin':'carbon',[rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j]])
    }
    face('carbon',rings[0]);face('carbon',rings.at(-1))
    box('satin',0,.573,rear-.041,.483,.123,.014)
    box('vent',0,.720,rear+.003,.175,.023,.022)
  }else box('satin',0,.53,rear+.018,.64,.195,.035)
  box('vent',0,.555,front-.008,rally?1.18:.85,rally?.315:.155,.023)
  for (const y of rally?[.445,.505,.565,.625,.685]:[.52,.58]) box('satin',0,y,front-.024,rally?1.10:.78,.012,.015)
  box('carbon',0,.245,front+.015,rally?1.86:1.60,.085,.18)
  // A short angular exhaust with a recessed, closed interior.
  const rimRadius=rally?.082:.064, exhaustX=rally?-.63:-.56
  const ring=(i,r,z)=>[exhaustX+r*Math.cos(i*Math.PI/4),.267+r*Math.sin(i*Math.PI/4),z]
  for(let i=0;i<8;i++){
    face('satin',[ring(i,rimRadius,rear-.04),ring(i+1,rimRadius,rear-.04),ring(i+1,rimRadius,rear+.12),ring(i,rimRadius,rear+.12)])
    face('metal',[ring(i,rimRadius,rear+.12),ring(i+1,rimRadius,rear+.12),ring(i+1,rimRadius*.73,rear+.12),ring(i,rimRadius*.73,rear+.12)])
    face('vent',[ring(i,rimRadius*.73,rear+.12),ring(i+1,rimRadius*.73,rear+.12),[exhaustX,.267,rear+.064]])
  }
  if(rally) box('carbon',0,1.465,1.68,2.17,.069,.36,.105)
  else {
    const deck=shoulder+hatchRise
    // The pylons stand on the flat part of the deck, forward of the rolled corners.
    for(const side of [-1,1]){
      const foot=side*.510
      const section=x=>[[x,deck-.010,1.631],[x,deck-.010,1.764],
        [x,deck+.149,1.780],[x,deck+.142,1.683]]
      const a=section(foot-.026),b=section(foot+.026)
      face('carbon',a);face('carbon',b)
      for(let i=0;i<4;i++){const j=(i+1)%4;face('carbon',[a[i],a[j],b[j],b[i]])}
    }
    const rings=[-1,-.93,-.67,0,.67,.93,1].map(u=>{
      const tip=Math.abs(u), chord=.209-.058*tip*tip
      const z=1.648+.050*tip*tip, y=deck+.138+.020*tip*tip
      return [[0,.004],[.13,.024],[.68,.039],[1,.055],[.98,.033],[.24,-.002]]
        .map(([t,h])=>[.783*u,y+h,z+t*chord])
    })
    for(let i=1;i<rings.length;i++)for(let j=0;j<6;j++){
      const k=(j+1)%6;face('carbon',[rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j]])
    }
    face('carbon',rings[0]);face('carbon',rings.at(-1))
  }
  if (rally) {
    for (const side of [-1,1]) box('navy',side*1.07,1.455,1.69,.045,.18,.37,.105)
    box('navy',0,1.803,-.12,.48,.105,.51,-.08)
    box('vent',0,1.807,-.376,.38,.052,.022)
  }
  return [...batches].map(([finish,parts]) => [finish,mergeGeometries(parts)])
}

export function ClosedWheelModel({ rally = false, headlightsOn, brakeLightsOn, accent }) {
  const parts = useMemo(()=>buildBody(rally),[rally])
  const cabin = useMemo(()=>rally
    ? createCabinGeometry([.88,.89,1.01,-.89,1.50],[.72,.77,1.741,-.34,1.12])
    : createCabinGeometry([.775,.703,.914,-.899,1.625,hatchRise],[.665,.607,1.441,-.320,.665,.026]),[rally])
  const markings = useMemo(()=>{
    const canvas = document.createElement('canvas')
    canvas.width=768; canvas.height=208
    const ctx=canvas.getContext('2d')
    ctx.textAlign='center'; ctx.textBaseline='middle'
    if(rally) {
      ctx.fillStyle='#f2efe6'; ctx.fillRect(132,12,504,184)
      ctx.fillStyle='#1c2a38'; ctx.fillRect(132,12,504,37)
      ctx.fillStyle='#f2efe6'; ctx.font='bold 26px sans-serif'; ctx.fillText('RALLY   /   SPORT',384,31)
      ctx.fillStyle='#17242b'; ctx.font='italic 900 146px sans-serif'; ctx.fillText('20',384,125)
    } else {
      ctx.fillStyle='#20262b'; ctx.font='bold 66px sans-serif'; ctx.fillText('藤原とうふ店（自家用）',384,108)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace=THREE.SRGBColorSpace
    texture.anisotropy=8
    const plateCanvas=document.createElement('canvas')
    plateCanvas.width=256; plateCanvas.height=80
    const lettering=plateCanvas.getContext('2d')
    lettering.fillStyle='#e4dfcd'; lettering.fillRect(0,0,256,80)
    lettering.fillStyle='#20262b'; lettering.textAlign='center'; lettering.textBaseline='middle'
    lettering.font='bold 62px Arial'; lettering.fillText(rally?'R1 · 20':'AE86',128,43)
    const plate=new THREE.CanvasTexture(plateCanvas)
    plate.colorSpace=THREE.SRGBColorSpace
    plate.anisotropy=8
    return {side:texture,plate}
  },[rally])
  useEffect(()=>()=>{parts.forEach(([,g])=>g.dispose()); cabin.dispose(); markings.side.dispose(); markings.plate.dispose()},[parts,cabin,markings])
  return <group scale={rally?[1.04,1.02,1]:[streetWidthScale,1,.97]}>
    {parts.map(([finish,g])=>{
      const [color,metalness,roughness]=finishes[finish]
      const glow=finish==='tail'?(brakeLightsOn?1.60:.055):finish==='lamp'?(headlightsOn?1.9:.02):0
      return <mesh key={finish} geometry={g} castShadow><meshStandardMaterial color={color} metalness={metalness} roughness={roughness} side={THREE.DoubleSide} flatShading
        emissive={finish==='tail'?'#ff3028':color} emissiveIntensity={glow}/></mesh>
    })}
    <mesh geometry={cabin} scale={rally?1:[1/streetWidthScale,1,1]} castShadow>
      <meshStandardMaterial attach="material-0" color={rally?finishes.blue[0]:finishes.white[0]} metalness={rally?finishes.blue[1]:.20} roughness={rally?finishes.blue[2]:.32}/>
      <meshStandardMaterial attach="material-1" vertexColors color="white" metalness={.24} roughness={.23}/>
      <meshStandardMaterial attach="material-3" color="#465458" roughness={.68}/>
      <meshStandardMaterial attach="material-2" color={finishes.carbon[0]} roughness={.53}/>
    </mesh>
    {[-1,1].map(side=><mesh key={side} position={[side*(rally?1.046:.839),rally?.78:.633,rally?-.14:-.10]} rotation={[0,side*Math.PI/2,0]}>
      <planeGeometry args={[rally?.79:1.18,rally?.34:.26]}/><meshStandardMaterial map={markings.side} transparent alphaTest={.25} roughness={.40}/>
    </mesh>)}
    <mesh position={[0,rally?.53:.573,rally?2.019:hatchEnd-.031]}>
      <planeGeometry args={rally?[.57,.158]:[.463,.111]}/><meshStandardMaterial map={markings.plate} roughness={.58}/>
    </mesh>
    {rally && [-1,1].map(side=><mesh key={side} position={[side*1.036,.45,-.04]}><boxGeometry args={[.031,.028,1.25]}/><meshStandardMaterial color={accent} roughness={.4}/></mesh>)}
    {!rally && [-.57,.57].map(x=><pointLight key={x} position={[x,.847,-2.02]} color="#fff0a6" intensity={headlightsOn?3:0} distance={5.5} decay={2}/>)}
  </group>
}

