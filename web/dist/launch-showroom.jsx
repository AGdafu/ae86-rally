import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createShowroom} from './showroom-renderer.jsx'

let showroomBusyUntil=0
let dragging=false
export function showroomWait(){
  return Math.max(dragging?160:0,showroomBusyUntil-performance.now())
}

export function LaunchShowroom({selected,models,portrait,selectNow}){
  const host=useRef(),send=useRef(),latest=useRef(selected)
  const [ready,setReady]=useState(false)
  useLayoutEffect(()=>{
    if(latest.current===selected)return
    latest.current=selected
    send.current?.({type:'select',id:selected})
  },[selected])
  useEffect(()=>{
    const element=host.current
    let canvas,worker,local,closed=false
    function select(id){
      latest.current=id
      showroomBusyUntil=Math.max(showroomBusyUntil,performance.now()+1050)
      send.current?.({type:'select',id})
    }
    selectNow.current=select
    const dimensions=()=>({width:Math.max(1,element.clientWidth),height:Math.max(1,element.clientHeight),dpr:Math.min(1.5,devicePixelRatio)})
    function receive(message){
      if(closed)return
      if(message.type==='ready')setReady(true)
      if(message.type==='error' && worker)open(false)
    }
    function open(threaded){
      worker?.terminate();worker=null
      canvas=document.createElement('canvas');element.replaceChildren(canvas)
      const options={...dimensions(),selected:latest.current,models,wing:new URLSearchParams(location.search).get('wing')||undefined}
      if(threaded && canvas.transferControlToOffscreen && typeof Worker!=='undefined'){
        try{
          worker=new Worker(new URL('./showroom.worker.js',import.meta.url),{type:'module'})
          worker.onmessage=e=>receive(e.data)
          worker.onerror=()=>{if(!closed && worker)open(false)}
          const offscreen=canvas.transferControlToOffscreen()
          worker.postMessage({type:'open',canvas:offscreen,options},[offscreen])
          send.current=m=>worker.postMessage(m)
          return
        }catch{if(worker){worker.terminate();worker=null}canvas=document.createElement('canvas');element.replaceChildren(canvas)}
      }
      local=createShowroom(canvas,options,receive)
      send.current=m=>local.input(m)
    }
    open(true)
    const observer=new ResizeObserver(()=>send.current?.({type:'size',...dimensions()}))
    observer.observe(element)
    let pointer=null,lastX=0,lastY=0
    const down=e=>{
      if(pointer!==null || e.button!==0)return
      dragging=true;pointer=e.pointerId;lastX=e.clientX;lastY=e.clientY
      element.setPointerCapture(pointer)
      showroomBusyUntil=Math.max(showroomBusyUntil,performance.now()+200)
    }
    const move=e=>{
      if(e.pointerId!==pointer)return
      const scale=Math.PI*2*.35/Math.max(1,element.clientHeight)
      send.current?.({type:'drag',x:(e.clientX-lastX)*scale,y:(e.clientY-lastY)*scale})
      lastX=e.clientX;lastY=e.clientY
      showroomBusyUntil=Math.max(showroomBusyUntil,performance.now()+180)
    }
    const up=e=>{if(e.pointerId===pointer){pointer=null;dragging=false}}
    const moveEvent='onpointerrawupdate' in window?'pointerrawupdate':'pointermove'
    element.addEventListener('pointerdown',down);element.addEventListener(moveEvent,move)
    element.addEventListener('lostpointercapture',up)
    return ()=>{
      closed=true;selectNow.current=null;dragging=false;showroomBusyUntil=0;observer.disconnect();worker?.terminate();local?.close();send.current=null
      element.removeEventListener('pointerdown',down);element.removeEventListener(moveEvent,move)
      element.removeEventListener('lostpointercapture',up)
    }
  },[models,selectNow])
  return <><div className="launch-renderer" ref={host}/>{!ready&&<img className="launch-poster" src={portrait} alt=""/>}</>
}
