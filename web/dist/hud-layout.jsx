import React,{createContext,useContext,useLayoutEffect,useRef} from 'react'
import {touchAppearance} from './touch-layout.js'

export const LayoutContext=createContext(null)
export const hudNames={
  map:'小地图',timer:'圈数与本圈计时',tires:'轮胎与油量',
  speed:'速度与挡位',laps:'圈速记录',course:'赛道名称',car:'车型标识',
  tracks:'地图选择',view:'视角按钮',garage:'车辆管理',settings:'控制设置',
  fps:'帧率提示',pit:'进站提示',fuel:'燃油提醒'
}

// Keep the original element in its responsive slot; translate only its painted and hit-tested box.
export function LayoutItem({name,children}){
  const {layout,editing,selected,select,move}=useContext(LayoutContext)
  const node=useRef(null),drag=useRef(null)
  const item=layout[name]||{}, {size,opacity}=touchAppearance(item)
  const custom=Number.isFinite(item.x)||size!==100||opacity!==100
  const dock=name==='laps'?layout.map:undefined
  useLayoutEffect(()=>{
    const el=node.current
    const world=el.closest('.rally-world')
    if(!custom){el.style.removeProperty('translate');return}
    const place=()=>{
      el.style.translate='none'
      const r=el.getBoundingClientRect(),b=world.getBoundingClientRect()
      const center=(fraction,origin,extent,half,current)=>{
        const desired=Number.isFinite(fraction)?origin+fraction*extent/100:current
        const margin=Math.min(half,extent/2)
        return Math.max(origin+margin,Math.min(origin+extent-margin,desired))
      }
      const x=r.left+r.width/2,y=r.top+r.height/2
      const dx=center(item.x,b.left,b.width,r.width/2,x)-x
      const dy=center(item.y,b.top,b.height,r.height/2,y)-y
      el.style.translate=dx+'px '+dy+'px'
      if(name==='map'){
        world.style.setProperty('--lap-dock-top',(r.bottom+dy-b.top)+'px')
        world.style.setProperty('--lap-dock-right',(b.right-r.right-dx)+'px')
        world.style.setProperty('--map-player-scale',size/100)
      }
    }
    place()
    const observer=new ResizeObserver(place)
    for(const target of new Set([world,el.parentElement,el]))observer.observe(target)
    return ()=>{
      observer.disconnect()
      if(name==='map'){
        world.style.removeProperty('--lap-dock-top')
        world.style.removeProperty('--lap-dock-right')
        world.style.removeProperty('--map-player-scale')
      }
    }
  },[name,custom,item.x,item.y,size,editing,dock?.x,dock?.y,dock?.size])
  const release=event=>{
    drag.current=null
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId)
  }
  const editProps=editing?{
    tabIndex:0,role:'button','aria-label':'编辑'+(hudNames[name]||children.props['aria-label']),
    onPointerDown:event=>{
      if(!event.isPrimary||event.button!==0)return
      event.preventDefault();event.stopPropagation();select(name)
      const r=node.current.getBoundingClientRect()
      drag.current=event.target.closest('[data-size-grip]')?
        {resize:true,x:event.clientX,y:event.clientY,width:r.width,height:r.height,size}:
        {dx:r.left+r.width/2-event.clientX,dy:r.top+r.height/2-event.clientY}
      node.current.setPointerCapture(event.pointerId)
    },
    onPointerMove:event=>{
      if(!drag.current||!node.current.hasPointerCapture(event.pointerId))return
      if(drag.current.resize){
        const start=drag.current
        const stretch=((event.clientX-start.x)*start.width+(event.clientY-start.y)*start.height)/(start.width**2+start.height**2)
        move(name,{size:Math.min(160,Math.max(60,Math.round(start.size*(1+2*stretch)/5)*5))})
        return
      }
      const b=node.current.closest('.rally-world').getBoundingClientRect()
      move(name,{x:100*(event.clientX+drag.current.dx-b.left)/b.width,y:100*(event.clientY+drag.current.dy-b.top)/b.height})
    },
    onPointerUp:release,onPointerCancel:release,onLostPointerCapture:()=>{drag.current=null},
    onClick:event=>{event.preventDefault();event.stopPropagation();select(name)},
    onKeyDown:event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();select(name)}}
  }:{}
  return React.cloneElement(children,{ref:node,'data-layout-item':name,'data-layout-custom':custom||undefined,
    'data-layout-selected':editing&&selected===name||undefined,
    style:{...children.props.style,scale:size===100?undefined:size/100,opacity:opacity===100?children.props.style?.opacity:opacity/100},...editProps},
    children.props.children,editing&&selected===name&&<span data-size-grip="" aria-hidden="true">↘</span>)
}
