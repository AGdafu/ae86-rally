import React,{useEffect,useMemo} from 'react'
import {RoofAntenna} from './roof-antenna.jsx'
import * as T from 'three'
import {useLoader} from '@react-three/fiber'
import rearInkUrl from './assets/rally-rear-ink.png?url'
import {VisualWheels} from './visual-wheels.jsx'
import {createCabinGeometry} from './vehicle-cabin.js'
import {rallyPaint,rallyHatchPaint} from './rally-five-paint.js'

class WorkerInkLoader extends T.ImageBitmapLoader {
  load(url,onLoad,onProgress,onError){
    this.setOptions({imageOrientation:'flipY',premultiplyAlpha:'none'})
    return super.load(url,image=>{
      const texture=new T.Texture(image)
      texture.needsUpdate=true
      onLoad(texture)
    },onProgress,onError)
  }
}
const InkLoader=typeof document==='undefined' ? WorkerInkLoader : T.TextureLoader

const axleFront=-1.17, axleRear=1.16
const bodyWidth=1.07, bodyLength=1.135
export const rallyWheelLayout={
  frontWheelX:.779*bodyWidth+.010,rearWheelX:.950*bodyWidth,
  frontZ:axleFront*bodyLength,rearZ:axleRear*bodyLength,
}
const radius=.451, hubY=radius-.115
const archHeight=.500, archLength=archHeight/bodyLength
const sill=.205, belt=.855, rearTrim=.030
const rearPanelDrop=.030
const hatchTopTrim=.030+rearPanelDrop
const roofDrop=(1.638-1.043)*(1-.95*.90*.95*1.05)
const wingLift=(1.455-1.034)*(1.05*.95*.95-1)-.085
const rearSlope=.19
// The lamp face ends at the second crease. Beyond it the quarter turns
// forward, leaving bodywork over the tyre on the outside of each lamp.
const hatchCreases=[.36,.742]
const hatchDepth=(x,y)=>1.665-rearSlope*(y-.60)
  -(.18-.17*(.92-y))*Math.max(0,Math.abs(x)-hatchCreases[0])
  -(.74-.30*(.92-y))*Math.max(0,Math.abs(x)-hatchCreases[1])
  -.38*Math.max(0,.444-y)*Math.max(0,Math.abs(x)-hatchCreases[0])
// A stamped plate pocket has a flat seat and sloping returns to the lamp corners.
const pocketRows=[[.408,0],[.474,-.052],[.630,-.052],[.659,0]]
function platePocket(x,y){
  for(let i=1;i<pocketRows.length;i++){
    const [lo,a]=pocketRows[i-1],[hi,b]=pocketRows[i]
    if(y>=lo&&y<=hi){
      const depth=T.MathUtils.lerp(a,b,(y-lo)/(hi-lo))
      return depth*(1-T.MathUtils.clamp((Math.abs(x)-.272)/(.595-.272),0,1))
    }
  }
  return 0
}
// Stations specify the sill and the ends of two straight creases. A negative
// longitudinal offset at the shoulder makes the crease lean towards the nose.
const stations=[
  // Sill, shoulder and deck stations, followed by optional shoulder height.
  [-1.82,.832,-1.83,.851,-1.80,.800,.906],
  [-1.51,.898,-1.70,.900,-1.62,.833,.966,.805],
  [-.81,.919,-1.02,.923,-.98,.866,1.040,.824],
  [-.61,.924,-.82,.931,-.76,.873,1.052,.818],
  [.32,.935,.22,.957,.24,.850,1.040,.874],
  [.79,.941,.70,.977,.70,.826,1.033,.908],
  [1.24,.946,1.14,.985,1.12,.810,1.001,.911],
  [1.43,.943,1.33,.975,1.30,.795,.970,.884],
  [1.53,.910,1.426,.933,1.405,.788,.944,.852],
  [hatchDepth(.797,sill),.797,hatchDepth(.884,belt-rearPanelDrop),.884,hatchDepth(.765,.983-hatchTopTrim),.765,.983-hatchTopTrim,belt-rearPanelDrop]
]
const V=(x,y,z)=>new T.Vector3(x,y,z)
const finishes={
  ivory:'#f8f5e9',paint:'#ffffff',graphite:'#242c31',rubber:'#101a20',grille:'#8d9ba1',
  lens:'#d4e1dc',flute:'#aab9b9',amber:'#da851e',tail:'#aa1826',reverse:'#ccd6cc',mirrorGlass:'#b3d4de',
  plate:'#f6f1e4',hatch:'#f8f5e9',hatchBevel:'#c7c6ba',wing:'#4d5559',wingTop:'#5e6a72',wingLip:'#a1aab0',wingShade:'#222c33',shoulder:'#dfdbce',cage:'#a6afb0',cabinFloor:'#343c3f',seat:'#242b30'
}

