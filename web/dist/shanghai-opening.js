import * as THREE from 'three'
import { distanceToPath, insideWorkshop } from './shanghai-track.js'
import { campusFootprintsOverlap } from './shanghai-training-campus.js'

// Paint the existing ribbon. Its ends keep the base asphalt colour, including
// the loop seam at the line. UVs measure distance along the centreline.
export function paintOpeningRoad(geometry, track, apexT, gravel = false) {
  const count = geometry.attributes.position.count / 2 - 1
  const end = Math.min(count,Math.ceil((apexT + 10/track.curve.getLength())*count))
  const uv = new Float32Array((count+1)*4)
  for(let i=0;i<=end;i++) uv.set([0,i/end,1,i/end],i*4)
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2))
  geometry.addGroup(0,end*6,0)
  geometry.addGroup(end*6,(count-end)*6,1)
  const canvas=document.createElement('canvas')
  canvas.width=384;canvas.height=2048
  const c=canvas.getContext('2d'), w=canvas.width,h=canvas.height
  const asphalt=c.createLinearGradient(0,0,0,h)
  const base=gravel?'#b7a37f':'#49565c', body=gravel?'#c9b593':'#515d62'
  for(const [stop,col] of [[0,base],[.06,body],[.65,body],[.92,body],[1,base]]) asphalt.addColorStop(stop,col)
  c.fillStyle=asphalt;c.fillRect(0,0,w,h)
  let seed=293
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  for(let i=0;i<14000;i++){
    const x=random()*w,y=random()*h
    c.globalAlpha=.17*Math.min(1,y/120,(h-y)/140)
    c.fillStyle=gravel?(i%3?'#eddfbd':'#665e52'):(i%3?'#818283':'#222c32')
    c.fillRect(x,y,1+random()*(gravel?5:2),1+random()*(gravel?4:2))
  }
  // Paired braking marks enter wide on the left and arc toward the right apex.
  c.lineCap='round'
  for(let pair=0;pair<(gravel?0:11);pair++){
    const start=.24+random()*.42, finish=.88+random()*.085, drift=(random()-.5)*.11
    for(const tyre of [-1,1]){
      const gradient=c.createLinearGradient(0,start*h,0,finish*h)
      gradient.addColorStop(0,'rgba(23,28,31,0)');gradient.addColorStop(.33,'rgba(23,28,31,.32)');gradient.addColorStop(.75,'rgba(23,28,31,.23)');gradient.addColorStop(1,'rgba(23,28,31,0)')
      c.globalAlpha=.68;c.strokeStyle=gradient;c.lineWidth=w*(.009+random()*.008)
      c.beginPath()
      for(let k=0;k<=40;k++){
        const t=start+(finish-start)*k/40
        const x=w*(.26+.51*THREE.MathUtils.smoothstep(t,.52,.92)+drift+tyre*.069)
        if(k)c.lineTo(x,h*t);else c.moveTo(x,h*t)
      }
      c.stroke()
    }
  }
  const texture=new THREE.CanvasTexture(canvas)
  texture.colorSpace=THREE.SRGBColorSpace;texture.flipY=false
  return texture
}

