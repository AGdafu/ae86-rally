Shader "Rally/Contact shade" {
SubShader { Tags {"Queue"="Transparent-5" "RenderType"="Transparent"} Pass { ZWrite Off Cull Off Offset -1,-2 Blend SrcAlpha OneMinusSrcAlpha
CGPROGRAM
#pragma vertex vert
#pragma fragment frag
#include "UnityCG.cginc"
struct V {float4 pos:SV_POSITION;float2 uv:TEXCOORD0;};
V vert(appdata_base v){V o;o.pos=UnityObjectToClipPos(v.vertex);o.uv=v.texcoord.xy*2-1;return o;}
fixed4 frag(V i):SV_Target{float d=pow(pow(abs(i.uv.x),4)+pow(abs(i.uv.y),4),.25);return fixed4(.04,.045,.05,.48*(1-smoothstep(.45,1,d)));}
ENDCG
} } }
