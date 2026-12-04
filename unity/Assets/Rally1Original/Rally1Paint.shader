Shader "Rally/Rally1 original paint" {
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
   #include "Lighting.cginc"
   sampler2D _MainTex,_RearInk;
   float4 _Color,_EmissionColor;
   float _InkRegion,_HasVertexColor,_Glossiness,_Metallic,_Cutoff;
   struct V {float4 p:SV_POSITION; float2 uv:TEXCOORD0;float3 normal:TEXCOORD1;float3 eye:TEXCOORD2;float4 color:COLOR;};
   V vert(appdata_full v) {
    V o;o.p=UnityObjectToClipPos(v.vertex);o.uv=v.texcoord.xy;o.normal=UnityObjectToWorldNormal(v.normal);
    o.eye=WorldSpaceViewDir(v.vertex);o.color=lerp(float4(1,1,1,1),v.color,_HasVertexColor);return o;
   }
   fixed4 frag(V i,fixed facing:VFACE):SV_Target {
    float4 paint=tex2D(_MainTex,i.uv)*_Color*i.color;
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
    float3 n=normalize(i.normal)*sign(facing),l=normalize(_WorldSpaceLightPos0.xyz),h=normalize(l+normalize(i.eye));
    float3 ambient=max(.18,ShadeSH9(float4(n,1)));
    float spec=pow(saturate(dot(n,h)),lerp(8,96,_Glossiness))*_Glossiness;
    return float4(paint.rgb*(ambient+_LightColor0.rgb*saturate(dot(n,l)))+spec*lerp(.04,paint.rgb,_Metallic)+_EmissionColor.rgb,paint.a);
   }
   ENDCG
  }
 }
}