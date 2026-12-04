import * as T from 'three'
import {indexTrack} from './track-distance.js'
import {monzaRim} from './monza-envelope.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const roadY=(x,z)=>5.4-.060*z+.018*x+1.7*Math.sin((x-z)*.027)
export const MOUNTAIN = {
  id:'fir_pass', visual:'fir_pass', name:'杉岭山路', subtitle:'FIR PASS · 高程测试环',
  description:'沿缓坡上行，经山肩发卡进入林间下坡。柏油两侧为碎石路肩。', region:'山地试验段', difficulty:'中等',
  elevation:roadY, width:8, worldHalfSize:188, environmentControls:true, spawnDistance:5, checkpointTs:[.18,.38,.57,.79],
  gravelZones:[], points:[[-47,38],[-46,8],[-38,-20],[-16,-39],[10,-47],[26,-67],[41,-78],[55,-68],[51,-51],[32,-27],[36,-7],[65,8],[79,28],[72,50],[48,65],[18,61],[-3,52],[-29,66],[-45,59]],
}
// Keep the pit straight level. The woodland end of the training circuit climbs gradually.
export const trainingY=(x,z)=>3.8*T.MathUtils.smootherstep(-z,48,161)
export const MONZA_TRAINING = {
  id: 'monza_stylized', name: '蒙扎城市训练场', subtitle: 'MONZA · CITY CIRCUIT', region: '城市赛区', difficulty: '中等',
  description: '主直道沿维修区和主看台展开，首弯面向赛事控制塔，后半圈穿过城市技术园区。',
  visual: 'monza_stylized', elevation: trainingY, recordId: 'monza_forest_training_v1', width: 13.8, worldHalfSize: 226, environmentControls: true,
  checkpointTs: [.17, .34, .52, .69, .86], obstacleTs: [],
  gravel: { x: 116, z: -128, radiusX: 31, radiusZ: 20 },
  points: [
    [-.18, -44.86], [-.18, -21.42], [-.18, 2.02], [1.32, 25.38], [3.84, 48.68], [7.82, 71.52], [20.06, 91.44], [36.6, 105.88],
    [49.4, 93.46], [49.84, 70.02], [50.2, 46.58], [50.56, 23.14], [50.94, -.3], [51.3, -23.72], [60.2, -43.28], [66.72, -64.22],
    [82.2, -81.82], [97.78, -99.32], [113.56, -116.56], [133.24, -128.48], [145.34, -144.12], [140.64, -167.08], [122.38, -175.96], [98.96, -177.02],
    [75.54, -178.04], [62.26, -160.88], [39.2, -156.64], [16.26, -152.06], [4.38, -132.38], [7.96, -110.28], [6.54, -89.38], [-.18, -68.32],
  ],
}
export const trainingKerbs=[[.22,.28,1],[.46,.51,-1],[.58,.64,1],[.68,.72,-1],[.76,.81,1],[.86,.91,1]]
export const pitOutline=[[-1,-90],[17,-79],[31,-70],[35,-39],[35,32],[31,76],[18,87],[8,90],[6,84],[13,75],[13,-67],[-2,-81]]
export function onPitApron(x,z){
  let inside=false
  for(let i=0,j=pitOutline.length-1;i<pitOutline.length;j=i++){
    const [ax,az]=pitOutline[i],[bx,bz]=pitOutline[j]
    if((az>z)!==(bz>z) && x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside
  }
  return inside
}
const clamp=T.MathUtils.clamp
function randomSource(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
function meshData(pos,ind,colors,uv){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  if(ind)g.setIndex(ind)
  if(colors)g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.computeVertexNormals();return g
}
// One repeatable branch silhouette per variant. The irregular skirts have open spaces between branches.
function spruce(rng,variant,distant=false){
  const pos=[],colors=[]
  const triangle=(a,b,c,color)=>{pos.push(...a,...b,...c);for(let k=0;k<3;k++)colors.push(color.r,color.g,color.b)}
  const tiers=distant?4:7, spokes=distant?7:11
  for(let j=0;j<tiers;j++){
    const y=.16+j*.755/tiers, radius=(1-y)*(.255+variant*.012)
    const tips=[],inner=[],cap=[.012*Math.sin(j),Math.min(1,y+(distant?.4:.23)),.009*Math.cos(j)]
    for(let i=0;i<spokes;i++){
      const ang=(i+j*.43)*Math.PI*2/spokes, r=radius*(.77+rng()*.34)
      tips.push([Math.cos(ang)*r,y-.055*rng(),Math.sin(ang)*r])
      inner.push([Math.cos(ang+.24)*r*.65,y+.045+rng()*.023,Math.sin(ang+.24)*r*.65])
    }
    for(let i=0;i<spokes;i++){
      const next=(i+1)%spokes,color=new T.Color('#29493f').lerp(new T.Color('#64775b'),.12+.43*j/tiers+.29*rng())
      triangle(cap,inner[i],tips[i],color);triangle(cap,tips[next],inner[i],color.clone().multiplyScalar(.92))
      triangle(tips[i],inner[i],tips[next],color.clone().multiplyScalar(.78))
    }
  }
  const crown=meshData(pos,null,colors)
  const trunk=new T.CylinderGeometry(.010,.023,.66,7).translate(0,.33,0).toNonIndexed()
  trunk.deleteAttribute('uv')
  const bark=new T.Color('#675742'),data=[]
  for(let i=0;i<trunk.attributes.position.count;i++)data.push(bark.r,bark.g,bark.b)
  trunk.setAttribute('color',new T.Float32BufferAttribute(data,3))
  const tree=mergeGeometries([trunk,crown]);trunk.dispose();crown.dispose();return tree
}
function birch(rng,distant=false){
  const pieces=[]
  function branch(a,b,r1,r2){
    const axis=b.clone().sub(a)
    const g=new T.CylinderGeometry(r2,r1,axis.length(),6).toNonIndexed()
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()))
    g.translate(...a.clone().lerp(b,.5).toArray());paint(g,'#9e9781',.06);pieces.push(g)
  }
  function paint(g,tint,variation){
    const col=[],base=new T.Color(tint)
    for(let j=0;j<g.attributes.position.count;j+=3){
      const c=base.clone().multiplyScalar(.90+variation*rng());for(let k=0;k<3;k++)col.push(c.r,c.g,c.b)
    }
    g.deleteAttribute('uv');g.setAttribute('color',new T.Float32BufferAttribute(col,3))
  }
  const fork=new T.Vector3(.012,.43,-.003)
  branch(new T.Vector3(),fork,.021,.013)
  for(let j=0;j<(distant?4:7);j++){
    const a=j*2.4, spread=.11+.03*rng(), h=.60+.30*j/(distant?4:7)
    const tip=new T.Vector3(Math.cos(a)*spread*(1-j/12),h,Math.sin(a)*spread*(1-j/12))
    branch(fork,tip,.011,.004)
    const g=new T.IcosahedronGeometry(1,distant?0:1),v=g.attributes.position
    for(let i=0;i<v.count;i++){
      const x=v.getX(i),y=v.getY(i),z=v.getZ(i),f=1+.14*Math.sin(6*x+4*z)
      v.setXYZ(i,tip.x+x*f*.145,tip.y+y*f*.155,tip.z+z*f*.143)
    }
    g.computeVertexNormals();paint(g,j%3===0?'#717e4d':'#687b49',.27);pieces.push(g)
  }
  const g=mergeGeometries(pieces);pieces.forEach(p=>p.dispose());return g
}
function boulder(rng){
  const g=new T.IcosahedronGeometry(1,1),p=g.attributes.position, colors=[]
  for(let i=0;i<p.count;i+=3){
    const tone=new T.Color('#63675a').lerp(new T.Color('#b2a790'),.25+rng()*.57)
    for(let j=i;j<i+3;j++){
      const x=p.getX(j),y=p.getY(j),z=p.getZ(j)
      const ripple=1+.15*Math.sin(5*x+3*z)+.10*Math.sin(y*8-z*4)
      p.setXYZ(j,x*ripple+y*.26,Math.max(-.68,y*.83)+.09*x, z*ripple)
      colors.push(tone.r,tone.g,tone.b)
    }
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g
}
// Opaque, low-vertex crowns for the distant treeline; keep the two species' outlines distinct.
function treeSilhouette(pine){
  const parts=[]
  function part(g,color){
    g.deleteAttribute('uv')
    const c=new T.Color(color),rgb=[]
    for(let i=0;i<g.attributes.position.count;i++)rgb.push(c.r,c.g,c.b)
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));parts.push(g)
  }
  part(new T.CylinderGeometry(.012,.022,.49,5).toNonIndexed().translate(0,.245,0),pine?'#645742':'#999780')
  if(pine){
    part(new T.ConeGeometry(.218,.58,7).toNonIndexed().translate(0,.48,0),'#365548')
    part(new T.ConeGeometry(.153,.55,6).toNonIndexed().translate(0,.73,0),'#486351')
  }else{
    part(new T.IcosahedronGeometry(1,0).scale(.23,.265,.21).translate(.035,.65,0),'#667747')
    part(new T.IcosahedronGeometry(1,0).scale(.15,.19,.172).translate(-.056,.85,.03),'#788753')
  }
  const g=mergeGeometries(parts);parts.forEach(p=>p.dispose());return g
}
// Overlapping spurs have their own crests and passes. Heights on a shared flank
// meet at the higher surface, so adjoining ranges never stack into a wall.
const firRidges=[
  [[-167,-139,27],[-146,-103,49],[-129,-67,34],[-153,-29,56],[-133,17,37],[-99,50,19]],
  [[-64,-113,18],[-34,-143,38],[11,-159,52],[48,-156,36],[90,-181,57],[139,-171,31]],
  [[98,-108,20],[134,-66,39],[156,-18,54],[146,23,35],[171,65,51],[138,111,28]],
  [[-165,98,42],[-141,143,55],[-103,160,37],[-64,186,48],[-16,171,24],[28,144,14]],
  [[45,202,44],[88,176,58],[126,149,38],[166,154,52],[190,127,32]],
  [[-301,-157,89],[-265,-94,110],[-279,-31,83],[-248,40,97],[-273,113,72],[-235,189,94]],
  [[-260,-208,78],[-191,-274,113],[-136,-266,89],[-64,-304,124],[6,-263,81],[67,-286,108],[143,-246,77],[213,-237,92]],
  [[246,-206,72],[277,-139,101],[248,-63,82],[283,1,118],[249,74,83],[268,150,105],[227,210,68]],
  [[-232,216,74],[-158,265,98],[-93,247,73],[-29,303,119],[42,274,91],[112,301,108],[183,249,79]]
].flatMap(ridge=>ridge.slice(1).map(([x,z,h],i)=>{
  const [ax,az,ah]=ridge[i],dx=x-ax,dz=z-az
  const length=Math.hypot(dx,dz)
  return {ax,az,ah,dx,dz,dh:h-ah,inv:1/(length*length),nx:dz/length,nz:-dx/length}
}))
function firMassifs(x,z){
  let relief=0
  for(const s of firRidges){
    const u=x-s.ax,v=z-s.az,t=clamp((u*s.dx+v*s.dz)*s.inv,0,1)
    const offsetX=u-t*s.dx,offsetZ=v-t*s.dz
    const crest=s.ah+t*s.dh
    // Round off the ridgeline, retaining a longer, gentler dip slope.
    if(crest<=relief)continue
    const radius=Math.sqrt(offsetX*offsetX+offsetZ*offsetZ+100)
    const slope=.61-.085*(offsetX*s.nx+offsetZ*s.nz)/radius
    const fall=(radius-10)*slope
    relief=Math.max(relief,crest-fall)
  }
  return relief
}
// Each centreline runs from the upper shoulder to the toe. Staggered ends leave
// open gullies between the spurs when viewed along the road.
const firSpurs=[
  // upper X/Z, toe X/Z, relief, flank width, sideways bend (metres)
  [-119,-71,-58,-12,12,20,5],[-85,-108,-43,-36,16,23,-6],
  [-43,-126,-12,-62,13,19,5],[8,-138,30,-91,10,16,-3],
  [119,-100,49,-96,13,23,4],[145,-81,74,-61,13,20,-5],
  [149,-48,66,-26,16,23,6],[153,-3,93,17,12,19,-4],
  [145,77,88,48,14,20,5],[118,123,59,84,12,19,-4],
  [33,143,6,78,12,21,5],[-83,126,-40,81,16,22,-4],
  [-130,92,-67,62,14,23,6],[-138,40,-64,32,10,18,-5]
].map(([x,z,tx,tz,height,width,bend])=>{
  const length=Math.hypot(tx-x,tz-z)
  return {x,z,ux:(tx-x)/length,uz:(tz-z)/length,length,height,width,bend}
})
function firSpurHeight(x,z){
  let height=0
  for(const s of firSpurs){
    const dx=x-s.x,dz=z-s.z,t=(dx*s.ux+dz*s.uz)/s.length
    if(t<=-.55||t>=1)continue
    const descent=Math.max(0,t)
    const side=dz*s.ux-dx*s.uz-s.bend*4*descent*(1-descent)
    const width=s.width*(1.30-.63*descent)*(side<0?.86:1.14)
    if(Math.abs(side)>=width)continue
    const flank=1-T.MathUtils.smoothstep(Math.abs(side)/width,0,1)
    const profile=T.MathUtils.smoothstep(t,-.55,.05)*(1-T.MathUtils.smoothstep(t,.05,1))
    height=Math.max(height,s.height*profile*flank)
  }
  return height
}
// The lower valley exposes folded beds. Short, steep rock faces alternate
// with longer turf-covered backs, including on the slopes inside the loop.
function bankPhase(x,z){
  return x*.138+z*.098+1.28*Math.sin(z*.059)+.90*Math.sin(x*.067-z*.032)
}
function bankWeight(d){
  return T.MathUtils.smoothstep(d,10,24)*(1-T.MathUtils.smoothstep(d,49,86))
}
// Three bedrock shoulders, bounded by their toes and the wooded saddles.
// Use the same footprint for the ground material and every planting pass.
function bedrockCover(x,z){
  const east=((x-104)+.40*(z+74))/64, eastAlong=(z+74-.35*(x-104))/76
  const west=(x+112-.52*z)/54, westAlong=(z+16+.22*(x+112))/64
  const south=(x+43+.46*(z-114))/63, southAlong=(z-114-.34*(x+43))/37
  const edge=Math.min(east*east+eastAlong*eastAlong,west*west+westAlong*westAlong,south*south+southAlong*southAlong)
  return 1-T.MathUtils.smoothstep(edge+.07*Math.sin(.078*x+.043*z),.88,1.07)
}
function scrubGeometry(){
  const parts=[]
  const crowns=[[-.52,.40,.15,.68,.50,.49,'#486342'],[.30,.53,.10,.81,.66,.58,'#5f7a45'],
    [.82,.29,-.16,.45,.33,.44,'#79924c'],[-.06,.32,-.44,.58,.39,.43,'#667f45']]
  for(const [x,y,z,w,h,d,color] of crowns){
    const g=new T.IcosahedronGeometry(1,0).scale(w,h,d).translate(x,y,z),rgb=[]
    const c=new T.Color(color),normal=g.attributes.normal
    for(let i=0;i<normal.count;i++){
      const light=.77+.25*normal.getY(i)+.10*normal.getX(i)
      rgb.push(c.r*light,c.g*light,c.b*light)
    }
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    parts.push(g)
  }
  const g=mergeGeometries(parts);parts.forEach(p=>p.dispose());return g
}
function grass(rng){
  const pos=[],colors=[]
  for(let i=0;i<12;i++){
    const x=(rng()-.5)*.9,z=(rng()-.5)*.9,h=.26+rng()*.55,a=rng()*6.28,w=.025+rng()*.028
    pos.push(x-w,0,z,x+w,0,z,x+Math.cos(a)*.21,h,z+Math.sin(a)*.21)
    const c=new T.Color(i%3?'#708350':'#b1a16b')
    for(const light of [.65,.7,1.1])colors.push(c.r*light,c.g*light,c.b*light)
  }
  return meshData(pos,null,colors)
}
// The city grade varies only along Z. These cross sections are shared with the baked roadway.
export function trainingLevels(){
  return Array.from({length:187},(_,i)=>{
    const z=-218+i*(436/186)
    return [z,trainingY(0,z)]
  })
}
function trainingContact(){
  const pos=[],indices=[]
  const profile=trainingLevels()
  const rows=[...new Set([...monzaRim.map(p=>p[1]),...profile.filter(([z])=>z>-164&&z<-45).map(p=>p[0])])].sort((a,b)=>a-b)
  for(const [i,z] of rows.entries()){
    const xs=[]
    monzaRim.forEach(([x,a],j)=>{
      const [next,b]=monzaRim[(j+1)%monzaRim.length]
      if(z>=Math.min(a,b)&&z<=Math.max(a,b)&&a!==b)xs.push(x+(next-x)*(z-a)/(b-a))
    })
    const j=clamp(Math.floor((z+218)*186/436),0,185),[a,ya]=profile[j],[b,yb]=profile[j+1]
    const y=T.MathUtils.lerp(ya,yb,clamp((z-a)/(b-a),0,1)),left=Math.min(...xs),right=Math.max(...xs)
    pos.push(left,y,z,right,y,z)
    if(i>0){
      const k=2*i-2
      if(pos[k*3]!==pos[(k+1)*3])indices.push(k,k+2,k+1)
      if(right>left)indices.push(k+1,k+2,k+3)
    }
  }
  return meshData(pos,indices)
}
export function stageSamplers({half,n,step,roadHalf,verge,training,coordinates,pos}){
  // Use the same triangle and interpolated road coordinates as the visible paint.
  function stageSurfaceAt(x,z){
    const cx=clamp((x+half)/step,0,n-.00001),cz=clamp((z+half)/step,0,n-.00001)
    const i=Math.floor(cx),j=Math.floor(cz),u=cx-i,v=cz-j,k=(j*(n+1)+i)*4,row=(n+1)*4
    const upper=u+v>1, a=upper?k+row+4:k,b=k+4,c=k+row
    const wb=upper?1-v:u,wc=upper?1-u:v,wa=1-wb-wc
    const channel=h=>wa*coordinates[a+h]+wb*coordinates[b+h]+wc*coordinates[c+h]
    const lateral=channel(0),d=Math.max(Math.abs(lateral),channel(1)-1.4)
    if(d<=roadHalf || (training&&onPitApron(x,z)))return 'asphalt'
    if(training && d>=roadHalf+.02 && d<=roadHalf+.96){
      const t=T.MathUtils.euclideanModulo(Math.atan2(channel(2),channel(3))/(2*Math.PI),1)
      if(trainingKerbs.some(([start,end,side])=>t>=start && t<end && lateral*side>0))return 'asphalt'
    }
    return d<=verge?'gravel':'grass'
  }
  function groundAt(x,z){
    const col=clamp((x+half)/step,0,n-.00001),row=clamp((z+half)/step,0,n-.00001)
    const i=Math.floor(col),j=Math.floor(row),u=col-i,v=row-j
    const k=(j*(n+1)+i)*3+1,a=pos[k],b=pos[k+3],c=pos[k+3*(n+1)]
    return u+v<=1 ? a+(b-a)*u+(c-a)*v : b*(1-v)+c*(1-u)+pos[k+3*(n+2)]*(u+v-1)
  }
  return {groundAt,stageSurfaceAt}
}

