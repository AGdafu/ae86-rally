import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
import {Scene,Mesh,Matrix4} from 'three'
export async function capture(track) {
 const original=window.routeStudy.view.scene
 original.updateMatrixWorld(true)
 const snapshot=new Scene()
 const ghost=original.children.findIndex(o=>o.name==='LapGhost')
 if(ghost<0)throw Error('Cannot identify course layer')
 const inst=new Matrix4(),world=new Matrix4()
 const bakedStage=track==='countryside'||track==='alpine_snow'
 let count=0
 for(const root of original.children.slice(0,ghost)){
  // Those two tracks already have full authored GLBs, including far-away fields.
  if(bakedStage&&root.name!=='CourseBarrels')continue
  root.traverse(o=>{
   if(!o.isMesh||[].concat(o.material).some(m=>m.isShaderMaterial))return
   const n=o.isInstancedMesh?o.count:1
   for(let i=0;i<n;i++){
    const m=new Mesh(o.geometry,o.material)
    m.name=o.name||o.geometry.name||o.geometry.type
    if(o.isInstancedMesh){o.getMatrixAt(i,inst);world.multiplyMatrices(o.matrixWorld,inst)}else world.copy(o.matrixWorld)
    world.decompose(m.position,m.quaternion,m.scale)
    snapshot.add(m);count++
   }
  })
 }
 const data=await new GLTFExporter().parseAsync(snapshot,{binary:true,onlyVisible:false})
 const bytes=new Uint8Array(data),parts=[]
 for(let i=0;i<bytes.length;i+=32766)parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+32766))))
 return {count,encoded:parts.join('')}
}