"""Prepare the original planted transforms and source geometry for native GPU instancing."""
import numpy as np,json,struct
from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[2];out=root/'Assets/FullGame';source=root/'OriginalWeb/dist'
b=(root/'Assets/OriginalCourses/countryside.glb').read_bytes();n=struct.unpack_from('<I',b,12)[0];g=json.loads(b[20:20+n]);data=b[28+n:]
def acc(index):
 a=g['accessors'][index];v=g['bufferViews'][a['bufferView']];dtype=np.dtype({5126:'<f4',5121:'u1',5123:'<u2',5125:'<u4'}[a['componentType']]);n={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
 vals=np.ndarray((a['count'],n),dtype,data,v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',dtype.itemsize*n),dtype.itemsize))
 return vals/np.iinfo(dtype).max if a.get('normalized') else vals
tiles=[i for i in g['nodes'] if 'EXT_mesh_gpu_instancing' in i.get('extensions',{})];pr=g['meshes'][tiles[0]['mesh']]['primitives'][0];pos=acc(pr['attributes']['POSITION']);rgba=acc(pr['attributes']['COLOR_0'])[:,:3];ix=acc(pr['indices']).ravel();tip=pos[:,1].max()
def pack(f,positions,colors,indices):
 p=np.array(positions);col=np.array(colors);ix=np.array(indices).reshape(-1,3);col=np.where(col<=.0031308,col*12.92,1.055*np.power(np.maximum(col,0),1/2.4)-.055)
 f.write(struct.pack('<ii',len(p),ix.size));f.write(np.column_stack([p*[1,1,-1],col]).astype('<f4').tobytes());f.write(ix[:,[0,2,1]].astype('<i4').tobytes())
def compact(detailed):
 points=[];colors=[]
 for angle in [0,np.pi/2]:
  def face(coords,h,grain=False):
   c=np.array([int(h[i:i+2],16) for i in [0,2,4]])/255;c=np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
   for x,y in coords:
    length=tip-.67
    points.append([.0187+.028*y+x*length*np.cos(angle),.67+y*length,.021+.018*y+x*length*np.sin(angle)] if grain else [.0187*y/.67+x*np.cos(angle),y,.021*y/.67+x*np.sin(angle)]);colors.append(c)
  face([[-.008,0],[.008,0],[0,.69]],'bf9c45');face([[.005,.33],[-.17,.39],[-.078,.43]],'b39a4e');face([[.012,.48],[.19,.55],[.098,.59]],'c1a652')
  if detailed:
   face([[-.025,0],[.025,0],[0,1]],'c49438',True)
   for i in range(6):
    t=i*.115;side=1 if i%2 else -1;shoulder=[side*.16,t+.15];end=[side*.15,t+.31]
    face([[0,t],shoulder,end],'bf8a30' if side<0 else 'd6a644',True);face([[0,t],end,[0,t+.245]],'e5ba58' if side<0 else 'f1ca6d',True)
   face([[-.042,.8],[.041,.8],[0,1]],'e7be60',True)
  else:
   face([[0,0],[-.145,.43],[0,1]],'c49438',True);face([[0,0],[0,1],[.145,.55]],'e5ba58',True)
 return points,colors,np.arange(len(points))
with (out/'Wheat.bytes').open('wb') as f:
 pack(f,pos,rgba,ix);pack(f,*compact(True));pack(f,*compact(False));f.write(struct.pack('<i',len(tiles)))
 for n in tiles:
  a=n['extensions']['EXT_mesh_gpu_instancing']['attributes'];p=acc(a['TRANSLATION'])+n.get('translation',[0,0,0]);q=acc(a['ROTATION']);s=acc(a['SCALE'])
  vals=np.column_stack((p*[1,1,-1],q*[-1,-1,1,1],s)).astype('<f4');f.write(struct.pack('<i',len(vals)));f.write(vals.tobytes())
Image.open(source/'assets/meadow-day-clouds.webp').save(out/'MeadowClouds.png')
for f in (source/'assets/vehicle-covers').glob('*.webp'):Image.open(f).convert('RGB').save(out/(f.stem+'_car.jpg'),quality=94)
seed=9467;outbytes=bytearray()
for i in range(128**2):
 seed=(seed*1664525+1013904223)&0xffffffff;outbytes.extend([seed>>24,(seed>>14)&255,(seed>>2)&255])
Image.frombytes('RGB',(128,128),bytes(outbytes)).transpose(Image.Transpose.FLIP_TOP_BOTTOM).save(out/'RoadGrain.png')