// One static, flat-shaded mesh groups roof panels, trunks, foliage and stones.
export function openingScenery(track, environment, apexT, terrain, trees=[]) {
  const vertices=[],colors=[]
  const up=new THREE.Vector3(0,1,0)
  const bank=new THREE.Mesh(terrain,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}))
  const ray=new THREE.Raycaster(), down=new THREE.Vector3(0,-1,0)
  function ground(x,z){
    ray.set(new THREE.Vector3(x,25,z),down)
    return Math.max(0,ray.intersectObject(bank,false)[0]?.point.y||0)
  }
  function triangle(a,b,c,color){
    vertices.push(...a,...b,...c)
    const shade=new THREE.Color(color)
    for(let k=0;k<3;k++)colors.push(shade.r,shade.g,shade.b)
  }
  function quad(a,b,c,d,col){triangle(a,b,c,col);triangle(a,c,d,col)}
  const reserved=[...environment.footprints]
  function site(t,offset,radius){
    const direction=track.curve.getTangentAt(t)
    const center=track.curve.getPointAt(t).addScaledVector(new THREE.Vector3(-direction.z,0,direction.x),offset)
    const frame={origin:center,yaw:Math.atan2(-direction.z,direction.x)}
    const plot={frame,width:radius*2,depth:radius*2}
    if(distanceToPath(center.x,center.z,track.surfaceSamples)<track.width*.5+radius+3 ||
      distanceToPath(center.x,center.z,track.pitSurfaceSamples,false)<track.pitLane.width*.5+radius+2 ||
      insideWorkshop(center.x,center.z,track.workshop)||reserved.some(other=>campusFootprintsOverlap(plot,other,1)))return
    center.y=ground(center.x,center.z)
    reserved.push(plot)
    return (x,y,z)=>new THREE.Vector3(x,y,z).applyAxisAngle(up,frame.yaw).add(center).toArray()
  }
  function ring(point,r,y,count,phase=0){
    return Array.from({length:count},(_,i)=>point(Math.cos(phase+i*2*Math.PI/count)*r,y,Math.sin(phase+i*2*Math.PI/count)*r))
  }
  function sides(a,b,col){
    for(let i=0;i<a.length;i++){const j=(i+1)%a.length;quad(a[i],a[j],b[j],b[i],col)}
  }
  // Scalloped shade pavilions outside the spiral: dark fascias silhouette the ivory sails.
  for(let i=0;i<3;i++){
    const t=apexT+(i-1)*.012
    for(const offset of [-19,-29,-40,-52]){
      const point=site(t,offset,7.4)
      if(!point)continue
      sides(ring(point,.43,-.12,6),ring(point,.32,6.8,6),'#425967')
      const eave=Array.from({length:8},(_,k)=>point(7*Math.cos(k*Math.PI/4),7+(k%2)*.85,5.5*Math.sin(k*Math.PI/4)))
      const lip=eave.map(([x,y,z])=>[x,y-.26,z])
      sides(lip,eave,'#293e49')
      for(let k=0;k<8;k++){
        const j=(k+1)%8
        triangle(eave[k],eave[j],point(0,6.24,0),k%2?'#efe1bd':'#cedccf')
        triangle(lip[j],lip[k],point(0,6.04,0),'#647579')
      }
      break
    }
  }
  const length=track.curve.getLength()
  for(let i=0;i<90;i++){
    const t=(7+((i*37)%Math.floor(apexT*length+5)))/length
    const side=i%4===0?1:-1, far=i%3===0
    const point=site(t,side*((far?48:14)+(i*17)%30),2.7)
    if(!point)continue
    const h=4+(i*13%11)*.52, angle=i*1.71
    const [x,baseHeight,z]=point(0,0,0)
    trees.push({x,z,baseHeight,height:h,kind:far?'OakFar':i%3?'OakB':'Pine'})
    const stone=ring(point,1.1,.02,5,angle)
    for(let k=0;k<5;k++)triangle(stone[k],stone[(k+1)%5],point(.12,.68,.08),'#aca896')
  }
  // Small groups of avenue trees repeat between corners, leaving sight lines between them.
  for(let group=0;group<36;group++){
    const side=group%2?1:-1
    for(let j=0;j<3;j++){
      const point=site((group+.12+j*.13)/36,side*(17+group*7%15+j*1.4),3.8)
      if(!point)continue
      const [x,baseHeight,z]=point(0,0,0)
      trees.push({x,z,baseHeight,height:5.2+(group+j*2)%4*.67,kind:j===1?'OakB':'OakA'})
    }
  }
  bank.material.dispose()
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  g.setIndex(Array.from({length:vertices.length/3},(_,i)=>i))
  g.computeVertexNormals();g.computeBoundingSphere()
  return g
}

