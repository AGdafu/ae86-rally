import * as T from 'three'

export function paintCanvas(width,height){
  if(typeof document==='undefined')return new OffscreenCanvas(width,height)
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  return canvas
}

export function rallyPaint(){
  const canvas=paintCanvas(2048,512)
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#faf8f0';ctx.fillRect(0,0,2048,512)
  const bands=['#dc382b','#184c9a','#f5bd38','#168fb9']
  for(let i=0;i<4;i++){
    ctx.fillStyle=bands[i]
    ctx.fillRect(8,103+i*24,1004,24)
    ctx.beginPath();ctx.moveTo(1050,103+i*32);ctx.lineTo(1536,240+i*32);ctx.lineTo(2020,103+i*32)
    ctx.lineTo(2020,129+i*32);ctx.lineTo(1536,266+i*32);ctx.lineTo(1050,129+i*32);ctx.closePath();ctx.fill()
  }
  ctx.fillStyle='#faf8f0';ctx.fillRect(372,55,278,366)
  ctx.fillStyle='#202523';ctx.font='900 300px Arial';ctx.textAlign='center';ctx.fillText('5',512,352)
  ctx.fillStyle='#188db6';ctx.fillRect(8,425,1004,59);ctx.fillStyle='white';ctx.font='bold 24px Arial';ctx.fillText('RALLY   SPORT',512,462)
  ctx.fillStyle='#171d22';ctx.font='italic 900 88px Arial';ctx.fillText('RALLY SPORT',1536,438,790)
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  return map
}

export function rallyHatchPaint(){
  const canvas=paintCanvas(1152,512)
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,1152,512)
  // Bake soft contact shading into the existing hatch atlas. The stops
  // follow the rear sill and the folded lip of the recessed plate pocket.
  const shade=paintCanvas(1152,512)
  const sc=shade.getContext('2d')
  const vertical=sc.createLinearGradient(0,0,0,512)
  for(const [y,alpha] of [[0,0],[30,0],[49,.23],[76,.13],[122,0],
    [193,0],[201,.07],[219,.37],[238,.23],[277,.11],[315,.07],[360,0],[512,0]]){
    vertical.addColorStop(y/512,`rgba(32,40,44,${alpha})`)
  }
  sc.fillStyle=vertical;sc.fillRect(0,0,1152,512)
  const widthMask=sc.createLinearGradient(0,0,1152,0)
  for(const [x,alpha] of [[0,0],[98,.12],[250,.68],[404,1],[748,1],[902,.68],[1054,.12],[1152,0]]){
    widthMask.addColorStop(x/1152,`rgba(0,0,0,${alpha})`)
  }
  sc.globalCompositeOperation='destination-in'
  sc.fillStyle=widthMask;sc.fillRect(0,0,1152,512)
  ctx.drawImage(shade,0,0)
  // Both corner flashes turn down towards the valance and stop short of the plate.
  for(const side of [-1,1]){
    ctx.save();ctx.translate(576,0);ctx.scale(side,1)
    for(const [color,offset,thickness] of [['#193961',0,1],['#72ccea',28,.82]]){
      ctx.beginPath();ctx.moveTo(576,246+offset);ctx.lineTo(414,263+offset)
      ctx.lineTo(244,311+offset);ctx.lineTo(244+46*thickness,311+offset+3*thickness)
      ctx.lineTo(414+10*thickness,263+offset+17*thickness)
      ctx.lineTo(576,246+offset+16*thickness);ctx.closePath()
      ctx.fillStyle=color;ctx.fill()
    }
    ctx.restore()
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  return map
}
