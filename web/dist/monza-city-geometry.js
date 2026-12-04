import * as T from 'three'

// Dimensions in track metres. The north campus frames the first bend; the garages remain accessible.
export const cityBlocks=[
  // x, z, width, depth, height, architecture
  [26,143,12,13,31,'control'],[63,146,49,16,12,'media'],[-13,133,33,16,9,'lounge'],
  [-42,166,23,26,34,'tower'],[-9,185,24,22,59,'crown'],[34,193,31,18,23,'tower'],
  [75,190,20,24,52,'crown'],[110,167,32,21,25,'steps'],[157,146,28,30,43,'tower'],
  [-60,89,34,20,15,'steps'],[-91,54,18,22,39,'tower'],[-95,8,37,21,22,'media'],
  [-76,-55,28,23,19,'steps'],[-64,-109,23,29,45,'crown'],[-40,-155,22,30,24,'tower'],
  [-78,-179,28,28,39,'steps'],[-19,-195,24,18,21,'media'],[30,-203,26,17,30,'tower'],
  [139,-201,29,14,13,'lounge'],[182,-170,20,22,40,'crown'],[178,-116,25,24,20,'steps'],
  [159,-73,36,22,14,'media'],[145,-27,20,23,40,'control'],[156,28,31,23,25,'tower'],
  [136,86,32,24,18,'steps'],[95,109,28,15,11,'lounge'],[-14,67,11,20,7,'lounge'],
  [83,4,27,17,10,'media'],[89,-43,17,16,12,'steps'],[88,-131,16,16,9,'lounge'],
  [-22,-58,14,24,7,'media'],[27,-86,13,10,6,'lounge'],[104,-67,16,12,8,'steps'],
]

