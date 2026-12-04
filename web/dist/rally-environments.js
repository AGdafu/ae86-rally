const route=(id,name,subtitle,region,difficulty,width,points,elevation,description)=>({
  id,name,subtitle,region,difficulty,width,points,elevation,description,visual:id,
  worldHalfSize:240,environmentControls:true,spawnDistance:4,gravelZones:[],checkpointTs:[.19,.39,.59,.81]
})
const meadowY=(x,z)=>13+.045*x-.032*z+3.8*Math.sin((x+.62*z)*.014)+1.7*Math.cos(z*.028)
const alpineY=(x,z)=>22-.115*z+.038*x+2.6*Math.sin(x*.019+z*.012)
export const countryside=route('countryside','麦岭乡道','MEADOW RIDGE · 田野环线','乡村丘陵','中等',8,
 [[-46,48],[-70,23],[-94,7],[-114,-22],[-106,-56],[-81,-80],[-43,-92],[-14,-76],[4,-44],[31,-41],[58,-62],[87,-57],[101,-31],[88,-8],[49,8],[46,23],[65,44],[79,65],[69,88],[40,100],[5,87],[-17,63]],
 meadowY,'沿谷仓和麦田上坡，穿过村口发卡弯，顺着牧场石墙回到起点。')
export const alpine=route('alpine_snow','霜峡雪岭','FROST GORGE · 雪线折返','高山峡谷','困难',7.4,
 [[-43,91],[-65,69],[-76,46],[-80,22],[-96,4],[-132,-10],[-157,-36],[-171,-74],[-156,-100],[-127,-103],[-109,-88],[-91,-86],[-83,-101],[-101,-125],[-98,-151],[-69,-173],[-32,-178],[1,-162],[26,-140],[57,-132],[78,-147],[93,-176],[120,-189],[145,-181],[153,-156],[142,-126],[120,-98],[114,-76],[130,-66],[161,-75],[184,-62],[193,-36],[177,-11],[145,1],[126,22],[132,49],[118,70],[92,74],[66,56],[46,29],[28,21],[13,31],[8,50],[2,68],[-8,89],[-25,99]],
 alpineY,'由红屋村口的柏油公路上山，穿过积雪林道，沿冰湖东岸的结冰弯道返回村庄。')
alpine.recordId='frost_gorge_lakeside_long'
export const sample=route('environment_sample','环境试车坪','ASSET TEST · 林坡样段','测试场','入门',8,
 [[-30,20],[-34,-2],[-20,-23],[4,-30],[27,-17],[33,4],[19,22],[-5,30]],meadowY,'用于验证路肩、护栏、模型尺寸和坡面接触。')
