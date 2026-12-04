import * as T from 'three'

export function stageSurface(stage,clay,lowPower=false){
  const {length,roadHalf,verge}=stage
  const bytes=new Uint8Array(128*128*4)
  let seed=9467
  for(let i=0;i<bytes.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    bytes[i]=seed>>>24;bytes[i+1]=(seed>>>14)&255;bytes[i+2]=(seed>>>2)&255;bytes[i+3]=255
  }
  const grain=new T.DataTexture(bytes,128,128)
  grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.generateMipmaps=true
  grain.minFilter=T.LinearMipmapLinearFilter;grain.magFilter=T.LinearFilter;grain.anisotropy=lowPower?1:8;grain.needsUpdate=true
  const mat=lowPower?new T.MeshLambertMaterial({vertexColors:true}):new T.MeshStandardMaterial({vertexColors:true,roughness:.94})
  if(!lowPower)mat.flatShading=true
  mat.addEventListener('dispose',()=>grain.dispose())
  mat.customProgramCacheKey=()=>`course-surface-${clay}-${lowPower}`
  mat.userData.wetRoad={value:0}
  mat.onBeforeCompile=shader=>{
    shader.uniforms.wetRoad=mat.userData.wetRoad
    shader.uniforms.grainMap={value:grain}
    const colors=clay?['#aaa9a6','#999993','#80817f','#c2c3bf','#92928c']:['#829959','#bba883','#4d5960','#f7e8bd','#c65e47']
    for(const [i,key] of ['turf','aggregate','tarmac','paint','kerbRed'].entries())shader.uniforms[key]={value:new T.Color(colors[i])}
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute vec4 courseCoord;
      attribute float bankRock; varying vec2 bankSection;
      varying vec4 course;
      varying vec2 groundXZ;`).replace('#include <begin_vertex>',`#include <begin_vertex>
        course=courseCoord;groundXZ=position.xz;
        bankSection=vec2(bankRock,position.y);`)
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec4 course; varying vec2 groundXZ;
      varying vec2 bankSection;
      uniform sampler2D grainMap;
      uniform vec3 turf,aggregate,tarmac,paint,kerbRed;
      uniform float wetRoad;
      float insideBand(float d,float width){
        float aa=clamp(fwidth(d)*.65,.004,.20);
        return 1.-smoothstep(width-aa,width+aa,d);
      }
      float rectangle(vec2 local,vec2 size){
        vec2 d=abs(local)-size;
        return insideBand(max(d.x,d.y),0.);
      }
      `)
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      float halfRoad=${roadHalf.toFixed(2)}, verge=${verge.toFixed(2)};
      float lateral=course.x, distanceToRoad=max(abs(lateral),course.y-1.4);
      float phase=atan(course.z,course.w)/6.28318530718;
      float lap=fract(phase+1.), meters=phase*${length.toFixed(3)};
      vec3 fine=texture2D(grainMap,groundXZ/1.68).rgb-.5;
      float grainVariation=texture2D(grainMap,groundXZ/13.).r-.5;
      vec3 grassColor=turf*(1.+fine.r*.025+grainVariation*.035);
      vec3 gravelColor=aggregate*(1.+fine.g*.18+grainVariation*.07);
      vec3 pavement=tarmac*(1.+fine.r*.048+grainVariation*.023);
      ${!clay?`
        float bankZone=smoothstep(8.,18.,distanceToRoad)*(1.-smoothstep(52.,84.,distanceToRoad));
        float pockets=.5+.5*sin(dot(groundXZ,vec2(.133,.082))+1.35*sin(groundXZ.y*.116)+1.8*grainVariation);
        grassColor=mix(grassColor,grassColor*mix(vec3(.51,.73,.77),vec3(1.15,1.02,.72),pockets),bankZone*.91);
        float bedding=bankSection.y*.11+dot(groundXZ,vec2(.081,-.053))+.34*sin(groundXZ.x*.071)+.21*grainVariation;
        float seam=1.-smoothstep(.018,.087,abs(fract(bedding)-.45));
        float stoneTone=.48+.13*sin(bedding*1.7)+.24*grainVariation+.14*fine.g;
        vec3 stone=mix(vec3(.117,.137,.157),vec3(.37,.35,.32),stoneTone);
        grassColor=mix(grassColor,stone*(1.-.11*seam),smoothstep(.06,.94,bankSection.x));
      `:''}
      float roadMask=insideBand(distanceToRoad,halfRoad);
      float gravelMask=insideBand(distanceToRoad+grainVariation*.11,verge);
      vec3 surface=mix(grassColor,gravelColor,gravelMask);
      float vergeVariation=texture2D(grainMap,groundXZ/92.).g;
      float dust=smoothstep(halfRoad-.30-vergeVariation*.48,halfRoad+.12,distanceToRoad+grainVariation*.23);
      pavement=mix(pavement,gravelColor,(.13+.25*vergeVariation)*dust);
      surface=mix(surface,pavement*(1.-wetRoad),roadMask);
      float edge=insideBand(abs(distanceToRoad-(halfRoad-.23)),.10);
      surface=mix(surface,paint,edge*.92);
        float dash=insideBand(abs(fract(meters/12.5+.5)-.5)*12.5,3.1);
        surface=mix(surface,paint*vec3(1.,.84,.53),dash*insideBand(abs(lateral),.075)*roadMask);
      float finish=insideBand(abs(meters-.42),.42)*insideBand(distanceToRoad,halfRoad-.20);
      float checks=mod(floor((lateral+halfRoad-.2)*14./(2.*halfRoad-.4))+floor(meters/.42),2.);
      surface=mix(surface,mix(tarmac,paint,checks),finish);
      diffuseColor.rgb*=surface;
      #include <color_fragment>`)
  }
  return mat
}

