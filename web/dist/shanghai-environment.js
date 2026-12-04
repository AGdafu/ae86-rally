import * as THREE from 'three'
import { distanceToPath, insideWorkshop } from './shanghai-track.js'
import { createTrainingCampus } from './shanghai-training-campus.js'
import { createShanghaiDistricts } from './shanghai-districts.js'
import { createShanghaiLandscape } from './shanghai-landscape.js'

// Visual-only architecture: shares the existing road coordinates and never
// changes the driving surface, resources, car tuning, or collision system.
export function shanghaiEnvironment(track) {
  const boxes=[], heads=[], boards=[], footprints=[]
  const up=new THREE.Vector3(0,1,0)
  const add=(list,frame,x,y,z,w,h,d,color)=>{
    const p=new THREE.Vector3(x,y,z).applyAxisAngle(up,frame.yaw).add(frame.origin)
    list.push({position:p.toArray(),rotation:frame.yaw,size:[w,h,d],color})
    return p
  }
  const safe=(frame,w,d)=>{
    // Check the complete footprint, not just its centre or corners.
    for(let x=-w/2;x<=w/2+.01;x+=Math.min(2,w/2)) for(let z=-d/2;z<=d/2+.01;z+=Math.min(2,d/2)) {
      const p=new THREE.Vector3(x,0,z).applyAxisAngle(up,frame.yaw).add(frame.origin)
      if(distanceToPath(p.x,p.z,track.surfaceSamples)<8 || distanceToPath(p.x,p.z,track.pitSurfaceSamples,false)<6.5 || insideWorkshop(p.x,p.z,track.workshop)) return false
    }
    return true
  }
  function stand(t,side,width,rows,label,offset=18+rows) {
    const p=track.curve.getPointAt(t), tangent=track.curve.getTangentAt(t), normal=new THREE.Vector3(-tangent.z,0,tangent.x).multiplyScalar(side)
    const frame={origin:p.addScaledVector(normal,offset),yaw:Math.atan2(-tangent.z,tangent.x)+(side<0?Math.PI:0)}
    const depth=rows*1.5+5
    if(!safe(frame,width+4,depth+2)) return
    if(footprints.some(f=>frame.origin.distanceTo(f.frame.origin)<Math.hypot(width,depth)/2+Math.hypot(f.width,f.depth)/2+4))return
    footprints.push({frame,width:width+4,depth:depth+2,kind:'stand'})
    add(boxes,frame,0,.08,0,width+4,.16,depth+2,'#9a9d92')
    const cols=Math.floor(width/1.6)
    for(let row=0;row<rows;row++) {
      const z=-depth/2+2+row*1.5,y=.5+row*.72
      add(boxes,frame,0,y/2,z,width,y,1.5,'#b6b8ad')
      for(let col=0;col<cols;col++) {
        const x=(col-(cols-1)/2)*1.6
        if(col%10===0) continue // aisles
        add(boxes,frame,x,y+.18,z,.95,.22,.65,(col+row)%5<2?'#cf493a':'#d6dbcc')
        if((col*7+row*3)%5===0)continue
        add(boxes,frame,x,y+.62,z,.48,.65,.35,['#59778a','#c7b18a','#8f3e31','#354b59','#8a9264'][(col+row*3)%5])
        add(heads,frame,x,y+1.12,z,.35,.4,.35,['#c09977','#ad7c57','#d9bca0'][(col+row)%3])
      }
    }
    const roof=rows*.72+4
    for(let x=-width/2+2;x<width/2;x+=10) {
      add(boxes,frame,x,roof/2,depth/2-1,.32,roof,.4,'#63767b')
      add(boxes,frame,x,roof-.35,0,.22,.32,depth+2,'#aeb8b7')
    }
    // Repeating cantilever canopy panels, inspired by Shanghai's roof rhythm.
    for(let x=-width/2+4;x<width/2;x+=8) {
      add(boxes,frame,x,roof,0,7.8,.32,depth+2,'#d0d7d1')
      add(boxes,frame,x,roof+.22,depth/2-1,7.8,.12,2.5,'#526b76')
      add(boxes,frame,x,roof-.18,-depth/2-1,7.8,.55,.2,'#bb493d')
    }
    const sign=add(boxes,frame,0,roof-.05,-depth/2-1.18,width,.6,.12,'#20373e')
    sign.add(new THREE.Vector3(0,0,-.1).applyAxisAngle(up,frame.yaw))
    boards.push({text:label,position:sign.toArray(),rotation:frame.yaw+Math.PI,width:Math.min(width-4,24),height:.65,color:'#e6e7d7'})
    return true
  }
  stand(.005,1,68,6,'SHANGHAI · MAIN GRANDSTAND')
  stand(.17,-1,32,4,'T01 / SPIRAL TERRACE')
  stand(.37,-1,32,4,'EAST / GRANDSTAND')
  stand(.86,-1,40,5,'T14 / BRAKING ZONE')
  for(const [index,t] of [.11,.23,.31,.46,.54,.64,.72,.80,.94].entries()) {
    let placed=false
    for(const offset of [24,32,42])for(const side of [1,-1]){
      if(!placed)placed=stand(t,side,24,4,`SHANGHAI / TERRACE ${index+1}`,offset)
    }
  }

  // Paddock behind the retained garage: entrance and ramps stay untouched.
  const w=track.workshop
  const frame={origin:w.origin.clone(),yaw:w.yaw}
  const rear=new THREE.Vector3(18,0,0).applyAxisAngle(up,frame.yaw).add(frame.origin)
  const back={origin:rear,yaw:frame.yaw}
  if(safe(back,12,70)) {
    footprints.push({frame:back,width:12,depth:70,kind:'paddock'})
    add(boxes,back,0,2.7,0,10,5.4,68,'#a9b2b0')
    add(boxes,back,0,5.5,0,12,.3,70,'#e1e0d2')
    add(boxes,back,0,8.1,0,10,5,64,'#b5beb9')
    add(boxes,back,-5.1,8.5,0,.15,3.2,62,'#294550')
    add(boxes,back,0,10.7,0,12,.3,67,'#e1e0d2')
    add(boxes,back,-5.06,3.6,0,.12,2.5,65,'#294550')
    for(let z=-32;z<=32;z+=8) {
      add(boxes,back,-5.15,3.6,z,.16,2.6,.16,'#cad2cc')
      add(boxes,back,-5.25,8.5,z,.2,3.3,.18,'#cad2cc')
      add(boxes,back,-5.2,.9,z,.2,1.8,6,'#405d65')
    }
    // Race-control tower anchors one end of the pit complex.
    add(boxes,back,0,13,-25,9,7,12,'#aab6b6')
    add(boxes,back,-4.6,14,-25,.2,3.2,10,'#213e49')
    add(boxes,back,0,16.8,-25,12,.5,15,'#d3dad3')
    add(boxes,back,-4.8,11.5,-25,.15,.65,10,'#bd4e3e')
  }
  // Pit bay numbers attach to existing roof; no extra posts across the entry.
  for(let z=-24.5,i=1;z<=24.5;z+=7,i++) {
    const p=new THREE.Vector3(-5.2,6.65,z).applyAxisAngle(up,frame.yaw).add(frame.origin)
    boards.push({text:`0${i} / SERVICE`,position:p.toArray(),rotation:frame.yaw-Math.PI/2,width:5,height:.65,color:'#a9d3dc'})
  }

  // Small marshal shelters and local identity panels at separated viewpoints.
  for(const [i,t] of [.07,.28,.46,.61,.75,.92].entries()) {
    const p=track.curve.getPointAt(t),v=track.curve.getTangentAt(t),n=new THREE.Vector3(-v.z,0,v.x)
    const f={origin:p.addScaledVector(n,15),yaw:Math.atan2(-v.z,v.x)}
    if(!safe(f,6,5))continue
    footprints.push({frame:f,width:6,depth:5,kind:'marshal'})
    add(boxes,f,0,1.2,0,4.6,2.4,3.2,'#b8bcb0')
    add(boxes,f,0,2.55,0,5.6,.3,4.4,'#b64e39')
    add(boxes,f,0,1.7,-1.65,3.8,.85,.1,'#344c50')
    const sign=add(boxes,f,0,.7,-1.75,4,.9,.1,'#243a40')
    sign.add(new THREE.Vector3(0,0,-.09).applyAxisAngle(up,f.yaw))
    boards.push({text:`POST ${i+1}`,position:sign.toArray(),rotation:f.yaw+Math.PI,width:3.5,height:.6,color:'#e0c79d'})
  }

  // Keep the original entrance campus, then reserve the three midfield uses.
  // Their outer envelope also shapes the landscape: no bank or woodland can
  // spill into a stand, the pit, or a new functional parcel.
  const campus=createTrainingCampus(track,footprints)
  footprints.push(...campus.footprints)
  boards.push(...campus.boards)
  const districts=createShanghaiDistricts(track,footprints)
  footprints.push(...districts.footprints)
  heads.push(...districts.heads)
  boards.push(...districts.boards)
  const landscape=createShanghaiLandscape(track,footprints)

  // Both architectural families share the same four instanced material batches.
  const architecture={
    boxes:[...campus.boxes,...districts.boxes],
    cylinders:[...campus.cylinders,...districts.cylinders],
    groundZones:[...campus.groundZones,...districts.groundZones],
  }
  return {boxes,foliage:landscape.foliage,heads,boards,footprints,campus,districts,landscape,architecture}
}
