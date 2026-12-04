import React, { memo, useId, useLayoutEffect, useRef } from 'react'
import wedge from './instruments/T.svg?inline'
import drum from './instruments/U.svg?inline'
import lcd from './instruments/Q.svg?inline'
import pods from './instruments/P.svg?inline'
import flight from './instruments/O.svg?inline'

export const instrumentNames = { D:'原版 · 中央时速表', T:'楔形爬坡转速表', U:'横向机械滚筒', Q:'灰绿液晶表', P:'三联独立圆表', O:'航空纵向刻度表' }
const faces = {
  T:[wedge,'37 42 524 148'], U:[drum,'28 43 544 148'], Q:[lcd,'31 52 538 140'],
  P:[pods,'91 14 418 188'], O:[flight,'45 32 510 165']
}
const segments = ['4,0 16,0 18,2 15,4 5,4 2,2','17,3 19,1 19,14 17,16 15,14 15,6','17,17 19,19 19,30 17,32 15,29 15,20','4,29 15,29 17,32 15,33 3,33 1,31','1,17 3,19 3,28 1,31 0,29 0,19','1,2 3,5 3,13 1,16 0,14 0,4','3,14 15,14 17,16 15,18 3,18 1,16']
const digitSegments = ['012345','12','01643','01236','5612','05623','054326','012','0123456','012356']
const amber='#ffb756', cream='#f5e6ca', ink='#273326'

function Digits({x,y,height,on,off}) {
  return [0,1,2].map(i=><g key={i} data-digit="" data-on={on} data-off={off} transform={`translate(${x+i*height*.71} ${y}) scale(${height/33})`}>
    {segments.map((points,j)=><polygon key={j} points={points} fill={off}/>)}
  </g>)
}
function Needle({x,y,length,angle,color,moving}) {
  return <g data-speed-needle={moving?'':undefined} transform={`translate(${x} ${y}) rotate(${angle})`}>
    <polygon points={`0,-3 ${length},0 0,3 -9,0`} fill={color}/>
    <circle r="4.5" fill="#282924" stroke="#53534b"/>
  </g>
}
function Bars({x,y,width,color,compound,tire,fuel}) {
  return [tire,fuel].map((value,row)=><g key={row} transform={`translate(${x} ${y+row*33})`} fill={color}>
    {row===0&&<text fontSize="10" letterSpacing="1">TIRE · {compound}</text>}
    <text x={width} textAnchor="end" fontSize="13">{value}%</text>
    {Array.from({length:15},(_,i)=><rect key={i} x={i*width/15} y="5" width={width/15-2} height="4" fill={i<Math.round(value*.15)?color:'#41453e'}/>)}
  </g>)
}
const tapeSpacing={U:6,O:1.65}
const SpeedScale=memo(function SpeedScale({vertical=false}) {
  const clip=useId()
  return <>
    <clipPath id={clip}>{vertical?<rect x="75" y="54" width="111" height="124"/>:<rect x="53" y="64" width="494" height="56" rx="4"/>}</clipPath>
    <g clipPath={`url(#${clip})`}>
      <g data-speed-tape="">{Array.from({length:101},(_,i)=>{
        const n=i*5, major=n%20===0
        if(vertical){
          const y=117-n*tapeSpacing.O
          return <g key={n}><path d={`M${major?158:171} ${y}H182`} stroke="#a3c7c8" strokeWidth="1.5"/>{major&&<text x="151" y={y+4} fontSize="13" fill="#e4f0e9" textAnchor="end">{n}</text>}</g>
        }
        const x=300+n*tapeSpacing.U
        return <g key={n}><path d={`M${x} 113V${n%5===0?103:109}`} stroke="#574f43" strokeWidth="1.5"/>{major&&<text x={x} y="95" textAnchor="middle" fontSize="21" fill="#302d27">{n}</text>}</g>
      })}</g>
    </g>
    {vertical?<polygon points="168,117 183,105 215,105 215,129 183,129" fill="#ffbb69"/>:<><path d="M300 59V117" stroke="#a63f24" strokeWidth="1.6"/><polygon points="293,118 307,118 300,108" fill="#b84626"/></>}
  </>
})

// Only the moving elements are written by the game frame loop. All other
// labels and the static dial face keep the normal telemetry cadence.
function useInstrumentMotion(motion,root,styleId){
  useLayoutEffect(()=>{
    const face=root.current
    const tape=face.querySelector('[data-speed-tape]'), needle=face.querySelector('[data-speed-needle]')
    const speedText=face.querySelector('[data-kmh]'), rpmText=face.querySelector('[data-rpm]')
    const revBar=face.querySelector('[data-revs]'), lights=[...face.querySelectorAll('[data-lamp]')]
    const digits=[...face.querySelectorAll('[data-digit]')]
    let lastSpeed=-1,lastRpm=-1,lastLit=0,lastFraction=-1,lastRevs=-1
    const paint=(speed,revs)=>{
      if(speed!==lastFraction){
        if(tape)tape.setAttribute('transform',styleId==='O'?`translate(0 ${speed*tapeSpacing.O})`:`translate(${-speed*tapeSpacing.U} 0)`)
        if(needle)needle.setAttribute('transform',`translate(300 108) rotate(${145+250*Math.min(speed/275,1)})`)
        lastFraction=speed
      }
      const kmh=Math.round(speed)
      if(kmh!==lastSpeed){
        if(speedText)speedText.textContent=styleId==='D'?String(kmh).padStart(2,'0'):kmh
        const number=String(kmh).padStart(3,' ')
        digits.forEach((g,i)=>{
          if(g.dataset.value===number[i])return
          g.dataset.value=number[i]
          Array.from(g.children).forEach((p,j)=>p.setAttribute('fill',digitSegments[number[i]]?.includes(String(j))?g.dataset.on:g.dataset.off))
        })
        lastSpeed=kmh
      }
      if(revs!==lastRevs){
        const rpm=Math.round(revs*800)*10
        if(rpmText&&rpm!==lastRpm)rpmText.textContent=styleId==='P'?rpm:rpm+' RPM'
        if(revBar)revBar.style.transform=`scaleX(${revs})`
        const lit=Math.round(lights.length*revs)
        for(let i=Math.min(lastLit,lit);i<Math.max(lastLit,lit);i++){
          const lamp=lights[i];lamp.setAttribute('fill',i<lit?lamp.dataset.lamp:lamp.dataset.off)
        }
        lastRpm=rpm;lastLit=lit;lastRevs=revs
      }
    }
    motion.current.paint=paint
    paint(motion.current.speed,motion.current.revs)
    return ()=>{motion.current.paint=null}
  },[motion,root,styleId])
}

