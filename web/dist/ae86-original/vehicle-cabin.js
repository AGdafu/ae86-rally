import * as THREE from 'three'

// Each face is built from the sill and roof corners. Glass and painted pillars
// tile the same surface so that the panel joints stay closed at every angle.
export function createCabinGeometry(lower, upper) {
  const corners = [lower, upper].flatMap(([frontWidth, rearWidth, height, nose, tail, rearRise = 0]) => [
    new THREE.Vector3(-frontWidth, height, nose), new THREE.Vector3(frontWidth, height, nose),
    new THREE.Vector3(-rearWidth, height + rearRise, tail), new THREE.Vector3(rearWidth, height + rearRise, tail),
  ])
  const positions = [[], [], [], []]
  function quad(material, a, b, c, d) {
    for (const p of [a, b, c, a, c, d]) positions[material].push(p.x, p.y, p.z)
  }
  for (const [a, b, c, d] of [[1,0,4,5], [2,3,7,6], [0,2,6,4], [3,1,5,7]]) {
    const side = a === 0 || a === 3
    const columns = side ? [0,.09,.49,.53,.90,1] : [0,.07,.93,1]
    const rows = [0,.16,.92,1]
    function point(u, v) {
      return corners[a].clone().lerp(corners[b], u)
        .lerp(corners[d].clone().lerp(corners[c], u), v)
    }
    for (let i = 1; i < columns.length; i++) {
      for (let j = 1; j < rows.length; j++) {
        const glass = j === 2 && (i === 2 || (side && i === 4))
        const u0 = columns[i-1], u1 = columns[i], v0 = rows[j-1], v1 = rows[j]
        const rim = [point(u0,v0), point(u1,v0), point(u1,v1), point(u0,v1)]
        if (!glass) {
          quad(0, ...rim)
          continue
        }
        // A shallow rubber reveal joins the painted sill to the recessed glass.
        // Both surfaces terminate on the same four edges.
        const normal = new THREE.Vector3().crossVectors(
          rim[1].clone().sub(rim[0]), rim[3].clone().sub(rim[0]),
        ).normalize()
        const du = (u1-u0) * .014 / rim[0].distanceTo(rim[1])
        const dv = (v1-v0) * .014 / rim[0].distanceTo(rim[3])
        const pane = [point(u0+du,v0+dv), point(u1-du,v0+dv),
          point(u1-du,v1-dv), point(u0+du,v1-dv)]
        for (const vertex of pane) vertex.addScaledVector(normal, -.006)
        for (let k = 0; k < 4; k++) {
          const next = (k+1) % 4
          quad(2, rim[k], rim[next], pane[next], pane[k])
        }
        quad(1, ...pane)
      }
    }
    if (a === 2) {
      // Defroster wires and a parked blade lie on the slope of the hatch glass.
      const lift=(u,v,depth)=>{
        const p=point(u,v)
        p.y+=depth*.90;p.z+=depth*.44
        return p
      }
      for(const v of [.30,.40,.50,.60,.70,.80])
        quad(3,lift(.095,v,-.005),lift(.905,v,-.005),lift(.905,v+.003,-.005),lift(.095,v+.003,-.005))
      quad(2,lift(.56,.171,.005),lift(.573,.188,.005),lift(.386,.262,.005),lift(.377,.250,.005))
      quad(2,lift(.226,.265,.009),lift(.514,.237,.009),lift(.515,.250,.009),lift(.227,.278,.009))
    }
    if (a === 1) {
      // Mount each parked blade in the windshield's own coordinates.
      const normal = new THREE.Vector3().crossVectors(
        corners[b].clone().sub(corners[a]), corners[d].clone().sub(corners[a]),
      ).normalize()
      const onScreen = (u,v) => point(u,v).addScaledVector(normal,.008)
      for (const start of [.13,.51]) {
        quad(2,onScreen(start,.144),onScreen(start+.012,.14),onScreen(start+.183,.225),onScreen(start+.172,.232))
        quad(2,onScreen(start+.076,.202),onScreen(start+.36,.233),onScreen(start+.365,.247),onScreen(start+.080,.216))
      }
    }
  }
  const roof = [6,7,5,4].map(i=>corners[i])
  const center = roof.reduce((sum,p)=>sum.add(p),new THREE.Vector3()).multiplyScalar(.25)
  const crown = roof.map(p=>new THREE.Vector3(
    THREE.MathUtils.lerp(p.x,center.x,.053),p.y+.023,THREE.MathUtils.lerp(p.z,center.z,.043)))
  for(let i=0;i<4;i++) quad(0,roof[i],roof[(i+1)%4],crown[(i+1)%4],crown[i])
  quad(0,...crown)
  quad(0, corners[0], corners[1], corners[3], corners[2])
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions.flat(), 3))
  geometry.addGroup(0, positions[0].length / 3, 0)
  geometry.addGroup(positions[0].length / 3, positions[1].length / 3, 1)
  geometry.addGroup((positions[0].length + positions[1].length) / 3, positions[2].length / 3, 2)
  geometry.addGroup((positions[0].length+positions[1].length+positions[2].length)/3,positions[3].length/3,3)
  const glassColors=[]
  for(let material=0;material<positions.length;material++){
    const pos=positions[material]
    for(let i=0;i<pos.length;i+=3){
      const t=THREE.MathUtils.clamp((pos[i+1]-.87)*1.95,0,1)
      if(material===1)glassColors.push(.031+t*.043,.056+t*.065,.073+t*.078)
      else glassColors.push(1,1,1)
    }
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(glassColors,3))
  geometry.computeVertexNormals()
  return geometry
}
