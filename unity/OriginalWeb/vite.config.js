import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {resolve} from 'node:path'
import {existsSync} from 'node:fs'
const unityBuild=resolve(import.meta.dirname,'../WebFirPassPhysics/Build')
const physicsAssets=existsSync(unityBuild) ? unityBuild : resolve(import.meta.dirname,'../WebGridTest/Physics/Build')
export default defineConfig({
 root:'dist',publicDir:false,base:'./',plugins:[react()],
 resolve:{alias:{'@physics-build':physicsAssets,'@react-three/rapier':resolve(import.meta.dirname,'dist/unity-physics.jsx')}},
 build:{target:'esnext',outDir:'../../WebGridTest',emptyOutDir:false}
})