export function ClassicReadout({motion,gear}){
  const root=useRef(null)
  useInstrumentMotion(motion,root,'D')
  return <div className="classic-readout" ref={root}><i>{gear}</i><strong data-kmh=""/><span>KM/H</span><b className="rev-meter"><em data-revs=""/></b></div>
}

export const DrivingInstrument = memo(function DrivingInstrument({styleId,speed,gear,motion,compound,tire,fuel}) {
  const root=useRef(null)
  useInstrumentMotion(motion,root,styleId)
  const [image,viewBox]=faces[styleId]
  const text=(x,y,content,size,color,anchor='middle')=><text x={x} y={y} fontSize={size} fill={color} textAnchor={anchor}>{content}</text>
  return <svg ref={root} viewBox={viewBox} role="img" aria-label={`${instrumentNames[styleId]}，${speed} 公里每小时，${gear}，轮胎 ${compound} ${tire}%，油量 ${fuel}%`} fontFamily="Bahnschrift,Arial,sans-serif" fontWeight="600">
    <image href={image} x="0" y="0" width="600" height="207"/>
    {styleId==='T'&&<>
      {Array.from({length:51},(_,i)=>{
        const x=i<15?75+i*7.8:192+(i-15)*9, y=i<15?128-i*4.55:60
        return <polygon key={i} points={`${x},${y+5} ${x+6},${y+5} ${x+3},${y+15} ${x-3},${y+15}`} data-lamp={i<31?'#ff994c':'#ef7150'} data-off="#49352e" fill="#49352e"/>
      })}
      {text(183,141,gear,31,amber)}<Digits x={233} y={92} height={52} on={cream} off="#302e28"/>
      <Bars x={414} y={103} width={102} color="#e8b174" {...{compound,tire,fuel}}/><text x="74" y="163" data-rpm="" fontSize="11" fill={amber}/>
    </>}
    {styleId==='U'&&<>
      <SpeedScale/><text x="67" y="150" data-kmh="" fontSize="23" fill={amber}/>{text(160,150,gear,22,cream,'start')}<text x="215" y="150" data-rpm="" fontSize="15" fill={cream}/>
      {text(376,143,'TIRE · '+compound,9,cream)}{text(376,168,tire+'%',23,cream)}{text(487,168,fuel+'%',23,cream)}
    </>}
    {styleId==='Q'&&<>
      <Digits x={64} y={91} height={58} on={ink} off="#a6b394"/>{text(252,139,gear,36,ink)}
      {Array.from({length:24},(_,i)=><rect key={i} x={302+i*9.1} y="97" width="6.6" height={9+Math.floor(i/6)*3} data-lamp={ink} data-off="#a4b094" fill="#a4b094"/>)}
      <text x="520" y="89" data-rpm="" textAnchor="end" fontSize="12" fill={ink}/>{text(302,150,compound+'  '+tire+'%',22,ink,'start')}{text(521,150,fuel+'%',22,ink,'end')}
    </>}
    {styleId==='P'&&<>
      <Needle x={145} y={139} length={36} angle={192+tire*1.56} color="#fb965c"/>
      <Needle x={455} y={139} length={36} angle={192+fuel*1.56} color="#fb965c"/>
      <Needle x={300} y={108} length={69} angle={145} moving color="#ff8051"/>
      {text(145,155,'TIRE · '+compound,9,'#bfc1b9')}{text(145,171,tire+'%',14,cream)}{text(455,171,fuel+'%',14,cream)}
      <text x="300" y="135" textAnchor="middle" data-kmh="" fontSize="25" fill={cream}/><text x="300" y="167" textAnchor="middle" fontSize="13" fill={amber}>{gear} · <tspan data-rpm=""/></text>
    </>}
    {styleId==='O'&&<>
      <SpeedScale vertical/><text x="283" y="133" textAnchor="middle" fontSize="59" fill="#fff1d3" data-kmh=""/>{text(372,88,gear,23,amber,'start')}<text x="519" y="87" data-rpm="" textAnchor="end" fontSize="13" fill="#e1e6d9"/>
      <Bars x={373} y={117} width={144} color="#a5dcd5" {...{compound,tire,fuel}}/>
    </>}
  </svg>
})