function buildHatch(){
  const hatchColumns=[0,.272,hatchCreases[0],.595,hatchCreases[1]]
  const batches=new Map()
  function polygon(material,vertices,uvs=null){
    if(!batches.has(material))batches.set(material,{positions:[],uv:[]})
    const batch=batches.get(material)
    for(let n=1;n+1<vertices.length;n++)for(const i of [0,n,n+1]){
      batch.positions.push(...vertices[i].toArray())
      if(uvs)batch.uv.push(...uvs[i])
    }
  }
  function block(material,x,y,z,w,h,l){
    const ring=depth=>[V(x-w/2,y-h/2,depth),V(x+w/2,y-h/2,depth),V(x+w/2,y+h/2,depth),V(x-w/2,y+h/2,depth)]
    solid(material,ring(z-l/2),ring(z+l/2))
  }
  function solid(material,a,b){
    polygon(material,[...a].reverse());polygon(material,b)
    for(let i=0;i<a.length;i++){const j=(i+1)%a.length;polygon(material,[a[i],a[j],b[j],b[i]])}
  }
  function sidePaint(side,vertices){
    polygon('paint',vertices,vertices.map(p=>{
      const along=T.MathUtils.clamp((p.z+1.95)/3.79,0,1)
      return [.004+.49*(side>0?1-along:along),.02+.96*T.MathUtils.clamp((p.y-.19)/.93,0,1)]
    }))
  }
  // Cut each tyre aperture out of the existing planar skin. No radial wheel
  // geometry is used to generate the fender itself.
  const apertures=[axleFront,axleRear].map(z=>Array.from({length:24},(_,i)=>{
    const a=i*Math.PI/12
    return V(0,hubY+archHeight*Math.sin(a),z+archLength*Math.cos(a))
  }))
  function openArch(vertices,side){
    let patches=[vertices]
    for(const rim of apertures){
      if(vertices.every(p=>p.z<rim[12].z)||vertices.every(p=>p.z>rim[0].z))continue
      const outside=[]
      for(let inside of patches){
        for(let k=0;k<rim.length && inside.length>=3;k++){
          const a=rim[k],b=rim[(k+1)%rim.length]
          const distance=p=>(b.z-a.z)*(p.y-a.y)-(b.y-a.y)*(p.z-a.z)
          const next=[],off=[]
          for(let n=0;n<inside.length;n++){
            const p=inside[n],q=inside[(n+1)%inside.length],u=distance(p),v=distance(q)
            if(u>=0)next.push(p);else off.push(p)
            if((u>=0)!==(v>=0)){
              const cut=p.clone().lerp(q,u/(u-v));next.push(cut);off.push(cut)
            }
          }
          if(off.length>=3)outside.push(off)
          inside=next
        }
      }
      patches=outside
    }
    for(const patch of patches)sidePaint(side,patch)
  }
  const endDepth=(x,w,z,centre)=>z+(centre-z)*(1-T.MathUtils.clamp((Math.abs(x)-.48)/(w-.48),0,1))
  for(const side of [-1,1]){
    const profiles=stations.map(([z,w,bz,bw,dz,dw,h,shoulderY=belt],i)=>{
      const shoulder=V(side*bw,shoulderY,bz)
      const low=V(side*w,sill,z).lerp(shoulder,rearTrim*T.MathUtils.smoothstep(z,1.23,1.53)/(shoulderY-sill))
      if(i===stations.length-1)low.z=hatchDepth(low.x,low.y)
      return [low,shoulder,V(side*dw,h,dz)]
    })
    // Form the side recess in the painted skin, fading both ends into the rocker and arch.
    const flanks=profiles.map(([low,high])=>{
      const depth=.049*T.MathUtils.smoothstep(low.z,-.60,.32)*(1-T.MathUtils.smoothstep(low.z,.28,1.24))
      return [[0,0],[.17,0],[.27,depth],[.55,depth*.76],[.72,0],[1,0]].map(([t,inset])=>{
        const point=low.clone().lerp(high,t)
        point.x-=side*inset
        return point
      })
    })
    // A shallow bevel throws a continuous highlight from the rear lamp over the
    // arch and into the door. The return at the hatch uses the same cross-section.
    const ridges=profiles.map(([,shoulder,deck],i)=>{
      const edge=shoulder.clone().lerp(deck,.31)
      if(i>0&&i<profiles.length-1)edge.x+=side*.014*T.MathUtils.smoothstep(shoulder.z,-.65,.90)
      if(i===profiles.length-1)edge.z=hatchDepth(edge.x,edge.y)
      return edge
    })
    for(let i=1;i<profiles.length;i++){
      const a=profiles[i-1],b=profiles[i]
      const left=flanks[i-1],right=flanks[i]
      for(let j=1;j<left.length;j++){
        openArch([left[j-1],left[j],right[j]],side)
        openArch([left[j-1],right[j],right[j-1]],side)
      }
      sidePaint(side,[a[1],ridges[i-1],ridges[i],b[1]])
      polygon('shoulder',[ridges[i-1],a[2],b[2],ridges[i]])
      const top=(p,n,x)=>{
        const front=n===0,tail=n===stations.length-1
        return V(side*x,p.y,tail?hatchDepth(x,p.y):front?endDepth(x,Math.abs(p.x),p.z,-1.94):p.z)
      }
      const inCabin=i>=4&&i<=8
      const cuts=i===profiles.length-1?[...hatchColumns,null]:inCabin?[0,.48,.736,null]:[0,.48,null]
      for(let j=1;j<cuts.length;j++){
        const lo=cuts[j-1],hi=cuts[j]
        const panel=[top(a[2],i-1,lo),top(a[2],i-1,hi??Math.abs(a[2].x)),top(b[2],i,hi??Math.abs(b[2].x)),top(b[2],i,lo)]
        if(i<=3)polygon('paint',panel,panel.map(p=>[.506+.486*(1.12-p.x)/2.24,.025+.95*T.MathUtils.clamp((p.z+1.94)/1.18,0,1)]))
        else polygon(inCabin&&hi!==null?'cabinFloor':'ivory',panel)
      }
    }
    for(const front of [true,false]){
      const [low,mid,high]=front?profiles[0]:profiles.at(-1)
      // Bottom return, bumper edge, lamp line and deck each have a distinct plane.
      const rowSpecs=front?[[0,-1.907],[.32,-1.958],[1,-1.969],[2,-1.94]]:[[0],[.215],[.24],...pocketRows.map(([y])=>[(y+rearPanelDrop-sill)/(belt-sill)]),[.92],[1],[1.31],[1.72],[2]]
      const rows=rowSpecs.map(([t,centre])=>{
        const edge=t===2?high:t===1.72?ridges.at(-1).clone().lerp(high,.69):t===1.31?ridges.at(-1):low.clone().lerp(mid,t)
        // Crop the lower body, keeping the lamp, belt and deck heights fixed.
        if(!front&&t>0&&t<1){
          const height=sill+(belt-sill)*t+(t<=.24?rearTrim:0)-rearPanelDrop
          edge.copy(low).lerp(mid,(height-low.y)/(mid.y-low.y))
        }
        const w=Math.abs(edge.x)
        if(front)return [0,.48,w].map(x=>V(side*x,edge.y,endDepth(x,w,edge.z,centre)))
        return [...hatchColumns,w].map(x=>{
          const across=1-T.MathUtils.smoothstep(x,.36,w)
          // The upper ledge catches light above a recessed face, tapering into the quarter.
          const inset=(t===.215?.012:t===1.72?.028:t===1.31?.016:0)*across
          return V(side*x,edge.y,hatchDepth(x,edge.y)+platePocket(x,edge.y)-inset)
        })
      })
      if(!front){
        const back=rows[0]
        for(let j=1;j<back.length;j++){
          const inner=p=>V(p.x*.92,sill-.023,1.228)
          polygon('rubber',[back[j-1],back[j],inner(back[j]),inner(back[j-1])])
        }
      }
      for(let i=1;i<rows.length;i++)for(let j=1;j<rows[i].length;j++){
        const panel=[rows[i-1][j-1],rows[i-1][j],rows[i][j],rows[i][j-1]]
        const painted=!front&&i>=3
        const mat=front?'ivory':i===1?'graphite':i===2?'wing':j===rows[i].length-1?'hatchBevel':'hatch'
        polygon(mat,panel,painted?panel.map(p=>[(p.x+.90)/1.80,(p.y+rearPanelDrop-.20)/.80]):null)
      }

    }

    // Closed wheel wells sit behind the body openings and meet the undertray.
    for(const z of [axleFront,axleRear]){
      const inner=z===axleFront?.56:.705,outer=z===axleFront?.904:.880
      const back=V(side*inner,hubY,z)
      for(let j=0;j<12;j++){
        const edge=(n,x)=>{
          const angle=n*Math.PI/12,depth=z+archLength*Math.cos(angle)
          const inset=z===axleRear?.108*T.MathUtils.smoothstep(depth,1.38,1.60):0
          return V(side*(x-inset),hubY+archHeight*Math.sin(angle),depth)
        }
        polygon('rubber',[back,edge(j,inner),edge(j+1,inner)])
        polygon('rubber',[edge(j,inner),edge(j,outer),edge(j+1,outer),edge(j+1,inner)])
      }
    }
    // Sloped rectangular headlamp cassettes mounted into the corner facet.
    const lamp=(x,y,d)=>V(side*x*.91,y,-1.970+.19*(x-.48)-d)
    const frontLens=(mat,x0,x1,y0,y1,depth)=>polygon(mat,[lamp(x0,y0,depth),lamp(x1,y0,depth),lamp(x1,y1,depth),lamp(x0,y1,depth)])
    frontLens('graphite',.445,.933,.514,.891,.010)
    frontLens('lens',.458,.850,.529,.874,.017)
    frontLens('amber',.858,.920,.529,.874,.017)
    for(let i=1;i<=7;i++)frontLens('flute',.461+i*.047,.468+i*.047,.531,.871,.019)
    frontLens('flute',.46,.848,.674,.685,.020)

    // All lens segments follow the rear pocket, including the return into the side.
    const taillamp=(x,y,d)=>{
      const insetX=x-.110
      const height=y-rearPanelDrop
      return V(side*insetX,height,hatchDepth(insetX,height)+d)
    }
    const rearLens=(mat,x0,x1,y0,y1,d)=>{
      const ring=(depth,inset)=>[[x0+inset,y0+inset],[x1-inset,y0+inset],[x1-inset,y1-inset],[x0+inset,y1-inset]].map(([x,y])=>taillamp(x,y,depth))
      solid(mat,ring(d-.015,0),ring(d,.004))
    }
    const surround=[[.476,.671],[.836,.68],[.844,.805],[.484,.799]].map(([x,y])=>taillamp(x,y,.005))
    polygon('graphite',surround)
    rearLens('tail',.493,.578,.694,.786,.006)
    rearLens('tail',.588,.837,.694,.786,.006)
    rearLens('reverse',.624,.694,.712,.731,.009)
    block('graphite',side*.957,.806,.247,.028,.049,.142)
    // The rubber foot follows the inward slope of the A-pillar and overlaps the housing.
    const foot=x=>[V(side*(x+.016),1.075,-.667),V(side*(x+.016),1.075,-.576),
      V(side*(x-.014),1.145,-.584),V(side*(x-.014),1.145,-.639)]
    solid('rubber',foot(.822),foot(.875))
    // A swept nose, level shoulder and inset rear glass share the same chamfered outline.
    const outline=[[-.098,-.048],[.065,-.048],[.098,-.026],[.098,.024],
      [.075,.052],[-.075,.052],[-.098,.029]]
    const sweep=T.MathUtils.degToRad(13),cs=Math.cos(sweep),sn=Math.sin(sweep)
    const mirrorRing=(width,height,depth)=>outline.map(([u,v])=>{
      const dx=.78*(.095+u*width),dz=depth+.14*u*width+.633
      return V(side*(.860+dx*cs-dz*sn),1.128+v*height*.86,-.608+dx*sn+dz*cs)
    })
    const nose=mirrorRing(.65,.58,-.672),shoulder=mirrorRing(1,1,-.631)
    const rim=mirrorRing(.98,.94,-.560),opening=mirrorRing(.86,.72,-.560),glass=mirrorRing(.84,.69,-.566)
    const face=(material,points)=>polygon(material,side===1?points:[...points].reverse())
    face('ivory',[...nose].reverse())
    for(let i=0;i<outline.length;i++){
      const j=(i+1)%outline.length
      const shell=i<2?'graphite':'ivory'
      face(shell,[nose[i],nose[j],shoulder[j],shoulder[i]])
      face(shell,[shoulder[i],shoulder[j],rim[j],rim[i]])
      face('graphite',[rim[i],rim[j],opening[j],opening[i]])
      face('rubber',[opening[i],opening[j],glass[j],glass[i]])
    }
    face('mirrorGlass',glass)
    // The uprights meet the rear deck just outside the glass.
    // Seat the stays in tapered feet on the deck; the lower ring penetrates
    // the sheet metal and the upper collar shares the upright's footprint.
    const footRing=(inner,outer,z0,z1,y)=>[[inner,z0],[outer,z0],[outer,z1],[inner,z1]]
      .map(([x,z])=>V(side*x,y-hatchTopTrim-.12*(z-z0),z))
    const collar=footRing(.683,.730,1.466,1.517,1.019)
    solid('shoulder',footRing(.653,.754,1.430,1.522,.978),collar)
    const root=x=>[V(side*x,1.017-hatchTopTrim,1.466),V(side*x,1.011-hatchTopTrim,1.517),V(side*x,1.455+wingLift,1.687),V(side*x,1.448+wingLift,1.606)]
    solid('grille',root(.684),root(.729))
    const endplate=x=>[[1.359,1.489],[1.492,1.539],[1.508,1.687],[1.474,1.754],[1.348,1.705]]
      .map(([y,z])=>V(side*x,y+wingLift,z))
    solid('wing',endplate(.837),endplate(.865))
  }
  block('rubber',0,.252,-.228,1.465,.140,2.934)
  const pipe=(r,z)=>Array.from({length:8},(_,i)=>V(-.50+r*Math.cos(i*Math.PI/4),.279+r*Math.sin(i*Math.PI/4),z))
  const outlet=pipe(.056,1.75),bore=pipe(.041,1.751),base=pipe(.056,1.58),inner=pipe(.041,1.698)
  for(let i=0;i<8;i++){
    const j=(i+1)%8
    polygon('graphite',[base[i],base[j],outlet[j],outlet[i]])
    polygon('grille',[outlet[i],outlet[j],bore[j],bore[i]])
    polygon('rubber',[bore[i],bore[j],inner[j],inner[i]])
  }
  polygon('rubber',inner)
  block('rubber',0,.711,-1.976,.895,.319,.048)
  for(const y of [.590,.693,.796])block('ivory',0,y,-2.005,.865,.043,.023)
  block('graphite',0,.708,-2.020,.048,.300,.017)
  // The white air dam folds forward into two chamfered outer corners.
  const bumper=[-1,-.84,-.55,0,.55,.84,1].map(u=>{
    const bevel=Math.max(0,(Math.abs(u)-.75)/.25)
    const z=-1.982+.16*bevel,x=.856*u
    return [V(x,.528,z+.070),V(x,.502,z-.073),V(x,.369,z-.071),V(x,.293,z-.207+.037*bevel),V(x,.258,z-.204+.037*bevel),V(x,.255,z+.096)]
  })
  const join=(rings,mat,edgeMaterials=[])=>{
    for(let i=1;i<rings.length;i++)for(let j=0;j<rings[0].length;j++){
      const k=(j+1)%rings[0].length;polygon(edgeMaterials[j]??mat,[rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j]])
    }
    polygon(mat,[...rings[0]].reverse());polygon(mat,rings.at(-1))
  }
  join(bumper,'ivory');block('rubber',0,.416,-2.059,.916,.052,.009)
  // Inset licence face beneath the hatch handle with a clear paint margin above the bumper.
  const plateSeat=(width,low,high,d)=>[[-width,low],[width,low],[width,high],[-width,high]].map(([x,y])=>V(x,y,hatchDepth(x,y)+platePocket(x,y)+d))
  solid('graphite',plateSeat(.242,.476,.615,-.002),plateSeat(.242,.476,.615,.006))
  polygon('plate',plateSeat(.231,.482,.609,.008),[[0,0],[1,0],[1,1],[0,1]])
  const blade=[
    [-.850,1.526,1.719,1.435],[-.678,1.481,1.731,1.434],
    [0,1.455,1.715,1.432],[.678,1.481,1.731,1.434],[.850,1.526,1.719,1.435]
  ].map(([x,lead,trail,baseY])=>{
    const c=trail-lead,y=baseY+wingLift
    // Keep the mount and highest point. The crown and turned-down lip
    // expose two separate planes to the elevated driving camera.
    return [V(x,y+.020,lead),V(x,y+.044,lead+.26*c),V(x,y+.026,trail-.12*c),
      V(x,y+.018,trail),V(x,y-.018,trail-.002),V(x,y-.009,lead+.16*c)]
  })
  // Satin graphite wing with a machined trailing edge.
  join(blade,'graphite',['wing','wingTop','wingLip','wingShade','graphite','graphite'])
  // The feet land on the cabin deck, with the rear X behind the seats.
  // Batch all of the eight-sided tubes into the same material as a single mesh.
  function tube(a,b){
    const axis=b.clone().sub(a).normalize()
    const u=V(0,0,1).cross(axis).normalize().multiplyScalar(.021)
    const w=axis.clone().cross(u)
    const offsets=Array.from({length:8},(_,i)=>u.clone().multiplyScalar(Math.cos(i*Math.PI/4)).addScaledVector(w,Math.sin(i*Math.PI/4)))
    solid('cage',offsets.map(d=>a.clone().add(d)),offsets.map(d=>b.clone().add(d)))
  }
  const railY=1.615-roofDrop-.063
  for(const side of [-1,1]){
    const foot=V(side*.655,.972,1.277),hoop=V(side*.556,railY,.62),front=V(side*.559,railY,-.25)
    tube(foot,hoop)
    tube(foot,V(-hoop.x,hoop.y,hoop.z))
    tube(hoop,front)
    tube(front,V(side*.743,1.058,-.755))
    tube(hoop,V(side*.675,1.052,.53))
    block('seat',side*.337,1.169,.120,.308,.258,.104)
    block('seat',side*.337,1.347,.132,.175,.124,.092)
  }
  tube(V(-.556,railY,.62),V(.556,railY,.62))
  tube(V(-.559,railY,-.25),V(.559,railY,-.25))
  // Low roof inlet with a recessed throat.
  const inlet=(x,y,z)=>V(x,y-roofDrop,z)
  solid('ivory',[inlet(-.25,1.637,-.225),inlet(-.224,1.692,-.225),inlet(.224,1.692,-.225),inlet(.25,1.637,-.225)],
    [inlet(-.185,1.635,.182),inlet(-.181,1.646,.182),inlet(.181,1.646,.182),inlet(.185,1.635,.182)])
  polygon('rubber',[inlet(-.218,1.648,-.226),inlet(-.204,1.683,-.226),inlet(.204,1.683,-.226),inlet(.218,1.648,-.226)])
  return [...batches].map(([mat,b])=>{
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(b.positions,3))
    if(mat==='mirrorGlass'){
      const colors=[],low=new T.Color('#85a9b8'),high=new T.Color('#f4fbff'),tone=new T.Color()
      for(let i=0;i<b.positions.length;i+=3){
        const t=T.MathUtils.clamp((b.positions[i+1]-1.094)/.070,0,1)
        colors.push(...tone.copy(low).lerp(high,t).toArray())
      }
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    }
    if(b.uv.length)g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2))
    g.computeVertexNormals()
    return [mat,g]
  })
}

