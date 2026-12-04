import {engine} from './engine.js'
import {createDrive} from './handling.js'
const el=id=>document.getElementById(id)
const codes={KeyW:'forward',KeyS:'back',KeyA:'left',KeyD:'right',ArrowUp:'forward',ArrowDown:'back',ArrowLeft:'left',ArrowRight:'right',Space:'drift',ShiftLeft:'boost',ShiftRight:'boost'}
const held=new Map(),input={forward:false,back:false,left:false,right:false,boost:false,drift:false,backPulse:0,upshiftPulse:0,downshiftPulse:0,gearLockPulse:0,headlightsPulse:0}
let resetting=false,ready=false
function key(id,code,down){
 const action=codes[code];if(!action)return
 const was=input.back
 if(down)held.set(id,action);else held.delete(id)
 input[action]=[...held.values()].includes(action)
 if(!was && input.back)input.backPulse++
}
function release(){
 held.clear();for(const a of Object.values(codes))input[a]=false
}
function restart(){release();resetting=true;el('view').focus()}
for(const event of ['keydown','keyup'])window.addEventListener(event,e=>{
 if(!ready||e.ctrlKey||e.metaKey||e.altKey)return
 if(e.target.closest?.('button,a') && ['Space','Enter'].includes(e.code))return
 if(e.code==='KeyR'){if(event==='keydown'&&!e.repeat)restart();return}
 if(!codes[e.code])return
 e.preventDefault();key(e.code,e.code,event==='keydown')
},true)
window.addEventListener('blur',release)
document.addEventListener('visibilitychange',()=>{if(document.hidden)release()})
for(const b of document.querySelectorAll('[data-key]')){
 b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);key(e.pointerId,b.dataset.key,true)}
 b.onlostpointercapture=e=>key(e.pointerId,b.dataset.key,false)
}
el('restart').onclick=restart
function duration(n){return Math.floor(n/60)+':'+(n%60).toFixed(2).padStart(5,'0')}
async function start(){
 const [grid,bytes]=await Promise.all([fetch('surface.json').then(r=>r.json()),fetch('surface.bin').then(r=>r.arrayBuffer())])
 grid.coordinates=new Float32Array(bytes)
 let driver=createDrive(grid),ticks=0
 const resetCommand=new Float32Array([0,0,0,1,0,0])
 const map=el('map').getContext('2d')
 const points=driver.info.track.surfaceSamples
 const bounds=driver.info.track.bounds
 const scale=Math.min(220/(bounds.maxX-bounds.minX),198/(bounds.maxZ-bounds.minZ))
 const mx=x=>124+(x-(bounds.minX+bounds.maxX)/2)*scale
 const my=z=>115+(z-(bounds.minZ+bounds.maxZ)/2)*scale
 const path=new Path2D()
 for(const [i,p] of points.entries()){if(i)path.lineTo(mx(p.x),my(p.z));else path.moveTo(mx(p.x),my(p.z))}path.closePath()
 function hud(d){
   el('speed').textContent=Math.round(d.speed);el('gear').textContent=d.gear==='R'?'R':'D'+d.gear
   el('time').textContent='LAP '+String(d.lap).padStart(2,'0')+' · '+(d.lapTime===null?'等待过线':duration(d.lapTime))
   el('last').textContent=d.lastLap===null?'':'上一圈　'+duration(d.lastLap)
   el('state').textContent=({asphalt:'柏油',grass:'草地',gravel:'碎石'})[d.road]+'　'+(d.drifting?'手刹':d.gear==='R'?'倒挡':d.braking?'制动':input.forward?'给油':d.speed<1?'停车':'滑行')
   map.clearRect(0,0,248,230);map.strokeStyle='#c8d3c9';map.lineWidth=4;map.stroke(path)
   map.fillStyle='#fff';map.fillRect(mx(points[0].x)-4,my(points[0].z)-4,8,8)
   map.save();map.translate(mx(d.x),my(d.z));map.rotate(Math.atan2(d.fz,d.fx));map.beginPath();map.moveTo(10,0);map.lineTo(-6,-5);map.lineTo(-4,0);map.lineTo(-6,5);map.fillStyle='#dcff69';map.fill();map.restore()
 }
 window.rallyDrive={get info(){return driver.info},step(...args){
   if(resetting){driver=createDrive(grid);input.backPulse=0;resetting=false;return resetCommand}
   const command=driver.step(...args,input)
   if(ticks++%4===0){hud(driver.info);engine(driver.info)}
   return command
 }}
 await createUnityInstance(el('view'),{dataUrl:'Build/WebDrive.data',frameworkUrl:'Build/WebDrive.framework.js',codeUrl:'Build/WebDrive.wasm',streamingAssetsUrl:'StreamingAssets',devicePixelRatio:1,companyName:'AE86 Rally',productName:'Fir Pass Drive',productVersion:'1'},p=>el('loading').textContent='正在载入山路　'+Math.round(p*100)+'%')
 ready=true;el('loading').hidden=true;el('view').focus()
}
start().catch(e=>{el('loading').textContent='山路加载失败　'+e.message;console.error(e)})