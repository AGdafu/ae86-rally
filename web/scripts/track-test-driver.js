// Local-development lap harness. It only presses the existing controls: no
// teleporting, velocity changes, boost or changes to the vehicle's tuning.
// Offline QA helper: not imported by the game. Drives ordinary inputs only.
import * as THREE from 'three'
const runs=new WeakMap()
export function driveTestLap(input,pos,rot,velocity,track,delta) {
  let run=runs.get(track)
  if(!run){
    const n=2000,ds=track.curve.getLength()/n
    const points=Array.from({length:n},(_,i)=>track.curve.getPointAt(i/n))
    const limits=points.map((_,i)=>{
      const curvature=track.curve.getTangentAt(i/n).angleTo(track.curve.getTangentAt(((i+1)%n)/n))/ds
      let v=40
      while(v>4){
        const yaw=(1.15+Math.min(v/12,1)*.85)*(1-THREE.MathUtils.clamp((v*3.6-45)/105,0,1)*.48)
        if(v*curvature<yaw*.75 && v*v*curvature<18)break
        v-=.25
      }
      return v
    })
    run={points,limits,ds,index:n-12,phase:0};runs.set(track,run)
  }
  let best=Infinity,index=run.index,n=run.points.length
  for(let offset=-18;offset<=35;offset++){
    const i=(run.index+offset+n)%n,p=run.points[i],dist=(p.x-pos.x)**2+(p.z-pos.z)**2
    if(dist<best){best=dist;index=i}
  }
  run.index=index
  const speed=Math.hypot(velocity.x,velocity.z)
  const look=4+speed*.3
  const target=run.points[(index+Math.max(2,Math.round(look/run.ds)))%n]
  const desired=new THREE.Vector3(target.x-pos.x,0,target.z-pos.z).normalize()
  const forward=new THREE.Vector3(0,0,-1).applyQuaternion(rot)
  const angle=Math.atan2(forward.z*desired.x-forward.x*desired.z,forward.dot(desired))
  const command=THREE.MathUtils.clamp(angle*3.3,-1,1)
  run.phase=(run.phase+Math.min(delta,.05)*11)%1
  input.left=command>0&&run.phase<command
  input.right=command<0&&run.phase<-command
  let wanted=40
  for(let j=0;j<Math.ceil(100/run.ds);j++)wanted=Math.min(wanted,Math.sqrt(run.limits[(index+j)%n]**2+2*10*j*run.ds))
  input.forward=speed<wanted+.1
  input.back=speed>wanted+1
  input.boost=false;input.drift=false
}
