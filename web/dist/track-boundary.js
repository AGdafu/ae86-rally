import * as THREE from 'three'

// Only nearby path segments can contain a zero-crossing. Index their expanded
// bounds once, avoiding a full-track distance scan for every contour grid cell.
function nearPathDistance(samples, closed, reach) {
  const cell=16,bins=new Map()
  for(let i=0;i<samples.length-(closed?0:1);i++){
    const a=samples[i],b=samples[(i+1)%samples.length]
    for(let x=Math.floor((Math.min(a.x,b.x)-reach)/cell);x<=Math.floor((Math.max(a.x,b.x)+reach)/cell);x++)
      for(let z=Math.floor((Math.min(a.z,b.z)-reach)/cell);z<=Math.floor((Math.max(a.z,b.z)+reach)/cell);z++){
        const key=x+','+z
        if(!bins.has(key))bins.set(key,[])
        bins.get(key).push([a,b])
      }
  }
  return (x,z)=>{
    let squared=Infinity
    for(const [a,b] of bins.get(Math.floor(x/cell)+','+Math.floor(z/cell))||[]){
      const dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)))
      squared=Math.min(squared,(x-a.x-t*dx)**2+(z-a.z-t*dz)**2)
    }
    return Math.sqrt(squared)
  }
}

// March the union of road, pit lane and workshop clearance. Unlike independent
// offset normals, this remains closed at tight hairpins and merges, without
// skipping individual spans or crossing the pit entrances.
export function continuousBoundary(track, distanceToPath, options={}) {
  const {step=1,roadMargin=3.8,pitMargin=3.2,includeGarage=true,minArea=18,tolerance=.10,maxChord=6}=options
  const margin=55, {minX,maxX,minZ,maxZ}=track.bounds
  const roadRadius=track.width/2+roadMargin,pitRadius=track.pitLane.width/2+pitMargin
  const roadDistance=nearPathDistance(track.surfaceSamples,true,roadRadius+step*3)
  const pitDistance=nearPathDistance(track.pitSurfaceSamples,false,pitRadius+step*3)
  const x0=Math.floor((minX-margin)/step)*step,z0=Math.floor((minZ-margin)/step)*step
  const nx=Math.ceil((maxX+margin-x0)/step), nz=Math.ceil((maxZ+margin-z0)/step)
  const field=(x,z)=>{
    const f=track.workshop,dx=x-f.origin.x,dz=z-f.origin.z
    const localX=dx*f.right.x+dz*f.right.z, localZ=dx*f.tangent.x+dz*f.tangent.z
    const qx=Math.abs(localX-1)-15,qz=Math.abs(localZ)-36
    const garage=Math.hypot(Math.max(qx,0),Math.max(qz,0))+Math.min(Math.max(qx,qz),0)
    return Math.min(roadDistance(x,z)-roadRadius,pitDistance(x,z)-pitRadius,includeGarage?garage:Infinity)
  }
  const values=Array.from({length:nz+1},(_,j)=>Float64Array.from({length:nx+1},(_,i)=>field(x0+i*step,z0+j*step)))
  const nodes=new Map(), edges=[]
  const point=(key,a,b,va,vb)=>{
    if(!nodes.has(key)) {const t=va/(va-vb);nodes.set(key,{p:new THREE.Vector3(a[0]+(b[0]-a[0])*t,0,a[1]+(b[1]-a[1])*t),links:[]})}
    return key
  }
  for(let j=0;j<nz;j++) for(let i=0;i<nx;i++) {
    const x=x0+i*step,z=z0+j*step
    const vs=[values[j][i],values[j][i+1],values[j+1][i+1],values[j+1][i]], ps=[[x,z],[x+step,z],[x+step,z+step],[x,z+step]]
    const keys=[`h${i},${j}`,`v${i+1},${j}`,`h${i},${j+1}`,`v${i},${j}`], hits=[]
    for(let e=0;e<4;e++){const k=(e+1)%4;if((vs[e]<0)!==(vs[k]<0))hits.push({e,key:point(keys[e],ps[e],ps[k],vs[e],vs[k])})}
    const connect=(a,b)=>{const n=edges.length;edges.push([a.key,b.key]);nodes.get(a.key).links.push(n);nodes.get(b.key).links.push(n)}
    if(hits.length===2)connect(hits[0],hits[1])
    if(hits.length===4){
      // Asymptotic ambiguity resolved consistently with the actual union.
      if((field(x+step/2,z+step/2)<0)===(vs[0]<0)){connect(hits[0],hits[1]);connect(hits[2],hits[3])}
      else {connect(hits[0],hits[3]);connect(hits[1],hits[2])}
    }
  }
  const used=new Set(),loops=[]
  for(let start=0;start<edges.length;start++) {
    if(used.has(start))continue
    const first=edges[start][0],loop=[],seen=new Set();let key=first
    do {
      if(seen.has(key))throw new Error('Non-manifold circuit boundary')
      seen.add(key);const node=nodes.get(key)
      if(node.links.length!==2)throw new Error('Open circuit boundary')
      loop.push(node.p)
      const next=node.links.find(e=>!used.has(e));if(next==null)break
      used.add(next);key=edges[next].find(k=>k!==key)
    }while(key!==first)
    if(key!==first)throw new Error('Boundary failed to close')
    // Remove only near-collinear intermediate vertices, preserving a short
    // maximum chord and clearance to the drivable union.
    let changed=true
    while(changed && loop.length>4){changed=false
      for(let i=loop.length-1;i>=0;i--){
        const a=loop[(i+loop.length-1)%loop.length],b=loop[i],c=loop[(i+1)%loop.length]
        if(a.distanceTo(c)>maxChord)continue
        const ac=c.clone().sub(a),t=THREE.MathUtils.clamp(b.clone().sub(a).dot(ac)/(ac.lengthSq()||1),0,1)
        if(b.distanceTo(a.clone().addScaledVector(ac,t))>tolerance)continue
        if([.25,.5,.75].some(t=>{const p=a.clone().lerp(c,t);return field(p.x,p.z)<-tolerance*2}))continue
        loop.splice(i,1);changed=true
      }
    }
    const area=Math.abs(loop.reduce((sum,a,i)=>{const b=loop[(i+1)%loop.length];return sum+a.x*b.z-b.x*a.z},0))/2
    // Narrow union slivers are not usable islands. Fencing these produced
    // isolated posts and tiny loops alongside the pit lane.
    if(area>=minArea) loops.push(loop)
  }
  const result=[]
  loops.forEach((loop,contour)=>loop.forEach((a,i)=>{
    const b=loop[(i+1)%loop.length],mid=a.clone().add(b).multiplyScalar(.5)
    result.push({position:[mid.x,.55,mid.z],rotation:Math.atan2(-(b.z-a.z),b.x-a.x),length:a.distanceTo(b)+.04,a:a.toArray(),b:b.toArray(),contour})
  }))
  return result
}

// Shared miter vertices, not individual overlapping quads: continuous painted
// edges remain joined at corners and open correctly where the pit road merges.
export function boundaryRibbon(segments,width=.16,height=.05) {
  const positions=[],indices=[]
  for(const id of new Set(segments.map(s=>s.contour))) {
    const ring=segments.filter(s=>s.contour===id),base=positions.length/3
    ring.forEach((s,i)=>{
      const p=new THREE.Vector3(...s.a),previous=new THREE.Vector3(...ring[(i+ring.length-1)%ring.length].a)
      const next=new THREE.Vector3(...s.b),u=p.clone().sub(previous).normalize(),v=next.clone().sub(p).normalize()
      const normal=new THREE.Vector3(-v.z,0,v.x)
      const miter=new THREE.Vector3(-u.z-v.z,0,u.x+v.x).normalize()
      const offset=miter.multiplyScalar(Math.min(width, width*.5/Math.max(.5,miter.dot(normal))))
      for(const sign of [-1,1])positions.push(p.x+offset.x*sign,height,p.z+offset.z*sign)
      const a=base+i*2,b=base+((i+1)%ring.length)*2
      indices.push(a,b,a+1,a+1,b,b+1)
    })
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
