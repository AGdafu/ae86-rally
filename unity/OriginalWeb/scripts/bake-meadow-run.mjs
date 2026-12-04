import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {buildMeadow,meadowGroundMesh,meadowCurve,meadowFrame,meadowJumps,meadowHollowProfiles} from '../dist/meadow-run.js'
const root=new URL('../dist/assets/',import.meta.url)
async function load(path){const bytes=await readFile(new URL(path,root));return (await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).scene}
const art=await load('field/scenery.glb'),collision=await load('stages/countryside-collision.glb')
const {axis}=JSON.parse(await readFile(new URL('stages/countryside.json',root),'utf8'))
const {mesh:land,ground}=meadowGroundMesh(axis,collision.getObjectByName('Terrain').geometry.attributes.position)
const stage=buildMeadow(art,ground)
// Check the wheel-pair height over a four-metre chord on the finished driving
// surface. A broad bank can roll the car, but a short crest lifts both tyres.
const roadLength=meadowCurve.getLength()
for(const offset of [-2.5,0,2.5]){
  const heights=[]
  for(let station=0;station<=roadLength;station+=.5){
    let mean=0
    for(const tyre of [-.85,.85]){
      const {p}=meadowFrame(station,offset+tyre)
      // Check the underlying grade independently of the intentional triangle edges.
      mean+=ground.base(p.x,p.z)*.5
    }
    heights.push(mean)
    const i=heights.length-1
    if(i<8)continue
    const middle=station-2
    if(meadowJumps.some(j=>middle>j.m-j.run && middle<j.m+30))continue
    const ripple=heights[i-4]-(heights[i-8]+heights[i])*.5
    if(Math.abs(ripple)>.06)throw Error(`Road ripple at ${middle} m, line ${offset} m: ${(ripple*100).toFixed(1)} cm`)
  }
}
// A flat profile also passes the short-wave check. Require real opposing banks
// over at least a car length in every authored hollow.
for(const [start,span,lowBank] of meadowHollowProfiles){
  let left=0,right=0,longestLeft=0,longestRight=0
  for(const line of [-2.5,0,2.5]){
    left=right=0
    for(let m=start;m<=start+span;m+=.5){
      const heights=[-.85,.85].map(side=>{
        const {p}=meadowFrame(m,line+side)
        return lowBank ? ground(p.x,p.z)-ground.base(p.x,p.z) : stage.driveHeight(p.x,p.z)
      })
      const bank=(heights[1]-heights[0])/1.7
      const minBank=lowBank ? .045 : .08
      left=bank< -minBank?left+.5:0
      right=bank>minBank?right+.5:0
      longestLeft=Math.max(longestLeft,left);longestRight=Math.max(longestRight,right)
    }
  }
  if(Math.min(longestLeft,longestRight)<4.5)throw Error(`Missing sustained cross-slope in hollow at ${start} m`)
}
// In the authored folds, a sharp change of slope is intentional. Check instead
// for repeated crests/troughs closer than a car's wheelbase along a wheel line.
for(const [start,span,lowBank] of meadowHollowProfiles){
  let mixed=false
  for(let line=-3;line<=3;line++){
    let high=-Infinity,low=Infinity,highAt=start,lowAt=start,lastTurn,short=false,direction=0
    for(let m=start;m<=start+span;m+=.25){
      let support=0,axleRise=0
      for(const axle of [-1.28,1.28])for(const wheel of [-.85,.85]){
        const {p}=meadowFrame(m+axle,line+wheel)
        const height=ground(p.x,p.z)
        support+=height*.25
        axleRise+=Math.sign(axle)*(height-ground.base(p.x,p.z))*.5
      }
      // Limit the added pitch over a wheelbase, independent of the original hillside.
      if(Math.abs(axleRise)/2.56>Math.tan((lowBank ? 4 : 10)*Math.PI/180))
        throw Error(`Steep approach at ${m} m, line ${line} m`)
      if(line===0){
        const relief=[-3.8,3.8].map(side=>{
          const {p}=meadowFrame(m,side)
          return ground(p.x,p.z)-ground.base(p.x,p.z)
        })
        const minRelief=lowBank ? .15 : .4
        if(Math.min(...relief)< -minRelief && Math.max(...relief)>minRelief)mixed=true
      }
      if(support>high){high=support;highAt=m}
      if(support<low){low=support;lowAt=m}
      let turn
      if(direction>=0 && high-support>.045){turn=highAt;direction=-1;low=support;lowAt=m}
      else if(direction<=0 && support-low>.045){turn=lowAt;direction=1;high=support;highAt=m}
      if(turn===undefined)continue
      const close=lastTurn!==undefined && turn-lastTurn<3
      if(close && short)throw Error(`Repeated short undulations at ${m} m, line ${line} m`)
      short=close;lastTurn=turn
    }
  }
  if(!mixed)throw Error(`Missing simultaneous hollow and crown at ${start} m`)
}
// Query the centroid between the vertices too: on a tight bend a long chord
// can fold over another face even when its own three corners look correct.
const landPos=land.attributes.position,landIndex=land.index
for(const key of ground.bins.keys()){
  const offsets=land.userData.cellOffsets
  for(let k=offsets[key];k<offsets[key+1];k+=3){
    const a=landIndex.getX(k),b=landIndex.getX(k+1),c=landIndex.getX(k+2)
    const x=(landPos.getX(a)+landPos.getX(b)+landPos.getX(c))/3
    const z=(landPos.getZ(a)+landPos.getZ(b)+landPos.getZ(c))/3
    const y=(landPos.getY(a)+landPos.getY(b)+landPos.getY(c))/3
    if(Math.abs(y-ground(x,z))>.002)throw Error(`Folded collision triangle at ${x}, ${z}`)
  }
}
const pieces=[]
function numbers(type,arr){return Buffer.from(new type(arr).buffer)}
const ints=arr=>numbers(Int32Array,arr), floats=arr=>numbers(Float32Array,arr)
function trimesh(g){const pos=g.attributes.position.array,ix=g.index.array
 pieces.push(Buffer.concat([ints([6]),floats([0,0,0,0,0,0,1,.08,0]),ints([pos.length/3]),floats(pos),ints([ix.length]),ints(ix)]))}
