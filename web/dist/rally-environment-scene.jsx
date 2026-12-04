import React,{useEffect,useLayoutEffect,useMemo,useRef} from 'react'
import {useFrame,useLoader} from '@react-three/fiber'
import {RigidBody,TrimeshCollider} from '@react-three/rapier'
import {TriMeshFlags} from '@dimforge/rapier3d-compat'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {partitionTerrain} from './render-performance.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const assets=import.meta.glob('./assets/stages/*.glb',{eager:true,query:'?url',import:'default'})
const metadata=import.meta.glob('./assets/stages/*.json',{eager:true,import:'default'})
export function preloadEnvironmentStage(id) {
  const key = './assets/stages/' + id
  if (assets[key + '.glb']) useLoader.preload(GLTFLoader, [assets[key + '.glb'], assets[key + '-collision.glb']])
}
function GlacialLake({geometry}){
  const time=useMemo(()=>({value:0}),[])
  const material=useMemo(()=>{
    const mat=new T.MeshStandardMaterial({roughness:.54,metalness:.035,polygonOffset:true,polygonOffsetFactor:-1})
    mat.onBeforeCompile=shader=>{
      shader.uniforms.flowTime=time
      shader.vertexShader='varying vec2 lakeXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlakeXZ=position.xz;')
      shader.fragmentShader='varying vec2 lakeXZ; uniform float flowTime;\n'+shader.fragmentShader
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
        vec2 p=lakeXZ-vec2(-36.,45.);
        vec2 s=vec2(dot(p,vec2(.60,.80)),dot(p,vec2(-.80,.60)));
        float across=s.y+4.5*sin(s.x*.075)+1.35*sin(s.x*.23);
        float current=1.-smoothstep(2.,18.,abs(across));
        float u=s.x-flowTime*.50;
        float ripple=sin(u*2.10+.65*sin(s.y*.95)+s.y*.33);
        float wave=sin(u*1.16-s.y*.67+.9*sin(s.y*.47+u*.23));
        float reach=length(p/vec2(33.,34.));
        float cracks=min(abs(sin(p.x*.42+p.y*.16+.22*sin(p.y*.71))),abs(sin(p.y*.32-p.x*.14+.31*sin(p.x*.46))));
        float iceLine=(1.-smoothstep(.012,.04,cracks))*smoothstep(.25,.85,sin(p.x*.20+p.y*.38));
        vec3 ice=mix(vec3(.19,.42,.49),vec3(.37,.57,.61),smoothstep(.22,1.,reach));
        ice+=iceLine*.043;
        float underIce=.008*wave+.004*ripple;
        diffuseColor.rgb=ice+current*(vec3(-.019,-.025,-.021)+underIce);
      `)
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        normal=normalize(normal+mat3(viewMatrix)*vec3(.006*ripple*current,0.,.008*wave*current));
      `)
    }
    return mat
  },[time])
  useFrame((_,dt)=>{time.value+=Math.min(dt,.1)})
  useEffect(()=>()=>material.dispose(),[material])
  return <mesh geometry={geometry} material={material} receiveShadow/>
}
function SnowFlurries(){
  const ref=useRef()
  const points=useMemo(()=>{
    let seed=1361
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    const xyz=Float32Array.from({length:540*3},()=>rand())
    for(let i=0;i<xyz.length;i+=3){xyz[i]=(xyz[i]-.5)*47;xyz[i+1]=(xyz[i+1]-.5)*25;xyz[i+2]=(xyz[i+2]-.5)*47}
    return xyz
  },[])
  useFrame(({camera},dt)=>{
    const p=ref.current;p.position.copy(camera.position)
    for(let i=0;i<points.length;i+=3){
      points[i]+=dt*.49;if(points[i]>23.5)points[i]-=47
      points[i+1]-=dt*(1.65+(i%7)*.11);if(points[i+1]<-12.5)points[i+1]+=25
    }
    p.geometry.attributes.position.needsUpdate=true
  })
  return <points ref={ref} frustumCulled={false}><bufferGeometry><bufferAttribute attach="attributes-position" args={[points,3]}/></bufferGeometry><pointsMaterial color="#f4f9fe" size={.045} transparent opacity={.78} depthWrite={false}/></points>
}
// Crossed profiles preserve the silhouette of distant stalks from every heading.
function distantCompactWheat(tipHeight, individualSeeds=false){
  const vertices=[],colors=[]
  for(const angle of [0,Math.PI/2]){
    function face(points,hex){
      const c=new T.Color(hex)
      for(const [x,y] of points){
        vertices.push(.0187*y/.67+x*Math.cos(angle),y,.021*y/.67+x*Math.sin(angle))
        colors.push(c.r,c.g,c.b)
      }
    }
    face([[-.008,0],[.008,0],[0,.69]],'#bf9c45')
    face([[.005,.33],[-.17,.39],[-.078,.43]],'#b39a4e')
    face([[.012,.48],[.19,.55],[.098,.59]],'#c1a652')
    // Coordinates are fractions of the head length. Match the close mesh at both ends.
    const length=tipHeight-.67
    function grainFace(points,color){
      const c=new T.Color(color)
      for(const [side,t] of points){
        const lateral=side*length
        vertices.push(.0187+.028*t+lateral*Math.cos(angle),.67+t*length,.021+.018*t+lateral*Math.sin(angle))
        colors.push(c.r,c.g,c.b)
      }
    }
    // The seed head is only a few pixels tall at this LOD. Two facets keep
    // its pointed outline and light/dark sides without modelling each seed.
    if (individualSeeds) {
      grainFace([[-.025,0],[.025,0],[0,1]],'#c49438')
      for (let i=0; i<6; i++) {
        const t=i*.115, side=i%2 ? 1 : -1
        const shoulder=[side*.16,t+.15], tip=[side*.15,t+.31]
        grainFace([[0,t],shoulder,tip],side<0?'#bf8a30':'#d6a644')
        grainFace([[0,t],tip,[0,t+.245]],side<0?'#e5ba58':'#f1ca6d')
      }
      grainFace([[-.042,.8],[.041,.8],[0,1]],'#e7be60')
      continue
    }
    grainFace([[0,0],[-.145,.43],[0,1]],'#c49438')
    grainFace([[0,0],[0,1],[.145,.55]],'#e5ba58')
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  return geometry
}
export function EnvironmentStage({track,lowPower=false,wetRoad=0,flurries=true}){
  const key='./assets/stages/'+track.id
  const [art,collision]=useLoader(GLTFLoader,[assets[key+'.glb'],assets[key+'-collision.glb']])
  const land=collision.scene.getObjectByName('Terrain').geometry
  const solids=collision.scene.getObjectByName('Solids').geometry
  const snow=track.id==='alpine_snow'
  const roadMaterial=useMemo(()=>art.scene.getObjectByName('Road')?.material.clone(),[art])
  useLayoutEffect(()=>{
    if (!roadMaterial) return
    const dry=art.scene.getObjectByName('Road').material
    roadMaterial.color.copy(dry.color).multiplyScalar(1-wetRoad)
    if (dry.roughness !== undefined) roadMaterial.roughness=dry.roughness*(1-1.5*wetRoad)
  },[art,roadMaterial,wetRoad])
  useEffect(()=>()=>roadMaterial?.dispose(),[roadMaterial])
  const sceneryRoot = useRef()
  const activeWheat = useRef([])
  const compactFields = useRef(null)
  const wheatWind = useMemo(()=>({value:new T.Vector2()}),[])
  const sway = track.id==='countryside' && !lowPower && !matchMedia('(prefers-reduced-motion: reduce)').matches && new URLSearchParams(location.search).get('wheatMotion')==='on'
  // Wait for the scene to mount. Suspense can discard and retry a render
  // while a sibling car model is loading.
  useLayoutEffect(()=>{
    const group = new T.Group(), cells = new Map(), wheatTiles = [], ownedGeometries = []
    const fieldRegions=new Map()
    let distantWheat, roadsideWheat, distantMaterial, fieldModes, tileCount=0
    let wheatMaterial
    for (const mesh of art.scene.children) {
      if (mesh.name === 'GlacialWater') continue
      if (mesh.name === 'Terrain') {
        for (const geometry of partitionTerrain(mesh.geometry)) {
          const patch = mesh.clone(false)
          patch.geometry = geometry
          patch.receiveShadow = true
          patch.updateMatrix()
          patch.matrixAutoUpdate = false
          group.add(patch)
          ownedGeometries.push(geometry)
        }
        continue
      }
      if(mesh.isInstancedMesh && mesh.name.startsWith('WheatFieldA_')){
        if(!distantWheat){
          mesh.geometry.computeBoundingBox()
          distantWheat=distantCompactWheat(mesh.geometry.boundingBox.max.y)
          roadsideWheat=distantCompactWheat(mesh.geometry.boundingBox.max.y,true)
          ownedGeometries.push(distantWheat,roadsideWheat)
        }
        const tile=mesh.clone()
        tile.computeBoundingSphere()
        const {x,z}=tile.boundingSphere.center
        const key=Math.floor(x/36)+','+Math.floor(z/36)
        if(!fieldRegions.has(key))fieldRegions.set(key,{tiles:[],capacity:0})
        const region=fieldRegions.get(key)
        tile.userData.warmLods=[mesh.geometry,roadsideWheat]
        region.tiles.push({tile,slot:tileCount++,sparse:Math.ceil(tile.count/3)})
        region.capacity+=tile.count
        tile.visible=false
        tile.userData.warmInstanceBuffer=true
        tile.receiveShadow=false
        tile.matrixAutoUpdate=false
        group.add(tile)
        continue
      }
      const wheat = mesh.name.startsWith('Wheat_')
      const surface = /^(Terrain|Road|Shoulder)/.test(mesh.name)
      const compactWheat = mesh.name.startsWith('CompactWheatA')
      const caster = !surface && !compactWheat && !/^(Wheat_|Grass|Flowers|SnowDrift|AlpineSummits)/.test(mesh.name)
      // Cluster solid field scenery by position and shadow behaviour so a hedge,
      // tree and barn in one visible cell can share a draw with the same palette.
      const fieldProp = track.id === 'countryside' && !surface && !wheat && !compactWheat
      let x = mesh.position.x, z = mesh.position.z
      if (wheat) {
        mesh.geometry.computeBoundingSphere()
        x = mesh.geometry.boundingSphere.center.x
        z = mesh.geometry.boundingSphere.center.z
      }
      const size = fieldProp ? 88 : wheat ? 48 : snow ? 128 : 104
      const kind = wheat ? 'wheat' : fieldProp ? 'props' : mesh.geometry.uuid
      const region = Math.floor(x / size) + '/' + Math.floor(z / size)
      const key = [kind, mesh.material.uuid, caster, region].join('/')
      if (!cells.has(key)) cells.set(key, { items: [], wheat, fieldProp, caster })
      cells.get(key).items.push(mesh)
    }
    for (const {items, wheat, fieldProp, caster} of cells.values()) {
      const first = items[0]
      let mesh
      if (wheat) {
        if (!wheatMaterial) {
          wheatMaterial = first.material.clone()
          wheatMaterial.customProgramCacheKey=()=>sway?'wheat-sway':'wheat-static'
          wheatMaterial.onBeforeCompile = shader => {
            if(sway){
              shader.uniforms.wheatWind=wheatWind
              shader.vertexShader='attribute float wheatBend; uniform vec2 wheatWind;\n'+shader.vertexShader
            }
            shader.vertexShader = 'attribute float wheatBladeHeight;\n' + shader.vertexShader
            shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
              float bladeDistance=distance(position.xz,cameraPosition.xz);
              transformed.y -= wheatBladeHeight * smoothstep(50.0,70.0,bladeDistance);
              ${sway?`float bend=wheatBend*(wheatWind.x+wheatBend*wheatWind.y)*wheatBladeHeight*wheatBladeHeight;
              transformed.xz+=vec2(.86,.50)*bend*(1.-smoothstep(12.,28.,bladeDistance));`:''}`)
          }
        }
        // The field GLB stores stalk vertices in world coordinates. Keep one
        // complete stalk per clump at distance and fade the others into the crop.
        const g = mergeGeometries(items.map(item => item.geometry))
        const src = g.index.array, ordered = new src.constructor(src.length)
        const heights = new Float32Array(g.attributes.position.count)
        const bends = sway ? new Int8Array(heights.length) : null
        let seed = (src.length ^ 0x5794ac1) >>> 0
        const distantIndexCount = Math.ceil(src.length / 36) * 12
        let baseIndex = 0, detailIndex = distantIndexCount
        for (let i = 0; i < src.length; i += 36) {
          const end = Math.min(i + 36, src.length)
          ordered.set(src.subarray(i, i + 12), baseIndex)
          baseIndex += 12
          ordered.set(src.subarray(i + 12, end), detailIndex)
          detailIndex += end - i - 12
          for (let stalk = i + 12; stalk < end; stalk += 12) {
            const baseY = g.attributes.position.getY(src[stalk])
            seed=(Math.imul(seed,1664525)+1013904223)>>>0
            const weight=seed<0x40000000 ? (seed&1?1:-1)*(72+(seed>>>12)%56) : 0
            for (let j = stalk; j < stalk + 12; j++) {
              const v = src[j]
              heights[v] = g.attributes.position.getY(v) - baseY
              if(bends)bends[v]=weight
            }
          }
        }
        g.setIndex(new T.BufferAttribute(ordered, 1))
        g.setAttribute('wheatBladeHeight', new T.BufferAttribute(heights, 1))
        if(bends)g.setAttribute('wheatBend',new T.BufferAttribute(bends,1,true))
        g.computeBoundingSphere()
        wheatTiles.push({geometry:g,distantIndexCount})
        ownedGeometries.push(g)
        mesh = new T.Mesh(g, wheatMaterial)
      } else if (fieldProp && items.length > 1) {
        const pieces = items.map(item => item.geometry.clone().applyMatrix4(item.matrix))
        const geometry = mergeGeometries(pieces)
        pieces.forEach(piece => piece.dispose())
        geometry.computeBoundingSphere()
        ownedGeometries.push(geometry)
        mesh = new T.Mesh(geometry, first.material)
        // Reuse these vertices for both passes. Only the sunlight silhouette
        // uses the baked foliage indices, leaving the visible canopy intact.
        if (caster && items.some(item => item.geometry.userData.shadowIndices)) {
          const full = geometry.index.array
          const count = items.reduce((sum, item) => sum + (item.geometry.userData.shadowIndices || item.geometry.index.array).length, 0)
          const indices = new full.constructor(full.length + count)
          indices.set(full)
          let at = full.length, base = 0
          for (const item of items) {
            const g = item.geometry
            for (const index of g.userData.shadowIndices || g.index.array) indices[at++] = base + index
            base += g.attributes.position.count
          }
          geometry.setIndex(new T.BufferAttribute(indices, 1))
          geometry.setDrawRange(0, full.length)
          mesh.onBeforeShadow = () => geometry.setDrawRange(full.length, count)
          mesh.onAfterShadow = () => geometry.setDrawRange(0, full.length)
        }
      } else if (items.length > 1) {
        mesh = new T.InstancedMesh(first.geometry, first.material, items.length)
        items.forEach((item, i) => mesh.setMatrixAt(i, item.matrix))
        mesh.computeBoundingSphere()
      } else mesh = first.clone()
      if (first.name==='Road' && roadMaterial) mesh.material=roadMaterial
      mesh.castShadow = caster
      mesh.receiveShadow = first.name !== 'AlpineSummits'
      mesh.updateMatrix()
      mesh.matrixAutoUpdate = false
      group.add(mesh)
    }
    if(tileCount){
      // Each tile selects close geometry (0), sparse stalks (1), or full density (2).
      // Pass this small table as uniforms so LOD changes never rewrite an in-flight texture.
      const vectors=Math.ceil(tileCount/4)
      fieldModes=new Float32Array(vectors*4).fill(1)
      distantMaterial=fieldRegions.values().next().value.tiles[0].tile.material.clone()
      distantMaterial.customProgramCacheKey=()=>`field-density-${vectors}`
      distantMaterial.onBeforeCompile=shader=>{
        shader.uniforms.fieldModes={value:fieldModes}
        shader.vertexShader=`attribute float fieldSlot; uniform vec4 fieldModes[${vectors}];\n`+shader.vertexShader.replace('#include <begin_vertex>',`
          int tile=int(fieldSlot);
          if(fieldModes[tile / 4][tile % 4] < fract(fieldSlot)*2.0){
            gl_Position=vec4(2.,2.,2.,1.);
            return;
          }
          #include <begin_vertex>`)
      }
    }
    for(const region of fieldRegions.values()){
      const tiles=region.tiles
      const geometry=distantWheat.clone()
      ownedGeometries.push(geometry)
      const slots=new Float32Array(region.capacity)
      geometry.setAttribute('fieldSlot',new T.InstancedBufferAttribute(slots,1))
      const field=new T.InstancedMesh(geometry,distantMaterial,region.capacity)
      field.boundingSphere=new T.Sphere()
      // A single immutable buffer supports both densities. Its prefix contains
      // the same sparse stalks as the individual tiles.
      region.sparse=tiles.reduce((sum,entry)=>sum+entry.sparse,0)
      let first=0,rest=region.sparse
      for(const {tile,slot,sparse} of tiles){
        const total=tile.count
        const source=tile.instanceMatrix.array
        // The integer identifies the tile; the fraction tests the density threshold.
        slots.fill(slot+.25,first,first+sparse)
        slots.fill(slot+.75,rest,rest+total-sparse)
        field.instanceMatrix.array.set(source.subarray(0,sparse*16),first*16)
        field.instanceMatrix.array.set(source.subarray(sparse*16,total*16),rest*16)
        first+=sparse
        rest+=total-sparse
        field.boundingSphere.union(tile.boundingSphere)
      }
      field.matrixAutoUpdate=false
      field.count=region.sparse
      group.add(field)
      region.field=field
    }
    const root = sceneryRoot.current
    root.add(group)
    activeWheat.current = wheatTiles
    compactFields.current = tileCount?{regions:[...fieldRegions.values()],fieldModes}:null
    return () => {
      root.remove(group)
      activeWheat.current = []
      compactFields.current = null
      group.children.forEach(mesh => { if (mesh.isInstancedMesh || mesh.isBatchedMesh) mesh.dispose() })
      ownedGeometries.forEach(geometry => geometry.dispose())
      wheatMaterial?.dispose()
      distantMaterial?.dispose()
    }
  },[art,snow,track.id,sway,wheatWind,roadMaterial])
  useFrame(({camera,clock})=>{
    const fields=compactFields.current
    if(fields){
      const modes=fields.fieldModes
      for(const {field,tiles,capacity,sparse} of fields.regions){
        let maxMode=0
        for(const {tile,slot} of tiles){
          const d=tile.boundingSphere.center.distanceToSquared(camera.position)
          if(d<100)tile.visible=true
          else if(d>144)tile.visible=false
          if (tile.visible) {
            // Preserve the sculpted seed heads at inspection distance. Roadside
            // tiles retain every stalk and use a faceted head at driving distance.
            if (d<25) tile.geometry=tile.userData.warmLods[0]
            else if (d>36) tile.geometry=tile.userData.warmLods[1]
          }
          const mode=tile.visible?0:d>70*70?1:2
          maxMode=Math.max(maxMode,mode)
          modes[slot]=mode
        }
        field.visible=maxMode>0
        field.count=maxMode===2?capacity:sparse
      }
    }
    if(sway){
      const t=clock.elapsedTime
      wheatWind.value.set(.026*Math.sin(t*1.63),.014*Math.sin(t*2.17+.9))
    }
    for (const {geometry,distantIndexCount} of activeWheat.current) {
      const {radius, center} = geometry.boundingSphere
      const dx = camera.position.x - center.x, dz = camera.position.z - center.z
      const far = dx * dx + dz * dz > (radius + 71) ** 2
      geometry.setDrawRange(0, far ? distantIndexCount : geometry.index.count)
    }
  })
  useLayoutEffect(()=>{
    const axis=metadata[key+'.json'].axis,n=axis.length,heights=land.attributes.position
    function cell(x){
      let lo=0,hi=n-1
      while(hi-lo>1){const i=(lo+hi)>>1;if(axis[i]<=x)lo=i;else hi=i}
      return lo
    }
    track.groundAt=(x,z)=>{
      const i=cell(x),j=cell(z),k=j*n+i
      const u=(x-axis[i])/(axis[i+1]-axis[i]),v=(z-axis[j])/(axis[j+1]-axis[j])
      const a=heights.getY(k),b=heights.getY(k+1),c=heights.getY(k+n)
      return u+v<=1?a+(b-a)*u+(c-a)*v:b*(1-v)+c*(1-u)+heights.getY(k+n+1)*(u+v-1)
    }
    if(snow){
      const closest={progress:0}
      track.stageSurfaceAt=(x,z)=>{
        const best=track.distanceIndex.nearest(x,z,closest),progress=closest.progress
        if(best>(track.width/2)**2)return 'grass'
        if(progress<=.318||progress>=.96)return 'asphalt'
        return progress>=.673?'ice':'gravel'
      }
    }
    return ()=>{delete track.groundAt;delete track.stageSurfaceAt}
  },[track,key,land,snow])
  return <><group ref={sceneryRoot} dispose={null}/>{snow&&<><GlacialLake geometry={art.scene.getObjectByName('GlacialWater').geometry}/>{flurries&&<SnowFlurries/>}</>}
    <RigidBody type="fixed" colliders={false}>
      <TrimeshCollider args={[land.attributes.position.array,land.index.array,TriMeshFlags.FIX_INTERNAL_EDGES]} friction={.08}/>
      <TrimeshCollider args={[solids.attributes.position.array,solids.index.array]} friction={.65}/>
    </RigidBody>
  </>
}
