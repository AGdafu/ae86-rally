import {build} from 'vite'
import react from '@vitejs/plugin-react'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
const repo=process.argv[2],probe=readFileSync(new URL('./capture-courses.txt',import.meta.url),'utf8')
await build({configFile:false,root:resolve(repo,'dist'),base:'./',plugins:[{name:'read-course',enforce:'pre',transform(s,id){
 if(!id.endsWith('/rally.jsx'))return
 s=s.replace(/\r\n/g,'\n')
 return "import {useRapier} from '@react-three/rapier'\nimport {driveTestLap} from '../scripts/track-test-driver.js'\n"+s.replace('function RallyCar(',probe+'\nfunction RallyCar(').replace('  const body = useRef()', '  const worldInfo=useRapier()\n  const body = useRef()').replace('    const pos = rigid.translation()\n    const rot = rigid.rotation()', '    if(active) sampleCourse(worldInfo, rigid, track, driveConfig, controls.current, delta)\n    const pos = rigid.translation()\n    const rot = rigid.rotation()')
}},react()],build:{outDir:resolve(import.meta.dirname,'../Measurements/course-capture'),emptyOutDir:false,rollupOptions:{input:resolve(repo,'dist/index.html')}}})
