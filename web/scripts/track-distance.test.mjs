import test from 'node:test'
import assert from 'node:assert/strict'
import {CatmullRomCurve3,Vector3} from 'three'
import {MOUNTAIN,MONZA_TRAINING} from '../dist/mountain-stage.js'
import {alpine,countryside} from '../dist/rally-environments.js'
import {indexTrack} from '../dist/track-distance.js'

test('spatial pruning preserves the track side, progress and distances used by terrain and tyres',()=>{
  for(const track of [MOUNTAIN,MONZA_TRAINING,alpine,countryside]){
    const curve=new CatmullRomCurve3(track.points.map(([x,z])=>new Vector3(x,0,z)),true,'centripetal',.32)
    const n=640,points=Array.from({length:n},(_,i)=>curve.getPointAt(i/n)),index=indexTrack(points)
    const queries=[...points]
    for(let x=-216;x<=216;x+=13)for(let z=-216;z<=216;z+=17)queries.push({x,z})
    for(const {x,z} of queries){
      let best=Infinity,sampled=Infinity,progress=0,side=1
      for(let i=0;i<n;i++){
        const a=points[i],b=points[(i+1)%n],dx=b.x-a.x,dz=b.z-a.z
        if(i%3===0)sampled=Math.min(sampled,(x-a.x)**2+(z-a.z)**2)
        const u=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz)))
        const rx=x-a.x-u*dx,rz=z-a.z-u*dz,d=rx*rx+rz*rz
        if(d<best){best=d;progress=(i+u)/n;side=rx*dz-rz*dx<0?-1:1}
      }
      const hit={}
      assert.equal(index.nearest(x,z,hit),best)
      assert.equal(hit.progress,progress)
      assert.equal(hit.side,side)
      assert.equal(index.sampledDistance(x,z),Math.sqrt(sampled))
    }
  }
})
