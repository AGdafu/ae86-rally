#ifndef AE86_ORIGINAL_LIGHT
#define AE86_ORIGINAL_LIGHT
float4 _RaceSkyLight,_RaceGroundLight,_RaceAmbient,_RaceSunColor,_CourseSun,_RaceFog,_RaceDistance;
float3 linearRGB(float3 s){return lerp(s/12.92,pow(max((s+.055)/1.055,0),2.4),step(.04045,s));}
float3 displayRGB(float3 s){s=max(0,s);return lerp(12.92*s,1.055*pow(s,1/2.4)-.055,step(.0031308,s));}
float3 raceLight(float3 n){return (lerp(_RaceGroundLight.rgb,_RaceSkyLight.rgb,n.y*.5+.5)+_RaceAmbient.rgb+_RaceSunColor.rgb*saturate(dot(n,_CourseSun.xyz)))*.318309886;}
float3 filmic(float3 c){c=mul(float3x3(.59719,.35458,.04823,.076,.90834,.01566,.02840,.13383,.83777),c*_RaceDistance.z/.6);
c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.432951)+.238081);
return displayRGB(saturate(mul(float3x3(1.60475,-.53108,-.07367,-.10208,1.10813,-.00605,-.00327,-.07276,1.07602),c)));}
float3 finishColor(float3 c,float depth){return lerp(filmic(c),_RaceFog.rgb,smoothstep(_RaceDistance.x,_RaceDistance.y,depth));}
#endif
