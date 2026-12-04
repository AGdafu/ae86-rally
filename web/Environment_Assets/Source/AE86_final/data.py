from pathlib import Path
import struct,json,numpy as np,io,collections
from PIL import Image
p=Path(__file__).with_name('coachwork-base.glb');f=p.open('rb');f.seek(12);size,_=struct.unpack('<II',f.read(8));g=json.loads(f.read(size));size,_=struct.unpack('<II',f.read(8));binary=bytearray(f.read(size))
def attr(i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];s={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];dt=np.dtype({5123:'<u2',5125:'<u4',5126:'<f4',5121:'u1'}[a['componentType']]);return np.ndarray((a['count'],s),dt,binary,v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',s*dt.itemsize),dt.itemsize))
def geo(pr):
 at=pr['attributes'];ii=attr(pr['indices']).reshape(-1,3);return attr(at['POSITION'])[ii],ii
def parts(t):
 v,inv=np.unique(np.round(t.reshape(-1,3),4),axis=0,return_inverse=True);ids=inv.reshape(-1,3);parent=list(range(len(v)))
 def root(i):
  while i!=parent[i]:parent[i]=parent[parent[i]];i=parent[i]
  return i
 for i,j,k in ids:parent[root(j)]=root(i);parent[root(k)]=root(i)
 return np.array([root(i) for i in ids[:,0]])
pr=g['meshes'][0]['primitives'][0];t,idx=geo(pr);lab=parts(t)
