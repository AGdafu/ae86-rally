from pathlib import Path
import sys
repo=Path(sys.argv[1]);src=(repo.parent/'r1-fir-pass/export-art.txt').read_text()
barrels=(repo/'dist/course-barrels.jsx').read_text(encoding='utf8')
extra=barrels[barrels.index('const barrelSites'):barrels.index('export function CourseBarrels')]
extra+="""
const cube=new T.BoxGeometry(1,1,1),up=new T.Vector3(0,1,0)
function box(p,w,h,d,color,q=new T.Quaternion()){
 add(cube,color,new T.Matrix4().compose(p,q,new T.Vector3(w,h,d)))
}
for(const [a,b] of data.rails){
 const dir=b.clone().sub(a),len=dir.length(),q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),dir.normalize())
 const p=a.clone().lerp(b,.5);p.y+=.7;box(p,.11,.25,len+.035,0xa0a7a0,q)
}
for(const p of data.posts)box(p.clone().addScaledVector(up,.4),.10,.8,.11,0x999d99)
for(const p of data.markers){box(p.clone().addScaledVector(up,.39),.14,.78,.12,0xe9e4cf);box(p.clone().addScaledVector(up,.58),.145,.16,.125,0x885734)}
for(const b of data.boards){const p=new T.Vector3(b.x,b.y,b.z);box(p.clone().addScaledVector(up,.56),.075,1.12,.075,0x888a83);box(p.clone().addScaledVector(up,1.16),1.26,.78,.055,0xe7dfbd,new T.Quaternion().setFromAxisAngle(up,b.yaw))}
const drum=barrelGeometry()
for(const [x,y,z,sx,sz] of barrelSites.fir_pass){
 const m=new T.Matrix4().compose(new T.Vector3(x,y-.014,z),new T.Quaternion().setFromUnitVectors(up,new T.Vector3(-sx,1,-sz).normalize()),new T.Vector3(1,1,1))
 add(drum,0xffffff,m)
}
const tangent=curve.getTangentAt(0),normal=new T.Vector3(-tangent.z,0,tangent.x),origin=curve.getPointAt(0)
for(let row=0;row<2;row++)for(let col=0;col<16;col++){
 const a=[],rgb=[],v=(col+row)%2?.88:.13
 for(const [i,j] of [[0,0],[1,0],[1,1],[0,1]]){
  const p=origin.clone().addScaledVector(normal,-4+(col+i)*.5).addScaledVector(tangent,(row+j-1)*.5)
  a.push(p.x,data.groundAt(p.x,p.z)+.095,p.z);rgb.push(v,v,v)
 }
 chunks.push({points:a,rgb,idx:[0,1,2,0,2,3]})
}
add(data.ridges,0xffffff,null)
"""
s=src.replace('const numCourse=',extra+'\nconst numCourse=')
(repo/'unity-drive-art.tmp.mjs').write_text(s,encoding='utf8')
