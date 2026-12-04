Shader "Rally/Original full-game paint" {
 Properties {
  _Color ("Base color", Color) = (1,1,1,1)
  _MainTex ("Paint", 2D) = "white" {}
  _RearInk ("Rear lettering", 2D) = "gray" {}
  _InkRegion ("0 none, 1 hatch, 2 plate", Float) = 0
  _HasVertexColor ("Vertex color", Float) = 0
  _Glossiness ("Smoothness", Range(0,1)) = .45
  _Metallic ("Metallic", Range(0,1)) = 0
  _Cutoff ("Cutout threshold", Range(0,1)) = 0
  [HDR] _EmissionColor ("Light",Color) = (0,0,0,1)
  _SrcBlend ("Source blend", Float) = 1
  _DstBlend ("Destination blend", Float) = 0
  _ZWrite ("Z write", Float) = 1
 }
 SubShader {
  Tags {"RenderType"="Opaque"}
  Cull Off
  Pass {
   Tags {"LightMode"="ForwardBase"}
   Blend [_SrcBlend] [_DstBlend]
   ZWrite [_ZWrite]
   CGPROGRAM
   #pragma vertex vert
   #pragma fragment frag
   #include "UnityCG.cginc"
   #include "OriginalLight.cginc"
   #include "Lighting.cginc"
   sampler2D _MainTex,_RearInk;
   float4 _Color,_EmissionColor;
   float _InkRegion,_HasVertexColor,_Glossiness,_Metallic,_Cutoff;
   struct V {float4 p:SV_POSITION; float2 uv:TEXCOORD0;float3 normal:TEXCOORD1;float3 eye:TEXCOORD2;float4 color:COLOR;float depth:TEXCOORD3;};
   V vert(appdata_full v) {
    V o;o.p=UnityObjectToClipPos(v.vertex);o.depth=-UnityObjectToViewPos(v.vertex).z;o.uv=v.texcoord.xy;o.normal=UnityObjectToWorldNormal(v.normal);
    o.eye=WorldSpaceViewDir(v.vertex);o.color=lerp(float4(1,1,1,1),v.color,_HasVertexColor);return o;
   }
   fixed4 frag(V i,fixed facing:VFACE):SV_Target {
    float4 tex=tex2D(_MainTex,i.uv); float4 paint=float4(linearRGB(tex.rgb)*linearRGB(_Color.rgb)*i.color.rgb,tex.a*_Color.a*i.color.a);
    clip(paint.a-_Cutoff);
    if(_InkRegion>.5){
     float2 inkUv=float2(i.uv.x,i.uv.y*.5);
     if(_InkRegion<1.5){
      float2 hatch=i.uv*float2(1.80,.80)+float2(-.90,.17);
      float2 label=saturate((hatch-float2(-.312,.670))/float2(.624,.104));
      inkUv=float2(label.x,.5+.5*label.y);
     }
     float dist=tex2D(_RearInk,inkUv).r-.5,aa=clamp(.5*fwidth(dist),.012,.45);
     paint.rgb=lerp(paint.rgb,float3(.009,.013,.017),smoothstep(-aa,aa,dist));
    }
    float3 n=normalize(i.normal)*sign(facing),h=normalize(_CourseSun.xyz+normalize(i.eye));
    float glint=pow(saturate(dot(n,h)),lerp(10,96,_Glossiness))*_Glossiness;
    float3 lit=paint.rgb*raceLight(n)+glint*_RaceSunColor.rgb*lerp(.025,paint.rgb,_Metallic)+_EmissionColor.rgb;
    return float4(finishColor(lit,i.depth),paint.a);
   }
   ENDCG
  }
 }
}