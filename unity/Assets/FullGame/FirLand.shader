Shader "Rally/Original mountain surface" { Properties{_Grain("Grain",2D)="gray"{}}
SubShader{Tags{"RenderType"="Opaque"} Pass{Cull Off
CGPROGRAM
#pragma vertex vert
#pragma fragment frag
#include "UnityCG.cginc"
#include "OriginalLight.cginc"
sampler2D _Grain;float _MountainLength;
struct A{float4 p:POSITION;float3 n:NORMAL;float4 color:COLOR;float4 course:TEXCOORD0;float2 extra:TEXCOORD1;};
struct O{float4 pos:SV_POSITION;float3 n:TEXCOORD0;float4 course:TEXCOORD1;float3 ground:TEXCOORD2;float2 extra:TEXCOORD3;float4 color:COLOR;};
O vert(A a){O o;o.pos=UnityObjectToClipPos(a.p);o.n=a.n;o.course=a.course;o.ground=float3(a.p.x,-a.p.z,a.p.y);o.extra=float2(a.extra.x,-UnityObjectToViewPos(a.p).z);o.color=a.color;return o;}
float band(float d,float w){float aa=clamp(fwidth(d)*.65,.004,.20);return 1-smoothstep(w-aa,w+aa,d);}
fixed4 frag(O i):SV_Target{
float2 xz=i.ground.xy;float d=max(abs(i.course.x),i.course.y-1.4);float m=atan2(i.course.z,i.course.w)/6.2831853*_MountainLength;
float3 fine=tex2D(_Grain,xz/1.68).rgb-.5;float grain=tex2D(_Grain,xz/13).r-.5;
float3 grass=linearRGB(float3(130,153,89)/255)*(1+fine.r*.025+grain*.035),gravel=linearRGB(float3(187,168,131)/255)*(1+fine.g*.18+grain*.07),road=linearRGB(float3(77,89,96)/255)*(1+fine.r*.048+grain*.023),paint=linearRGB(float3(247,232,189)/255);
float zone=smoothstep(8,18,d)*(1-smoothstep(52,84,d)),pockets=.5+.5*sin(dot(xz,float2(.133,.082))+1.35*sin(xz.y*.116)+1.8*grain);
grass=lerp(grass,grass*lerp(float3(.51,.73,.77),float3(1.15,1.02,.72),pockets),zone*.91);
float bedding=i.ground.z*.11+dot(xz,float2(.081,-.053))+.34*sin(xz.x*.071)+.21*grain;
float seam=1-smoothstep(.018,.087,abs(frac(bedding)-.45));float3 stone=lerp(float3(.117,.137,.157),float3(.37,.35,.32),.48+.13*sin(bedding*1.7)+.24*grain+.14*fine.g);
grass=lerp(grass,stone*(1-.11*seam),smoothstep(.06,.94,i.extra.x));
float roadMask=band(d,4),verge=tex2D(_Grain,xz/92).g;road=lerp(road,gravel,(.13+.25*verge)*smoothstep(3.70-verge*.48,4.12,d+grain*.23));
float3 rgb=lerp(lerp(grass,gravel,band(d+grain*.11,5.65)),road*(1-_RaceDistance.w),roadMask);
rgb=lerp(rgb,paint,band(abs(d-3.77),.10)*.92);rgb=lerp(rgb,paint*float3(1,.84,.53),band(abs(frac(m/12.5+.5)-.5)*12.5,3.1)*band(abs(i.course.x),.075)*roadMask);
float checks=frac((floor((i.course.x+3.8)*14/7.6)+floor(m/.42))*.5)*2;
rgb=lerp(rgb,lerp(road,paint,checks),band(abs(m-.42),.42)*band(d,3.8));
return float4(finishColor(rgb*i.color.rgb*raceLight(normalize(i.n)),i.extra.y),1);}
ENDCG
} } }