export function buildStage(curve,training=false){
  const roadHalf=training?6.9:4,verge=roadHalf+1.65
  const elevation=training?trainingY:roadY
  // The paddock, pit merges and covered grandstand share the flat home straight.
  const paddock=(x,z)=>training && x>-34 && x<39 && z>-92 && z<88
  const rng=randomSource(19625), length=curve.getLength(),steps=Math.ceil(length/1.15)
  const samples=Array.from({length:steps},(_,i)=>curve.getPointAt(i/steps))
  const pathAt=(t,offset=0)=>{
    t=T.MathUtils.euclideanModulo(t,1)
    const p=curve.getPointAt(t),v=curve.getTangentAt(t)
    const x=p.x+v.z*offset,z=p.z-v.x*offset
    return new T.Vector3(x,elevation(x,z),z)
  }
  const index=indexTrack(samples),distance=index.sampledDistance
  function landY(x,z,d,bed,weight){
    // The training circuit sits on a maintained field. Let the whole infield follow
    // its gradual north-end climb, then return to the plain outside the circuit.
    if(training)return trainingY(x,z)
    const run=Math.max(0,d-verge-4)
    if(!run)return elevation(x,z)
    const folds=Math.sin(x*.038+z*.022)+.55*Math.sin(z*.064-x*.012)
    const relief=firMassifs(x,z)
    const foot=run*(.15+.045*folds)+.0026*run*run
    const spur=T.MathUtils.smoothstep(run,0,15)*firSpurHeight(x,z)
    const shelf=T.MathUtils.smoothstep(bed,.11,.30)*(1-T.MathUtils.smoothstep(bed,.32,.96))
    const bedHeight=6.6+2.8*Math.sin(.049*x-.051*z)+1.7*Math.cos(.075*z)
    return elevation(x,z)+Math.min(foot,relief)+T.MathUtils.smoothstep(run,0,25)*folds*1.8+spur
      +weight*(bedHeight*shelf-1.3)
  }
  // The same indexed triangles are rendered and passed to Rapier. Markings live in a texture.
  const half=training?218:190,n=training?186:152,step=half*2/n
  const pos=[],ind=[],col=[],uv=[],bank=training?null:new Float32Array((n+1)**2)
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const x=i*step-half,z=j*step-half,d=training?0:distance(x,z),weight=training?0:bankWeight(d)
    const phase=weight?bankPhase(x,z)/(2*Math.PI):0,bed=phase-Math.floor(phase)
    const y=landY(x,z,d,bed,weight)
    if(!training)bank[j*(n+1)+i]=bedrockCover(x,z)
    pos.push(x,y,z)
    uv.push((x+half)/(half*2),1-(z+half)/(half*2))
    const tint=.96+.025*rng()+.065*Math.sin(x*.065+Math.sin(z*.06))*Math.cos(z*.046)
    col.push(tint,tint,tint)
    if(!training&&i<n&&j<n){const k=j*(n+1)+i;ind.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2)}
  }
  const land=training?trainingContact():meshData(pos,ind,col,uv)
  if(!training){
    for(let i=0;i<bank.length;i++){
      const x=pos[i*3],y=pos[i*3+1],z=pos[i*3+2],normal=land.attributes.normal
      const exposure=T.MathUtils.smoothstep(y,14,54)
      const woods=T.MathUtils.smoothstep(y-roadY(x,z),2,14)
      const shade=(1-bank[i])*(woods*(.29+.20*Math.sin(x*.044+z*.027+1.1*Math.cos(z*.034)))
        +exposure*(.48+.32*normal.getX(i)-.22*normal.getZ(i)))
      land.attributes.color.setXYZ(i,col[i*3]*(1-.55*shade),col[i*3+1]*(1-.24*shade),col[i*3+2]*(1+.41*shade))
    }
    land.setAttribute('bankRock',new T.BufferAttribute(bank,1))
  }
  // Track-local metres keep paint sharp without rasterising it onto a course-sized image.
  const coordinates=new Float32Array((pos.length/3)*4)
  const closest={side:1,progress:0}
  for(let k=0;k<pos.length;k+=3){
    const x=pos[k],z=pos[k+2]
    const d=Math.sqrt(index.nearest(x,z,closest)),a=closest.progress*Math.PI*2
    coordinates.set([closest.side*d,d,Math.sin(a),Math.cos(a)],k/3*4)
  }
  if(!training)land.setAttribute('courseCoord',new T.BufferAttribute(coordinates,4))
  const grid={half,n,step,roadHalf,verge,training,coordinates,pos:new Float64Array(pos)}
  const {groundAt,stageSurfaceAt}=stageSamplers(grid)
  const objects={}, variants={}
  const facilities=training?[
    {kind:'workshop',x:-52,z:0,yaw:Math.PI/2,radius:23},
    {kind:'workshop',x:94,z:60,yaw:-Math.PI/2,radius:21},
    {kind:'depot',x:94,z:-201,yaw:Math.PI,radius:16},
  ]:[]
  if(training)for(const [t,side] of [[.23,-1],[.47,-1],[.66,1],[.84,-1]]){
    const p=pathAt(t,side*(verge+8)),v=curve.getTangentAt(t)
    if(distance(p.x,p.z)>roadHalf+6 && !paddock(p.x,p.z))facilities.push({kind:'marshal',x:p.x,z:p.z,yaw:Math.atan2(v.z*side,-v.x*side)+Math.PI,radius:5.5})
  }
  if(!training){
    const atFacility=(x,z,extra=0)=>facilities.some(f=>(f.x-x)**2+(f.z-z)**2<(f.radius+extra)**2)
    const add=(name,p,s,rot=0)=>{(objects[name]??=[]).push(new T.Matrix4().compose(p,new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),rot),new T.Vector3(...s)))}
    for(let i=0;i<4;i++){variants['pine'+i]=spruce(rng,i);variants['rock'+i]=boulder(rng)}
    variants.grass=grass(rng)
    variants.scrub=scrubGeometry()
    variants.birch0=birch(rng);variants.birch1=birch(rng)
    variants.farPine=spruce(rng,1,true);variants.farBirch=birch(rng,true)
    variants.pineSilhouette=treeSilhouette(true);variants.birchSilhouette=treeSilhouette(false)
    for(let i=0;i<2100;i++){
      const x=(rng()-.5)*335,z=(rng()-.5)*335,d=distance(x,z)
      if(paddock(x,z)||d<roadHalf+7||Math.sin(x*.06+z*.049)+Math.cos(z*.078-x*.026)<-.4)continue
      const h=4+rng()*9
      const broadleaf=Math.sin(z*.061-x*.058)+rng()*.85>.70
      const key=d>32?(broadleaf?'farBirch':'farPine'):(broadleaf?'birch'+(i%2):'pine'+(i%4))
      const yaw=rng()*6.28
      if(bedrockCover(x,z)>.35)continue
      add(key,new T.Vector3(x,groundAt(x,z)-.12,z),[h,h,h],yaw)
    }
    {
      const ridgeTrees=randomSource(9927)
      for(let i=0;i<540;i++){
        const x=(ridgeTrees()-.5)*2*(half-2),z=(ridgeTrees()-.5)*2*(half-2)
        if(Math.max(Math.abs(x),Math.abs(z))<164 || distance(x,z)<52)continue
        if(Math.sin(x*.055+z*.023)+Math.cos(z*.045)<-.18||bedrockCover(x,z)>.35)continue
        const h=5+ridgeTrees()*6
        add('farPine',new T.Vector3(x,groundAt(x,z)-.12,z),[h,h,h],ridgeTrees()*6.28)
      }
    }
    // Keep the footprint of each rock clear of both sides of tight bends, including its widest face.
    const rockRadii=Array.from({length:4},(_,i)=>{
      const verts=variants['rock'+i].attributes.position
      let r=0
      for(let j=0;j<verts.count;j++)r=Math.max(r,Math.hypot(verts.getX(j),verts.getZ(j)))
      return r
    })
    function placeRock(i,t,offset,sx,sy,sz,yaw,lift){
      const radius=rockRadii[i%4]*Math.max(sx,sz)
      const p=pathAt(t,Math.sign(offset)*Math.max(Math.abs(offset),verge+radius+.45))
      if(paddock(p.x,p.z)||atFacility(p.x,p.z,radius))return
      for(let j=0;j<steps;j++){
        const a=samples[j],b=samples[(j+1)%steps],dx=b.x-a.x,dz=b.z-a.z
        const u=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz),0,1)
        if((p.x-a.x-u*dx)**2+(p.z-a.z-u*dz)**2<(verge+radius+.18)**2)return
      }
      p.y=groundAt(p.x,p.z)+lift
      add('rock'+i%4,p,[sx,sy,sz],yaw)
    }
    for(let i=0;i<85;i++){
      const t=.105+i*.00125,offset=roadHalf+5.4+Math.sin(i*.42)*1.8+rng()*1.8,p=pathAt(t,offset),d=distance(p.x,p.z)
      if(paddock(p.x,p.z)||d<roadHalf+3.8)continue
      const scale=1.4+Math.sin(i/84*Math.PI)*2.6+rng()*.7
      placeRock(i,t,offset,scale*1.32,scale*1.16,scale*.94,.46+rng()*.5,.3)
    }
    for(let i=0;i<520;i++){
      const t=rng(),side=rng()>.5?1:-1,offset=(verge+.65+Math.pow(rng(),1.5)*26)*side,p=pathAt(t,offset),d=distance(p.x,p.z)
      if(paddock(p.x,p.z)||d<verge+.65)continue
      const size=.18+Math.pow(rng(),3)*Math.min(4.2,(d-5)*.48)
      placeRock(i,t,offset,size*1.22,size*.85,size,rng()*6.28,size*.10)
    }
    for(let i=0;i<6200;i++){
      const side=rng()>.5?1:-1,p=pathAt(rng(),side*(verge+.25+Math.pow(rng(),1.4)*15)),d=distance(p.x,p.z)
      if(paddock(p.x,p.z)||d<verge+.15||atFacility(p.x,p.z))continue
      p.y=groundAt(p.x,p.z)-.035
      const s=.31+rng()*.61,yaw=rng()*6.28
      if(bedrockCover(p.x,p.z)<.45)add('grass',p,[s,s,s],yaw)
    }
    // Low thickets collect along the foot of the exposed beds. Keep gaps
    // between clumps so the ledge and its profile stay visible from the road.
    const brushRng=randomSource(42201)
    for(let i=0;i<1500;i++){
      const x=brushRng()*224-112,z=brushRng()*246-126,d=distance(x,z)
      if(d<9||d>45||Math.cos(bankPhase(x,z)-.15)<.25)continue
      const count=2+Math.floor(brushRng()*4)
      for(let j=0;j<count;j++){
        const xx=x+(brushRng()-.5)*8,zz=z+(brushRng()-.5)*6,s=.62+brushRng()*1.35
        if(distance(xx,zz)<verge+2.8||bedrockCover(xx,zz)>.35)continue
        add('scrub',new T.Vector3(xx,groundAt(xx,zz)-.18*s,zz),[s,s*.83,s],brushRng()*6.28)
      }
    }
    // A few loose chips spill onto the outer lip of the asphalt.
    variants.chip=new T.IcosahedronGeometry(1,0)
    for(let i=0;i<2100;i++){
      const t=rng(),spread=Math.pow(rng(),.77),offset=i%11===0?-.16+spread*.18:.035+spread*1.54
      const p=pathAt(t,(roadHalf+offset)*(rng()>.5?1:-1)),s=.015+rng()*.048
      if(training&&onPitApron(p.x,p.z))continue
      p.y=groundAt(p.x,p.z)+.008;add('chip',p,[s*1.45,s*.44,s],rng()*6.28)
    }
  }
  const rails=[],posts=[],markers=[]
  const boards=[]
  if(training)for(const [apex,side] of [[.27,-1],[.62,1],[.81,-1]]){
    for(const metres of [50,25]){
      const t=apex-metres/length,p=pathAt(t,side*(verge+1.35)),v=curve.getTangentAt(t)
      if(onPitApron(p.x,p.z)||stageSurfaceAt(p.x,p.z)!=='grass')continue
      boards.push({x:p.x,y:groundAt(p.x,p.z),z:p.z,yaw:Math.atan2(-v.x,-v.z),metres})
    }
  }
  const sectors=training?[]:[[.13,.25,-1],[.30,.47,1],[.54,.63,-1],[.73,.81,1]]
  for(const [begin,end,side] of sectors){
    const count=Math.ceil((end-begin)*length/3)
    for(let i=0;i<=count;i++){
      const t=begin+(end-begin)*i/count,p=pathAt(t,side*(verge-.40))
      if(training&&onPitApron(p.x,p.z))continue
      posts.push(p.clone());if(i===count)break
      rails.push([p,pathAt(t+(end-begin)/count,side*(verge-.40))])
    }
  }
  if(!training)for(let i=0;i<Math.floor(length/14);i++)for(const side of [-1,1]){
    markers.push(pathAt(i/Math.floor(length/14),side*(verge+.15)))
  }
  // Start at the actual perimeter vertices and continue the ground past the longest view distance.
  // Monza fades beyond its city blocks. Fir Pass continues up to its outer ridge.
  const ridgePos=[],ridgeIndex=[],ridgeCol=[]
  const rim=[]
  for(let i=0;i<n;i++)rim.push(i)
  for(let j=0;j<n;j++)rim.push(j*(n+1)+n)
  for(let i=n;i>0;i--)rim.push(n*(n+1)+i)
  for(let j=n;j>0;j--)rim.push(j*(n+1))
  const grassColor=new T.Color('#84965d'),hillColor=new T.Color('#597b70'),farColor=new T.Color('#789295')
  const edgeRelief=training?[]:rim.map(k=>firMassifs(pos[k*3],pos[k*3+2]))
  const widths=training?[]:[0,6,12,20,28,38,48,60,75,92,114,140,175,220,300,465,700,960,1300]
  for(const [ring,width] of widths.entries()){
    const scale=1+width/half
    for(const [i,k] of rim.entries()){
      const x=pos[k*3]*scale,z=pos[k*3+2]*scale
      const relief=ring?firMassifs(x,z):edgeRelief[i]
      const edgeY=pos[k*3+1]
      const y=relief+T.MathUtils.lerp(edgeY-edgeRelief[i],3,T.MathUtils.smootherstep(width,0,72))
      ridgePos.push(x,y,z)
      const tone=grassColor.clone().lerp(hillColor,T.MathUtils.smoothstep(y,16,68))
        .lerp(farColor,T.MathUtils.smoothstep(width,15,132)).multiplyScalar(ring===0?col[k*3]:.97)
      ridgeCol.push(tone.r,tone.g,tone.b)
      if(training)ridgeCol.push(1-T.MathUtils.smootherstep(width,6,85))
      if(ring){
        const a=(ring-1)*rim.length+i,b=(ring-1)*rim.length+(i+1)%rim.length
        ridgeIndex.push(a,b,a+rim.length,b,b+rim.length,a+rim.length)
      }
    }
  }
  const ridges=meshData(ridgePos,ridgeIndex,training?null:ridgeCol)
  if(training)ridges.setAttribute('color',new T.Float32BufferAttribute(ridgeCol,4))
  return {grid,land,half,roadHalf,verge,length,steps,groundAt,stageSurfaceAt,training,variants,objects,rails,posts,markers,boards,facilities,ridges,pathAt}
}

