import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Seated viewers, aisle breaks and the roof supports follow the same four seating blocks.
export function buildGrandstand(){
  const fixed=[],people=[],farPeople=[]
  const cube=new T.BoxGeometry(1,1,1),round=new T.SphereGeometry(1,7,5),coat=new T.CylinderGeometry(.78,1,1,7)
  const basis=new T.Matrix4(),q=new T.Quaternion(),sz=new T.Vector3(),p=new T.Vector3(),euler=new T.Euler()
  function part(list,form,x,y,z,w,h,d,tint,tilt=0){
    p.set(x,y,z);q.setFromEuler(euler.set(0,0,tilt));sz.set(w,h,d)
    const g=form.clone().applyMatrix4(basis.compose(p,q,sz)),color=new T.Color(tint)
    const rgb=new Float32Array(g.attributes.position.count*3)
    for(let i=0;i<rgb.length;i+=3){rgb[i]=color.r;rgb[i+1]=color.g;rgb[i+2]=color.b}
    g.deleteAttribute('uv');g.setAttribute('color',new T.BufferAttribute(rgb,3));list.push(g)
  }
  const box=(...args)=>part(fixed,cube,...args)
  box(-21.9,.47,0,11.4,.94,66,'#b3aea0')
  for(let row=0;row<6;row++){
    const x=-17.5-row*1.52,deck=1.02+row*.65
    box(x,deck/2,0,1.55,deck,66,'#a39d91')
    for(const z0 of [-24.6,-8.2,8.2,24.6]){
      box(x-.19,deck+.19,z0,.31,.36,14.2,'#495353')
      for(let j=0;j<15;j++){
        const z=z0+(j-7)*.91
        box(x,deck+.42,z,.62,.12,.69,'#748481')
        box(x-.33,deck+.62,z,.084,.40,.65,'#617c78',-.12)
        const hash=Math.abs(Math.sin(z*58.73+row*19.71)*10003)%1
        if(hash>.67)continue
        const jacket=['#485e6b','#a5654f','#8b805f','#596859','#a7a39a','#665d68'][Math.floor(hash*513)%6]
        const skin=['#b78969','#d3ad90','#936c56'][Math.floor(hash*177)%3], height=.87+hash*.25
        // At this distance a head is only a few pixels. Keep each person's position and colours.
        part(farPeople,cube,x+.14,deck+.52,z,.57,.28,.36,'#40494c')
        part(farPeople,cube,x-.035,deck+.85*height,z,.43,.52*height,.45,jacket,.08)
        part(farPeople,cube,x-.035,deck+1.21*height,z,.23,.29,.24,skin)
        part(people,cube,x+.12,deck+.58,z,.62,.21,.37,'#40494c')
        part(people,cube,x+.39,deck+.33,z,.18,.47,.35,'#444c50')
        part(people,coat,x-.035,deck+.60+.24*height,z,.245,.53*height,.27,jacket,.08)
        part(people,round,x-.035,deck+1.21*height,z,.14,.18,.144,skin)
        part(people,round,x-.066,deck+1.31*height,z,.133,.094,.144,'#534b42')
      }
    }
    for(const z of [-16.4,0,16.4])box(x+.36,deck+.075,z,.68,.15,1.65,'#c0b9a8')
  }
  for(let bay=0;bay<4;bay++){
    const z=-24.6+bay*16.4
    // Open steel cantilever with a shallow folded roof and a visible timber soffit.
    box(-22.0,7.31,z,12,.20,16.1,'#b0b8ac',-.068)
    box(-16.04,6.96,z,.16,.30,16.1,'#6e7b73')
    box(-22.0,7.16,z,11.95,.09,16.1,'#ae9677',-.068)
    for(const dz of [-7.25,7.25]){
      box(-27,3.79,z+dz,.19,7.58,.19,'#526562')
      box(-21.90,7.01,z+dz,11.70,.20,.15,'#566360',-.068)
      box(-24.7,6.30,z+dz,4.85,.13,.13,'#586663',.30)
    }
  }
  box(-15.82,.51,0,.25,1.02,68.2,'#bab9ac')
  for(const y of [1.25,1.67])box(-15.82,y,0,.065,.065,66.5,'#747f7d')
  for(let z=-33;z<=33;z+=3)box(-15.82,1.35,z,.065,.75,.065,'#677775')
  const body=mergeGeometries(fixed),crowd=mergeGeometries(people),farCrowd=mergeGeometries(farPeople)
  for(const g of [...fixed,...people,...farPeople,cube,round,coat])g.dispose()
  return {body,crowd,farCrowd}
}