export function ClosedWheelModel({motion,headlightsOn,brakeLightsOn}){
  const body=useMemo(buildHatch,[])
  const cabin=useMemo(()=>createCabinGeometry([.867,.779,1.043,-.890,1.45,-.060-hatchTopTrim],[.622,.614,1.615-roofDrop,-.374,.851],true),[])
  const paint=useMemo(rallyPaint,[])
  const hatch=useMemo(rallyHatchPaint,[])
  const ink=useLoader(InkLoader,rearInkUrl)
  const printRear=useMemo(()=>shader=>{
    shader.uniforms.rearInk={value:ink}
    shader.fragmentShader='uniform sampler2D rearInk;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #ifdef HATCH_LETTERS
        #include <map_fragment>
        // Map the lettering into the flat centre of the hatch, inside the lamp housings.
        vec2 hatchXY=vMapUv*vec2(1.80,.80)+vec2(-.90,.17);
        vec2 labelUv=clamp((hatchXY-vec2(-.312,.670))/vec2(.624,.104),0.,1.);
        vec2 inkUv=vec2(labelUv.x,.5+.5*labelUv.y);
      #else
        vec2 inkUv=vec2(vMapUv.x,.5*vMapUv.y);
      #endif
      float distanceToEdge=texture2D(rearInk,inkUv).r-.5;
      float aa=clamp(.5*fwidth(distanceToEdge),.012,.45);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.009,.013,.017),smoothstep(-aa,aa,distanceToEdge));
    `)
  },[ink])
  useEffect(()=>()=>{body.forEach(([,g])=>g.dispose());cabin.dispose();paint.dispose();hatch.dispose()},[body,cabin,paint,hatch])
  return <group name="RallyNo5">
    <RoofAntenna continuous motion={motion} position={[0,1.638-roofDrop,.686]}/>
    <VisualWheels kind="rally" motion={motion} {...rallyWheelLayout} rearWheelX={.812*bodyWidth} rallyRadius={radius}/>
    <group scale={[bodyWidth,1,bodyLength]}>
    {body.map(([mat,g])=><mesh key={mat} name={mat} geometry={g} castShadow>
      <meshStandardMaterial color={finishes[mat]} vertexColors={mat==='mirrorGlass'} {...(mat==='plate'?{onBeforeCompile:printRear}:mat==='hatch'?{onBeforeCompile:printRear,defines:{HATCH_LETTERS:1}}:{})} map={mat==='plate'?hatch:mat==='paint'?paint:(mat==='hatch'||mat==='hatchBevel')?hatch:null} side={T.DoubleSide} flatShading roughness={mat==='mirrorGlass'?.22:mat==='lens'?.23:mat==='graphite'?.68:.53}
        emissive={mat==='tail'?'#ff2a23':mat==='lens'?'#fff0c1':'#000000'} emissiveIntensity={mat==='tail'?(brakeLightsOn?1.6:.07):mat==='lens'&&headlightsOn?1.8:0}/>
    </mesh>)}
    <mesh geometry={cabin} castShadow><meshStandardMaterial attach="material-0" color={finishes.ivory} roughness={.45}/>
      <meshStandardMaterial attach="material-1" vertexColors transparent opacity={.54} depthWrite={false} side={T.DoubleSide} roughness={.18} metalness={.18}/>
      <meshStandardMaterial attach="material-2" color="#121c22" roughness={.63}/></mesh>
    </group>
  </group>
}
