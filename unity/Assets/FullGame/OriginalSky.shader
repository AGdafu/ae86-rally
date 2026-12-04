Shader "Rally/Original sky" { Properties{_Cloud("Meadow cloud layer",2D)="white"{}}
SubShader { Tags {"Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox"} Cull Off ZWrite Off
Pass {CGPROGRAM
#pragma vertex vert
#pragma fragment frag
#include "UnityCG.cginc"
#include "OriginalLight.cginc"
float4 _SkyBottom,_SkyTop,_SkyStyle;sampler2D _Cloud;
struct O{float4 pos:SV_POSITION;float3 dir:TEXCOORD0;};
O vert(appdata_base a){O o;o.pos=UnityObjectToClipPos(a.vertex);o.dir=a.vertex.xyz;return o;}
fixed4 frag(O i):SV_Target{float3 ray=normalize(i.dir);float t=_SkyStyle.y>.5?smoothstep(.4,1,ray.y):pow(saturate(ray.y),.33);
float3 col=lerp(_SkyBottom.rgb,_SkyTop.rgb,t);
if(_SkyStyle.x>.5){float4 cloud=tex2D(_Cloud,float2(atan2(-ray.z,ray.x)*.15915494+.5+_Time.y*.00022,saturate(ray.y/.64)));col=lerp(col,linearRGB(cloud.rgb),cloud.a*.89);}
return float4(displayRGB(col),1);}
ENDCG
} } }