function box(x,y,z,w,h,d,yaw){pieces.push(Buffer.concat([ints([1]),floats([x,y,z,0,Math.sin(yaw/2),0,Math.cos(yaw/2),.4,0,w/2,h/2,d/2])]))}
trimesh(land);trimesh(stage.ramp)
for(const q of stage.boxes)if(q.solid)box(q.x,q.y,q.z,q.w,q.h,q.d,q.yaw)
for(const q of stage.props){if(!q.solid)continue
 const g=stage.template(q.name).geometry;g.computeBoundingBox();const {min,max}=g.boundingBox
 const tree=/Tree|Oak|Pine/.test(q.name)
 const h=(max.y-min.y)*q.sy
 box(q.x,q.y+(tree?h*.38:(max.y+min.y)*q.sy/2),q.z,tree?.35*q.s:(max.x-min.x)*q.s,tree?h*.76:h,tree?.35*q.sz:(max.z-min.z)*q.sz,q.yaw)
}
const file=fileURLToPath(new URL('../../Assets/Resources/Courses/meadow_run.bytes',import.meta.url))
const bales=stage.looseBales.flatMap(b=>[b.x,b.y,b.z,b.yaw,b.s])
await writeFile(file,Buffer.concat([ints([pieces.length]),...pieces,ints([stage.looseBales.length]),floats(bales),ints(stage.looseBales.map(b=>b.stack||0))]))
const survey=meadowCurve.getSpacedPoints(1200).map(p=>ground(p.x,p.z))
console.log('course:',file,'colliders:',pieces.length,'height:',Math.min(...survey),Math.max(...survey),'props:',stage.props.length,'wheat:',stage.wheat.length, 'start:',survey[0])
