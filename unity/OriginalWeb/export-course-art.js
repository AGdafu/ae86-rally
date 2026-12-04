import {build} from 'vite'
import {resolve} from 'node:path'
await build({configFile:false,build:{target:'esnext',outDir:resolve('../Measurements/scene-exporter'),lib:{entry:resolve('course-art-entry.js'),name:'CourseArt',formats:['iife'],fileName:()=> 'exporter.js'}}})
