import * as THREE from 'three'

export const ROAD_PAINT_CLEARANCE = .006 // world metres; visual paint, NOT a kerb/collider

// Imported Monza paint includes reversed top triangles and a second underside.
// Keep the exact XZ outline, but render only the upper painted surface. Work in
// source-world coordinates so centimetre-scaled GLB nodes and the outer track
// scale do not turn a 6 mm clearance into a 60 cm floating stripe.
export function createStableRoadPaint(mesh, visualScale = 1) {
  const source = mesh.geometry, positions = source.attributes.position, index = source.index
  const scale = Math.max(.001, Math.abs(visualScale))
  const inverse = mesh.matrixWorld.clone().invert(), world = new THREE.Vector3()
  const point = id => new THREE.Vector3().fromBufferAttribute(positions,id).applyMatrix4(mesh.matrixWorld)
  let top = -Infinity
  for (let i=0;i<positions.count;i++) top = Math.max(top,point(i).y)
  const triangles = [], edges = new Map()
  const key = p => p.toArray().map(v => Math.round(v * 1e5)).join(',')
  const edge = (a,b) => a < b ? `${a}|${b}` : `${b}|${a}`
  for (let i=0;i<(index?.count ?? positions.count);i+=3) {
    const ids = [0,1,2].map(k => index ? index.getX(i+k) : i+k)
    const points = ids.map(point)
    if (points.some(p => top - p.y > .001 / scale)) continue
    const normal = new THREE.Vector3().crossVectors(points[1].clone().sub(points[0]),points[2].clone().sub(points[0]))
    if (normal.lengthSq()<1e-16 || Math.abs(normal.clone().normalize().y)<.9) continue
    if (normal.y<0) { [ids[1],ids[2]]=[ids[2],ids[1]]; [points[1],points[2]]=[points[2],points[1]] }
    const keys = points.map(key), boundary = [edge(keys[1],keys[2]),edge(keys[2],keys[0]),edge(keys[0],keys[1])]
    boundary.forEach(e => edges.set(e,(edges.get(e) ?? 0)+1))
    triangles.push({ids,points,boundary})
  }
  if (!triangles.length) throw new Error('Road paint has no top surface')
  const values = Object.fromEntries(Object.keys(source.attributes).filter(name => name!=='normal').map(name => [name,[]]))
  const barycentric = [], boundaryMask = []
  for (const triangle of triangles) for (let corner=0;corner<3;corner++) {
    const id=triangle.ids[corner]
    for (const [name,output] of Object.entries(values)) {
      if (name==='position') {
        world.copy(triangle.points[corner]); world.y += ROAD_PAINT_CLEARANCE / scale
        output.push(...world.applyMatrix4(inverse).toArray())
      } else {
        const attribute=source.attributes[name]
        for (let c=0;c<attribute.itemSize;c++) output.push(attribute.getComponent(id,c))
      }
    }
    barycentric.push(+(corner===0),+(corner===1),+(corner===2))
    boundaryMask.push(...triangle.boundary.map(e => +(edges.get(e)===1)))
  }
  const geometry=new THREE.BufferGeometry()
  for (const [name,output] of Object.entries(values)) geometry.setAttribute(name,new THREE.Float32BufferAttribute(output,source.attributes[name].itemSize))
  geometry.setAttribute('roadPaintBarycentric',new THREE.Float32BufferAttribute(barycentric,3))
  geometry.setAttribute('roadPaintBoundary',new THREE.Float32BufferAttribute(boundaryMask,3))
  geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere()
  const material=mesh.material.clone()
  material.side=THREE.DoubleSide
  material.forceSinglePass=true // flat paint needs no second transparent back-face draw
  material.transparent=true; material.depthTest=true; material.depthWrite=false
  // A constant depth-unit bias, not a slope bias that can reveal large patches
  // through the surrounding ground at grazing camera angles.
  material.polygonOffset=true; material.polygonOffsetFactor=0; material.polygonOffsetUnits=-2
  material.onBeforeCompile=shader => {
    shader.vertexShader='attribute vec3 roadPaintBarycentric;\nattribute vec3 roadPaintBoundary;\nvarying vec3 vPaintBarycentric;\nvarying vec3 vPaintBoundary;\n'+shader.vertexShader
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPaintBarycentric = roadPaintBarycentric;\nvPaintBoundary = roadPaintBoundary;')
    shader.fragmentShader='varying vec3 vPaintBarycentric;\nvarying vec3 vPaintBoundary;\n'+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec3 paintCoverage = clamp(vPaintBarycentric / max(fwidth(vPaintBarycentric), vec3(0.00001)), 0.0, 1.0);
paintCoverage = mix(vec3(1.0), paintCoverage, vPaintBoundary);
diffuseColor.a *= min(paintCoverage.x, min(paintCoverage.y, paintCoverage.z));`)
  }
  material.customProgramCacheKey=()=>'road-paint-edge-coverage-v187'
  return {geometry,material,renderOrder:1}
}