// Convex eight-sided floors share edges with their colliders. Glass UVs repeat by bay and floor.
export function buildCity(stage){
  const chunks=new Map(),hulls=[],signs=[]
  let baseX=0,baseZ=0,baseY=0
  const color=new T.Color()
  function floor(cx,cz,y,width,depth,height,cut,tint,glazed=false,solid=false){
    const w=width/2,d=depth/2,c=Math.min(cut,w*.8,d*.8)
    const ring=[[-w+c,-d],[w-c,-d],[w,-d+c],[w,d-c],[w-c,d],[-w+c,d],[-w,d-c],[-w,-d+c]]
    const x=baseX+cx,z=baseZ+cz,b=baseY+y,t=b+height
    const key=Math.floor(x/145)+','+Math.floor(z/145)+','+glazed
    if(!chunks.has(key))chunks.set(key,{glazed,xyz:[],rgb:[],uv:[],index:[]})
    const g=chunks.get(key)
    color.set(tint)
    function vertex(px,py,pz,u,v){
      g.xyz.push(x+px,py,z+pz);g.rgb.push(color.r,color.g,color.b);g.uv.push(u,v)
    }
    for(let i=0;i<8;i++){
      const [ax,az]=ring[i],[bx,bz]=ring[(i+1)%8],j=g.xyz.length/3
      const bays=Math.max(1,Math.round(Math.hypot(bx-ax,bz-az)/3.2)),floors=Math.max(1,Math.round(height/3.5))
      vertex(ax,b,az,0,0);vertex(ax,t,az,0,floors);vertex(bx,t,bz,bays,floors);vertex(bx,b,bz,bays,0)
      g.index.push(j,j+1,j+2,j,j+2,j+3)
    }
    const top=g.xyz.length/3
    for(const [px,pz] of ring)vertex(px,t,pz,px/4,pz/4)
    for(let i=1;i<7;i++)g.index.push(top,top+i+1,top+i)
    const bottom=g.xyz.length/3
    for(const [px,pz] of ring)vertex(px,b,pz,px/4,pz/4)
    for(let i=1;i<7;i++)g.index.push(bottom,bottom+i,bottom+i+1)
    if(solid){
      const vertices=[]
      for(const h of [b,t])for(const [px,pz] of ring)vertices.push(x+px,h,z+pz)
      hulls.push(new Float32Array(vertices))
    }
  }

  const pearl='#dee2de',slate='#405262',trim='#68d9d8',copper='#ec8254'
  for(const [i,[x,z,w,d,h,type]] of cityBlocks.entries()){
    baseX=x;baseZ=z;baseY=stage.groundAt(x,z)
    const glass=['#7199ae','#51798a','#89aab4','#64889e'][i%4],cut=Math.min(w,d)*.15
    floor(0,0,-1.8,w+2,d+2,2.15,cut,'#8d9a9f',false,true)
    floor(0,0,.35,w,d,2.1,cut,slate,false,true)
    const shoulder=type==='control'?h*.60:type==='steps'?h*.52:h*.74
    floor(0,0,2.45,w-.6,d-.6,shoulder-2.45,cut,glass,true,true)
    for(let y=5.9;y<shoulder-.5;y+=7.1)floor(0,0,y,w+.2,d+.2,.34,cut,pearl)
    floor(0,0,shoulder,w+.7,d+.7,.65,cut,pearl)
    const headW=type==='control'?w+4:type==='steps'?w*.64:w*.88
    const headD=type==='control'?d+3:d*.84
    floor(0,0,shoulder+.65,headW,headD,h-shoulder-.65,cut*.85,glass,true,true)
    floor(0,0,h,headW+.9,headD+.9,.62,cut,pearl)
    if(type==='control'||type==='crown')floor(0,0,h-.42,headW+.42,headD+.42,.36,cut,type==='control'?copper:trim)
    if(type==='control'||type==='crown'){
      floor(0,0,h+.62,w*.50,d*.50,2.4,cut*.48,slate)
      floor(-w*.13,0,h+3,.34,.34,type==='control'?5:3.2,.05,pearl)
      floor(w*.34,0,2.45,1.2,d+.36,shoulder-2.45,.15,pearl)
    }
    if(type==='control'){
      floor(-w*.36,0,.35,w*.28,d+1,h*.87,.7,'#c47e57',false,true)
      for(let y=4;y<h*.82;y+=2.2)floor(-w*.36,-d*.5-.53,y,w*.23,.2,.26,.04,slate)
      floor(0,0,h+3.2,w*.72,d*.62,.32,1,pearl)
    }
    if(type==='tower'||type==='steps'){
      const ribs=type==='tower'?3:5
      for(let j=0;j<ribs;j++){
        const x=(j/(ribs-1)-.5)*w*.72
        floor(x,-d*.5,2.45,.58,.8,shoulder-2.45,.10,i%2?pearl:'#a4bdc6')
      }
    }
    if(type==='lounge'||type==='media'){
      floor(0,-d*.11,h+.62,w*.63,d*.44,1.45,1.0,slate)
      for(let j=-1;j<=1;j++)floor(j*w*.31,-d*.50,2.45,.52,.8,shoulder-2.45,.10,pearl)
    }
    if(i<3)signs.push({position:[x,baseY+(i===0?h-3.4:shoulder-1.6),z-(i===0?headD:d)/2-.54],w:i===0?14:Math.min(w-2,26),h:i===0?4.2:2.5,label:['RACE CONTROL','CENTRO MEDIA','PADDOCK CLUB'][i]})
  }
  // Service boulevard behind the corner: flush road paint and a raised pedestrian edge.
  baseX=52;baseZ=131;baseY=stage.groundAt(baseX,baseZ)
  floor(0,0,.015,88,5.4,.025,.14,'#677780')
  floor(0,3.15,-.12,88,.8,.31,.14,pearl,false,true)
  for(let x=-39;x<43;x+=8)floor(x,0,.042,3.1,.12,.012,.025,pearl)
  for(let i=0;i<7;i++)floor(26+i*.79,0,.044,.38,4.6,.012,.05,pearl)
  // The viewing terrace faces the apex. Three thin canopy bays leave the control tower visible.
  baseX=9;baseZ=121;baseY=stage.groundAt(baseX,baseZ)
  for(let row=0;row<4;row++){
    floor(0,row*.89,-.18,23,.92,.40+row*.38,.14,'#a4aeb2',false,true)
    for(let bay=0;bay<3;bay++)floor((bay-1)*7.65,row*.89,.23+row*.38,6.62,.53,.28,.12,bay===1?'#cc694e':'#407488')
  }
  for(const x of [-8,0,8]){
    floor(x,3.3,-.2,.36,.51,4.9,.08,slate,false,true)
    floor(x,1.3,4.55,7.87,4.95,.27,.42,pearl)
    floor(x,1.4,4.82,6.94,4.04,.08,.16,'#506f85')
  }
  // Trackside LED direction panel at the outside of the opening bend.
  baseX=38;baseZ=126;baseY=stage.groundAt(baseX,baseZ)
  for(const x of [-4,4])floor(x,0,-.4,.23,.32,3.6,.04,slate,false,true)
  floor(0,0,2.1,13.8,.45,3.4,.12,slate,false,true)
  signs.push({position:[baseX,baseY+3.8,baseZ-.25],w:13.55,h:3.22,label:'T1',chevrons:true})

  // A cantilever keeps the pit access side of the timing line free of posts.
  baseX=2;baseZ=43;baseY=stage.groundAt(baseX,baseZ)
  floor(-12,0,-.4,1.65,2.2,.85,.3,slate,false,true)
  floor(-12,0,.45,1.1,1.65,6.1,.22,pearl,false,true)
  floor(-12,-.85,1,.45,.06,5,.012,trim)
  floor(-1.8,0,6.55,21.8,1.6,.85,.36,slate,false,true)
  floor(-1.8,0,7.4,22.6,1.9,.22,.4,pearl)
  floor(-1.8,-.83,6.57,21,.06,.10,.012,trim)
  signs.push({position:[baseX,baseY+7.02,baseZ-.83],w:12,h:.90,label:'MONZA  /  CITY CIRCUIT'})
  for(const [x,z] of [[-10,-70],[-12,55],[6,104],[57,116],[65,78],[66,40],[68,-10],[96,-73],[132,-108],[160,-150],[66,-186],[21,-167],[-8,-116]]){
    baseX=x;baseZ=z;baseY=stage.groundAt(x,z)
    floor(0,0,-.45,.46,.48,5.7,.08,slate,false,true)
    floor(.95,0,5.2,2.35,.60,.22,.12,pearl)
    floor(1.15,0,5.12,1.45,.44,.1,.06,trim)
  }
  // Infield service court: a two-bay scrutineering canopy, mobile workshop and charging cabinets.
  for(const [x,z] of [[36,-106],[-37,51],[128,-100]]){
    baseX=x;baseZ=z;baseY=stage.groundAt(x,z)
    floor(0,0,-.62,15,9,.85,.65,'#a4afb1',false,true)
    for(const px of [-5.9,5.9])for(const pz of [-3.1,3.1])floor(px,pz,.23,.30,.38,3.2,.06,slate,false,true)
    floor(0,0,3.43,15.6,9.5,.45,.95,pearl)
    for(const px of [-4.7,0,4.7])floor(px,0,3.88,4.4,7.6,.14,.12,'#435d70')
    floor(0,-4.65,3.45,13,.2,.18,.03,trim)
    for(const px of [-4.5,-2.7]){
      floor(px,2.3,.23,1.18,.86,1.9,.16,slate,false,true)
      floor(px,1.845,1.2,.80,.07,.52,.03,trim)
    }
    // A parked team van in its own bay; the low chassis and glazed cab share one footprint.
    floor(2.5,.2,.45,2.4,5.4,1.36,.37,'#dedcd1',false,true)
    floor(2.5,.45,1.81,2.18,4.48,.72,.42,'#66899a',true)
    floor(2.5,.6,2.53,2.23,4.14,.12,.28,pearl)
    for(const dx of [-1.06,1.06])for(const dz of [-1.45,1.55])floor(2.5+dx,dz,.23,.37,.72,.56,.14,'#303c43')
  }
  // The infield deck faces south across the back straight; the other faces west across the return.
  for(const [x,z,length,backStraight] of [[68,30,24,false],[107,-155,24,true]]){
    baseX=x;baseZ=z;baseY=stage.groundAt(x,z)
    function deck(across,along,y,w,d,h,cut,tint,glazed=false,solid=false){
      if(backStraight)floor(along,across,y,d,w,h,cut,tint,glazed,solid)
      else floor(across,along,y,w,d,h,cut,tint,glazed,solid)
    }
    for(let row=0;row<3;row++){
      deck(row*1.4,0,-.55,1.42,length,.82+row*.43,.16,'#a7b0b2',false,true)
      for(const dz of [-length*.26,length*.26])
        deck(row*1.4,dz,.27+row*.43,.65,length*.42,.22,.12,'#557780')
    }
    for(const dz of [-length*.40,length*.40])deck(3.38,dz,-.55,.28,.42,4.25,.07,slate,false,true)
    deck(1.62,0,3.70,5.72,length+1.25,.28,.52,pearl)
    deck(1.62,0,3.98,4.85,length+.36,.12,.38,'#527887')
  }
  // Public concourses sit in the gaps between buildings; furnishings share the static city batches.
  for(const [x,z] of [[30,-131],[64,-110],[-47,111],[117,-6],[-62,-23]]){
    baseX=x;baseZ=z;baseY=stage.groundAt(x,z)
    floor(0,0,-.72,20,9.5,.92,1.25,'#b8b8ae',false,true)
    floor(-5,0,.20,5.2,3.6,2.5,.38,'#457485',false,true)
    floor(-5,-1.85,1.18,4.45,.19,.92,.05,'#243f4f')
    floor(-5,-2.05,1.12,4.6,.57,.17,.08,'#cf9165')
    floor(-5,0,2.70,6.2,4.8,.32,.52,pearl)
    for(const px of [1.1,5.8]){
      floor(px,1.1,.20,2.9,.64,.52,.12,'#ba8c6a',false,true)
      floor(px,1.41,.72,2.8,.15,.40,.035,slate)
      floor(px,-2.8,.20,3.2,.90,.65,.16,'#e4ddd0',false,true)
      floor(px,-2.8,.85,2.95,.70,.35,.13,'#748e78')
    }
  }
  // A narrow scoring pylon fits between the pit apron and the return straight.
  baseX=38.25;baseZ=53;baseY=stage.groundAt(baseX,baseZ)
  floor(0,0,-.25,3.4,2.2,.72,.40,'#aeb9b9',false,true)
  floor(0,0,.47,2.7,1.35,8.1,.22,slate,false,true)
  floor(0,0,8.57,3.15,1.72,.34,.26,trim)
  for(let row=0;row<4;row++){
    floor(-.78,-.70,2+row*1.23,.48,.09,.67,.02,row===3?copper:trim)
    floor(.31,-.70,2.18+row*1.23,1.28,.09,.19,.02,pearl)
  }
  signs.push({position:[baseX,baseY+7.6,baseZ-.7],w:2.55,h:1.18,label:'TIMING'})
  // Raised cable tray and covered passage join the infield service stations.
  baseX=34;baseZ=-119;baseY=stage.groundAt(baseX,baseZ)
  for(const z of [-4.6,0,4.6]){
    for(const x of [-1.7,1.7])floor(x,z,-.65,.22,.24,3.9,.04,slate,false,true)
    floor(0,z,3.25,4.4,4.64,.24,.22,pearl)
    floor(0,z,3.49,3.88,4.25,.10,.16,'#6c919d')
  }
  const meshes=[...chunks.values()].map(g=>{
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(g.xyz,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(g.rgb,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(g.uv,2))
    geometry.setIndex(g.index);geometry.computeVertexNormals();geometry.computeBoundingSphere()
    return {geometry,glazed:g.glazed}
  })
  return {meshes,hulls,signs}
}
