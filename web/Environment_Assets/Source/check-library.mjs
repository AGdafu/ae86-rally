import fs from 'node:fs/promises'
import path from 'node:path'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {Box3} from 'three'
const root=new URL('../',import.meta.url),loader=new GLTFLoader();let count=0
for(const dir of await fs.readdir(root,{withFileTypes:true})){
  if(!dir.isDirectory())continue
  for(const file of await fs.readdir(new URL(dir.name+'/',root))){
    if(!file.endsWith('.glb'))continue
    const data=await fs.readFile(new URL(dir.name+'/'+file,root))
    const {scene}=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
    const bbox=new Box3().setFromObject(scene)
    if(!Number.isFinite(bbox.max.y)||bbox.max.y<=bbox.min.y)throw Error(file)
    count++
  }
}
console.log('Three.js GLTFLoader imported',count,'shared GLBs')
