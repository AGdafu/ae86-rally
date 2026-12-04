import * as THREE from 'three'
import { continuousBoundary } from './track-boundary.js'

// Hand-authored training adaptation of the confirmed Shanghai outline.
// Source reference: formula1.com/en/racing/2025/china (not an official replica).
// The western end of T13–14 is brought inward; corner order is unchanged.
const outline = [
  [384, 300], [408, 233], [432, 166], [447, 132],
  [464, 116, 1], [487, 113], [512, 123], [526, 141, 2],
  [524, 163], [511, 179], [494, 183, 3], [480, 167],
  [466, 162], [455, 175], [461, 194], [482, 211, 4],
  [528, 201], [580, 190], [630, 188, 5], [683, 197],
  [725, 203], [747, 214], [754, 229, 6], [744, 246], [704, 252],
  [655, 249], [602, 240], [574, 245], [551, 263, 7],
  [537, 282], [537, 308], [552, 338], [568, 369],
  [566, 391, 8], [548, 410], [521, 415], [491, 410],
  [476, 421, 9], [480, 443], [493, 461, 10],
  [537, 468], [599, 469], [662, 470], [710, 470, 11],
  [724, 461], [723, 443], [734, 434, 12], [751, 435],
  [765, 439], [779, 457], [781, 477, 13], [771, 500],
  [750, 531], [727, 540], [620, 540], [500, 540], [390, 540],
  [288, 540], [272, 537], [266, 525, 14], [270, 513], [284, 505, 15], [304, 499],
  [319, 488, 16], [340, 427], [363, 360],
]
const scale = .60
const smoothOutline = (points) => {
  let result = points.map(([x,z]) => [x,z])
  for (let pass = 0; pass < 2; pass++) result = result.flatMap((a,i) => {
    const b = result[(i+1)%result.length]
    return [[a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25], [a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75]]
  })
  // Keep the finish on the middle of the original main straight.
  return result
}
export const SHANGHAI_TURNS = outline.filter(p => p[2]).map(([x, z, number]) => ({
  number, x: (x - 510) * scale, z: (z - 316) * scale,
}))
export const SHANGHAI_CONFIG = {
  id: 'shanghai_training', name: '上海训练赛道', subtitle: 'SHANGHAI · TRAINING',
  recordId: 'shanghai_training_v171_1420',
  region: '上海布局改编 · 本地试玩', difficulty: '技术型',
  description: '保留上海整体轮廓与弯道顺序，压缩后直道。AE86 常规驾驶目标约一分钟；本地试跑校准版。',
  visual: 'shanghai_training', width: 10, worldHalfSize: 340,
  worldCenter: [0, 0], groundColor: '#91a565', environmentControls: true,
  finishT: 0, spawnDistance: 10, arcLengthDivisions: 4000,
  checkpointTs: [.12, .26, .40, .54, .68, .82, .94], obstacleTs: [],
  gravel: { x: 0, z: 0, radiusX: 1, radiusZ: 1 }, gravelZones: [],
  pitLane: { entryT: .945, exitT: .045, offset: 22, width: 9 },
  points: smoothOutline(outline).map(([x, z]) => [(x - 510) * scale, (z - 316) * scale]),
}

export function shanghaiCurve() {
  const curve = new THREE.CatmullRomCurve3(SHANGHAI_CONFIG.points.map(([x,z]) => new THREE.Vector3(x,0,z)), true, 'centripetal', .32)
  curve.arcLengthDivisions = SHANGHAI_CONFIG.arcLengthDivisions
  curve.updateArcLengths()
  return curve
}

export function workshopFrame(pitCurve) {
  const tangent=pitCurve.getTangentAt(.5).normalize()
  const right=new THREE.Vector3(tangent.z,0,-tangent.x)
  return {origin:pitCurve.getPointAt(.5).addScaledVector(right,11), tangent, right, yaw:Math.atan2(-right.z,right.x)}
}

export function insideWorkshop(x,z,frame) {
  if(!frame) return false
  const dx=x-frame.origin.x,dz=z-frame.origin.z
  const localX=dx*frame.right.x+dz*frame.right.z
  const localZ=dx*frame.tangent.x+dz*frame.tangent.z
  return localX>-10 && localX<10.5 && Math.abs(localZ)<32
}

export const timingProgress = (raw, checkpoint, running) => running && checkpoint === 0 && raw > .95 ? 0 : raw

export function ribbon(curve, inner, outer, height, closed = true, step = 2) {
  const segments = Math.ceil(curve.getLength() / step)
  const vertices = [], indices = []
  for (let i = 0; i <= segments; i++) {
    const t = closed && i === segments ? 0 : i / segments, p = curve.getPointAt(t), tangent = curve.getTangentAt(t)
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
    for (const offset of [inner, outer]) vertices.push(p.x + normal.x * offset, height, p.z + normal.z * offset)
    if (i < segments) { const n = i * 2; indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3) }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function distanceToPath(x, z, samples, closed = true) {
  let squared = Infinity
  for (let i = 0; i < samples.length - (closed ? 0 : 1); i++) {
    const a = samples[i], b = samples[(i + 1) % samples.length]
    const dx = b.x - a.x, dz = b.z - a.z
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    squared = Math.min(squared, (x - a.x - t * dx) ** 2 + (z - a.z - t * dz) ** 2)
  }
  return Math.sqrt(squared)
}

export function shanghaiBarriers(track) {
  return continuousBoundary(track,distanceToPath)
}

// Kerbs follow the same sampled curve as the road. Independent tangent-aligned
// boxes left wedge-shaped gaps (and overlapped each other) at tight corners.
export function shanghaiKerbs(track) {
  const count=Math.ceil(track.curve.getLength()),positions=[],colors=[],indices=[]
  const samples=Array.from({length:count},(_,i)=>{
    const t=i/count,p=track.curve.getPointAt(t),d=track.curve.getTangentAt(t)
    const curvature=track.curve.getTangentAt((t-.003+1)%1).angleTo(track.curve.getTangentAt((t+.003)%1))
    return {p,n:new THREE.Vector3(-d.z,0,d.x),active:curvature>.05}
  })
  const active=samples.map((_,i)=>[-2,-1,0,1,2].some(j=>samples[(i+j+count)%count].active))
  const runs=[]
  for(const side of [-1,1])for(let i=0;i<count;i++){
    const j=(i+1)%count
    if(!active[i])continue
    const quad=[]
    for(const index of [i,j])for(const offset of [track.width/2+.15,track.width/2+1]){
      const s=samples[index],p=s.p.clone().addScaledVector(s.n,offset*side)
      p.y=.06;quad.push(p)
    }
    if(quad.some(p=>distanceToPath(p.x,p.z,track.surfaceSamples)<track.width/2+.05 ||
      distanceToPath(p.x,p.z,track.pitSurfaceSamples,false)<track.pitLane.width/2+.1))continue
    const base=positions.length/3,color=new THREE.Color(Math.floor(i/2)%2?'#eee9df':'#b44135')
    for(const p of quad){positions.push(p.x,p.y,p.z);colors.push(color.r,color.g,color.b)}
    if(side===1)indices.push(base,base+1,base+2,base+2,base+1,base+3)
    else indices.push(base,base+2,base+1,base+2,base+3,base+1)
    runs.push({side,index:i,base})
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices);geometry.computeVertexNormals()
  geometry.userData.runs=runs
  return geometry
}
