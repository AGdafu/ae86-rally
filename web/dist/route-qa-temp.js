import * as T from 'three'
import {driveTestLap} from '../scripts/track-test-driver.js'
const q=new URLSearchParams(location.search),mode=q.get('mode'),trackId=q.get('track'),variant=q.get('variant')||'base'
const post=async data=>{await fetch('/report',{method:'POST',body:JSON.stringify({mode,track:trackId,variant,...data})})}
let settle=0
let traveled=0,len=0,qa=null,pos=null,clock=0,cpuStart=0,prev=0,done=false,testStarted=false,ground=null,surveyed=false
const bars=[],pending=[],vis=new Set(),contacts=new Map()
let lastProps=null,glctx,ext,query=null,frame=0,current=0
const short=n=>Math.round(n*100)/100
const locator={progress:0}
window.addEventListener('rally-render-stats',e=>{lastProps=e.detail})
function inspect({world,rapier:R},rigid,track){
 const curve=track.curve,length=curve.getLength(),n=Math.ceil(length*2)
 const shape=rigid.collider(0).shape, gap=[],hitMap=new Map(),objIds=new Map(),profiles=[], groundAt=track.groundAt||track.elevation
 let maxGrade=0,maxKink=0,maxError=0,previousSlope=0,lastHeight=null
 function identity(c){
  if(!objIds.has(c.handle)){
   const type=c.shapeType(),verts=type===R.ShapeType.TriMesh?c.indices().length/3:0
   const at=c.translation();objIds.set(c.handle,{id:objIds.size,type,verts,pos:[at.x,at.y,at.z].map(short)})
  }
  return objIds.get(c.handle)
 }
 const groundCandidates=new Map()
 for(let i=0;i<n;i++){
  const p=curve.getPointAt(i/n),y=groundAt(p.x,p.z)
  const hit=world.castRayAndGetNormal(new R.Ray({x:p.x,y:y+2,z:p.z},{x:0,y:-1,z:0}),4,true,undefined,undefined,undefined,rigid)
  if(hit)groundCandidates.set(hit.collider.handle,1+(groundCandidates.get(hit.collider.handle)||0))
 }
 ground=[...groundCandidates].sort((a,b)=>b[1]-a[1])[0]?.[0]
 for(let i=0;i<n;i++){
  const p=curve.getPointAt(i/n),v=curve.getTangentAt(i/n)
  const yaw=Math.atan2(-v.x,-v.z),quat={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)}
  const half=track.width/2-1.05
  for(const k of [-1,-.75,-.50,-.25,0,.25,.5,.75,1]){
   const off=k*half,x=p.x+v.z*off,z=p.z-v.x*off,y=groundAt(x,z)
   const ray=world.castRayAndGetNormal(new R.Ray({x,y:y+2,z},{x:0,y:-1,z:0}),4,true,undefined,undefined,undefined,rigid,c=>c.handle===ground)
   if(!ray){gap.push([short(i*length/n),short(off)]);continue}
   const h=y+2-ray.timeOfImpact;maxError=Math.max(maxError,Math.abs(y-h))
   if(k===0){
     if(lastHeight!==null){
       const slope=(h-lastHeight)*n/length;maxGrade=Math.max(maxGrade,Math.abs(slope));maxKink=Math.max(maxKink,Math.abs(slope-previousSlope));previousSlope=slope
     }
     lastHeight=h
   }
   world.intersectionsWithShape({x,y:h+.60,z},quat,shape,c=>{
     if(c.handle!==ground){
       const obj=identity(c)
       const a=hitMap.get(obj.id)||[];a.push([short(i*length/n),short(off)]);hitMap.set(obj.id,a)
     }return true
   },undefined,undefined,undefined,rigid)
  }
  if(i%20===0)profiles.push([short(i*length/n),short(p.x),short(p.z),short(previousSlope)])
 }
 return {type:'collision',length,n,lanes:9,halfWidth:track.width/2-1.05,ground:identity(world.getCollider(ground)),gaps:gap,maxGrade,maxKink,maxError,profiles,objects:[...objIds.values()],hits:[...hitMap].map(([id,a])=>({id,count:a.length,min:Math.min(...a.map(z=>z[1])),max:Math.max(...a.map(z=>z[1])),center:a.filter(v=>Math.abs(v[1])<.01).length,examples:a.filter((v,i)=>i%Math.max(1,Math.floor(a.length/60))===0)}))}
}
export function beforeStep(physics,rigid,track,input,dt){
 if(done)return
 qa=track;len=track.curve.getLength()
 if(++settle<5)return
 if(!surveyed){surveyed=true;post(inspect(physics,rigid,track));return}
 if(mode==='pilot'){
   driveTestLap(input,rigid.translation(),rigid.rotation(),rigid.linvel(),track,dt)
   const cur=rigid.translation();track.distanceIndex.nearest(cur.x,cur.z,locator);current=locator.progress*len
   if(Math.floor(clock*60)%6===0){
    const car=rigid.collider(0)
    physics.world.contactPairsWith(car,c=>{if(c.handle!==ground)physics.world.contactPair(car,c,m=>{if(m.numSolverContacts()>0){const key=Math.floor(current/5)*5;contacts.set(key,1+(contacts.get(key)||0))}})})
   }
 }else{
   const t=(traveled/len)%1,p=track.curve.getPointAt(t),v=track.curve.getTangentAt(t),y=(track.groundAt||track.elevation)(p.x,p.z)
   const yaw=Math.atan2(-v.x,-v.z)
   rigid.setTranslation({x:p.x,y:y+.21,z:p.z},true)
   rigid.setRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)},true)
   rigid.setLinvel({x:v.x*24,y:0,z:v.z*24},true)
   rigid.setAngvel({x:0,y:0,z:0},true)
   traveled+=24*dt;current=t*len
 }
 pos=rigid.translation();clock+=dt
 testStarted=true
}
export function beforeDraw(gl,scene,camera){
 if(!testStarted||done)return
 if(!glctx){glctx=gl.getContext();ext=glctx.getExtension('EXT_disjoint_timer_query_webgl2')}
 if(ext&&frame%15===0){
  query=glctx.createQuery();glctx.beginQuery(ext.TIME_ELAPSED_EXT,query)
 }
 cpuStart=performance.now()
}
export function afterDraw(gl,scene,camera,t){
 if(!testStarted||done)return
 const cpu=performance.now()-cpuStart
 if(query){glctx.endQuery(ext.TIME_ELAPSED_EXT);pending.push([query,bars.length]);query=null}
 if(pending.length&&glctx.getQueryParameter(pending[0][0],glctx.QUERY_RESULT_AVAILABLE)){
  const [id,i]=pending.shift()
  if(!glctx.getParameter(ext.GPU_DISJOINT_EXT)&&bars[i])bars[i][8]=short(glctx.getQueryParameter(id,glctx.QUERY_RESULT)/1e6)
  glctx.deleteQuery(id)
 }
 const lap=mode==='pilot'?0:Math.floor(traveled/len)
 const row=[lap,short(current),prev?short(t-prev):0,gl.info.render.calls,gl.info.render.triangles,short(cpu),gl.info.memory.geometries,gl.info.programs.length,null]
 if(frame%24===0){
    const list=gl.renderLists.get(scene,0),top={}
    for(const items of [list.opaque,list.transmissive,list.transparent])for(const item of items){
     const o=item.object,g=item.geometry, name=o.name||o.parent?.name||o.type
     const n=Math.min(g.drawRange.count,(g.index||g.attributes.position)?.count||0)*(o.isInstancedMesh?o.count:1)/3
     top[name]=(top[name]||0)+n
    }
    row.push(Object.entries(top).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k,v])=>[k,Math.round(v)]))
 }
 bars.push(row);prev=t;frame++
 if((mode==='pilot'?clock>85:lap>=2)){
   done=true
   post({type:'trace',len,clock,contactBins:[...contacts],gpu:lastProps?.gpu,buffer:lastProps?.buffer,ext:!!ext,bars}).then(()=>{
     const sequence=[['countryside','sweep'],['monza_stylized','sweep'],['countryside','pilot'],['monza_stylized','pilot']]
     if(variant.startsWith('sweep') && trackId==='monza_stylized'){window.close();return}
     const i=sequence.findIndex(([id,m])=>id===trackId&&m===mode)
     if(sequence[i+1])location.replace('/?track='+sequence[i+1][0]+'&car=ae86&mode='+sequence[i+1][1]+'&variant='+variant+'&perf')
     else window.close()
   })
 }
}
