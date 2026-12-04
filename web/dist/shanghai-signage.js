import * as THREE from 'three'
import {SHANGHAI_TURNS, distanceToPath, insideWorkshop, shanghaiBarriers} from './shanghai-track.js'

// All numbered corners and distance boards share one arc-length reference.
// Try the opposite verge when a nearby branch/pit occupies the preferred side;
// never silently omit a board from the sequence.
export function shanghaiSignage(track, barriers=shanghaiBarriers(track)) {
  const boards=[],length=track.curve.getLength()
  const place=(t,text,width,height,color)=>{
    const p=track.curve.getPointAt(t),d=track.curve.getTangentAt(t)
    const n=new THREE.Vector3(-d.z,0,d.x)
    const eye=track.curve.getPointAt((t-20/length+1)%1)
    const cross=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)
    for(const offset of [7.5,9,11,13,16])for(const side of [1,-1]) {
      const q=p.clone().addScaledVector(n,offset*side)
      if(distanceToPath(q.x,q.z,track.surfaceSamples)<track.width/2+1.7 ||
        distanceToPath(q.x,q.z,track.pitSurfaceSamples,false)<track.pitLane.width/2+1.7 ||
        insideWorkshop(q.x,q.z,track.workshop))continue
      if(barriers.some(b=>{
        const a={x:b.a[0],z:b.a[2]},c={x:b.b[0],z:b.b[2]}
        return cross(eye,q,a)*cross(eye,q,c)<0 && cross(a,c,eye)*cross(a,c,q)<0
      }))continue
      const board={t,text,position:[q.x,2.1,q.z],rotation:Math.atan2(-d.x,-d.z),width,height,color}
      boards.push(board)
      return board
    }
    throw new Error('No safe verge for Shanghai sign '+text)
  }
  for(const turn of SHANGHAI_TURNS){
    let best=Infinity,t=0
    track.surfaceSamples.forEach((p,i)=>{const dist=(p.x-turn.x)**2+(p.z-turn.z)**2;if(dist<best){best=dist;t=i/track.surfaceSamples.length}})
    // The label belongs at turn-in, not behind the apex fencing.
    place((t-12/length+1)%1,'T'+String(turn.number).padStart(2,'0'),2.8,1.3,'#edeee6')
    if([1,6,9,14].includes(turn.number))for(const meters of [100,50]){
      const marker=place((t-meters/length+1)%1,String(meters),1.8,1.8,'#fff2bb')
      marker.turn=turn.number
      marker.meters=meters
      marker.turnT=t
    }
  }
  return boards
}
