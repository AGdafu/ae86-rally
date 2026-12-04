Shader "Rally/Full course" {
Properties { _MainTex("Texture",2D)="white"{} }
SubShader { Tags {"RenderType"="Opaque"} Cull Off
Pass { CGPROGRAM
#pragma vertex vert
#pragma fragment frag
#pragma multi_compile_instancing
#include "UnityCG.cginc"
#include "OriginalLight.cginc"
struct input {float4 vertex:POSITION;float3 normal:NORMAL;float2 uv:TEXCOORD0;float4 color:COLOR;UNITY_VERTEX_INPUT_INSTANCE_ID};
struct O{float4 pos:SV_POSITION;float4 col:COLOR;float2 uv:TEXCOORD0;float3 normal:TEXCOORD1;float3 world:TEXCOORD2;float depth:TEXCOORD3;};
sampler2D _MainTex;
O vert(input v){UNITY_SETUP_INSTANCE_ID(v);O o;o.pos=UnityObjectToClipPos(v.vertex);o.col=v.color;o.uv=v.uv;o.normal=UnityObjectToWorldNormal(v.normal);o.world=mul(unity_ObjectToWorld,v.vertex).xyz;o.depth=-UnityObjectToViewPos(v.vertex).z;return o;}
fixed4 frag(O i,fixed facing:VFACE):SV_Target{float4 tex=tex2D(_MainTex,i.uv);clip(tex.a*i.col.a-.38);float3 n=normalize(i.normal);
float3 albedo=linearRGB(tex.rgb)*linearRGB(i.col.rgb);
return float4(finishColor(albedo*raceLight(n),i.depth),1);}
ENDCG } } }