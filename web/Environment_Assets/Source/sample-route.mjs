import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import * as T from 'three'
import {countryside,alpine,sample} from '../../dist/rally-environments.js'
const tracks={sample,countryside,alpine}
const track=tracks[process.argv[2]]
const curve=new T.CatmullRomCurve3(track.points.map(([x,z])=>new T.Vector3(x,0,z)),true,'centripetal',.32)
const count=Math.ceil(curve.getLength()/1.05)
const points=Array.from({length:count},(_,i)=>{
 const p=curve.getPointAt(i/count),v=curve.getTangentAt(i/count)
 return [p.x,p.z,v.z,-v.x,track.elevation(p.x,p.z)]
})
const file=new URL('./'+track.id+'.json',import.meta.url)
fs.writeFileSync(file,JSON.stringify({id:track.id,width:track.width,length:curve.getLength(),points}))
console.log(track.id,count,curve.getLength())
