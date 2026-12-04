"""Bake the four original glTF scenes into spatial batches for the Unity player."""
from pathlib import Path
from collections import defaultdict
import json, struct
import numpy as np
from PIL import Image
from io import BytesIO

root = Path(__file__).resolve().parents[2]
art = root/'Assets/OriginalCourses'
out = root/'Assets/FullGame'
ident = np.eye(4)
dtype = np.dtype([('p','<f4',3),('n','<f4',3),('uv','<f4',2),('color','u1',4)])
mirror = np.array([1,1,-1])

def matrix(node):
    if 'matrix' in node:
        return np.array(node['matrix']).reshape(4,4).T
    x,y,z,w = node.get('rotation',(0,0,0,1))
    m = np.eye(4)
    m[:3,:3] = np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])*node.get('scale',(1,1,1))
    m[:3,3]=node.get('translation',(0,0,0))
    return m

def read_scene(file, chunks):
    raw=file.read_bytes()
    size=struct.unpack_from('<I',raw,12)[0]
    g=json.loads(raw[20:20+size]); data=memoryview(raw)[28+size:]
    def view(i):
        v=g['bufferViews'][i]; start=v.get('byteOffset',0)
        return data[start:start+v['byteLength']]
    def attr(i):
        a=g['accessors'][i]
        typ=np.dtype({5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1',5122:'<i2'}[a['componentType']])
        count={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        v=g['bufferViews'][a['bufferView']]
        arr=np.ndarray((a['count'],count),typ,view(a['bufferView']),a.get('byteOffset',0),strides=(v.get('byteStride',typ.itemsize*count),typ.itemsize))
        return arr.astype(float)/np.iinfo(typ).max if a.get('normalized') else arr
    for i,t in enumerate(g.get('textures',[])):
        img=g['images'][t['source']]
        Image.open(BytesIO(view(img['bufferView']))).convert('RGBA').save(out/(file.stem+'_tex'+str(i)+'.png'))
    def append(pos,norm,uv,rgba,indices,texture):
        verts=np.empty(len(pos),dtype=dtype)
        verts['p']=pos*mirror; verts['n']=norm*mirror; verts['uv']=uv; verts['color']=rgba
        tri=indices.reshape(-1,3)[:,[0,2,1]]
        if not len(tri): return
        if np.ptp(pos[:,[0,2]],axis=0).max()<44:
            loc=np.floor(pos.mean(axis=0)[[0,2]]/48).astype(int)
            chunks[(texture,*loc)].append((verts,tri.ravel())); return
        centers=pos[tri].mean(axis=1)
        keys=np.floor(centers[:,0]/48).astype(int)*10000+np.floor(centers[:,2]/48).astype(int)+5000
        for k in np.unique(keys):
            ids,ix=np.unique(tri[keys==k].ravel(),return_inverse=True)
            chunks[(texture,k//10000,k%10000-5000)].append((verts[ids],ix))
    def traverse(i,parent):
        n=g['nodes'][i]; m=parent@matrix(n)
        for child in n.get('children',[]): traverse(child,m)
        if 'mesh' not in n: return
        inst=n.get('extensions',{}).get('EXT_mesh_gpu_instancing',{}).get('attributes')
        if inst:
            if 'Wheat' not in n.get('name',''): raise ValueError(n.get('name'))
            return  # Field transforms and detail meshes are imported by original_fields.py.
        for pr in g['meshes'][n['mesh']]['primitives']:
            a=pr['attributes']; p=attr(a['POSITION']); pos=p@m[:3,:3].T+m[:3,3]
            if '_COURSECOORD' in a:
                rgb=attr(a['COLOR_0']); normal=attr(a['NORMAL'])@np.linalg.pinv(m[:3,:3])
                vertices=np.column_stack([pos*mirror,normal*mirror,rgb,attr(a['_COURSECOORD']),attr(a['_BANKROCK'])]).astype('<f4')
                ix=attr(pr['indices']).reshape(-1,3)[:,[0,2,1]].astype('<i4')
                (root/'NativeSource/FullGame/fir-land.batch').write_bytes(struct.pack('<ii',len(p),ix.size)+vertices.tobytes()+ix.tobytes())
                continue
            normals=attr(a['NORMAL'])@np.linalg.pinv(m[:3,:3]) if 'NORMAL' in a else np.tile([0,1,0],(len(p),1))
            normals=normals/np.maximum(1e-9,np.linalg.norm(normals,axis=1,keepdims=True))
            uv=attr(a['TEXCOORD_0']).copy() if 'TEXCOORD_0' in a else np.zeros((len(p),2))
            uv[:,1]=1-uv[:,1]
            color=np.ones((len(p),4))
            if 'COLOR_0' in a:
                co=attr(a['COLOR_0']); color[:,:co.shape[1]]=co
            mat=g['materials'][pr.get('material',0)].get('pbrMetallicRoughness',{})
            color*=mat.get('baseColorFactor',[1,1,1,1])
            color[:,:3]=np.where(color[:,:3]<=.0031308,color[:,:3]*12.92,1.055*np.maximum(color[:,:3],0)**(1/2.4)-.055)
            texture=file.stem+'_tex'+str(mat['baseColorTexture']['index']) if 'baseColorTexture' in mat else ''
            ix=attr(pr['indices']).ravel() if 'indices' in pr else np.arange(len(p))
            append(pos,normals,uv,np.clip(color*255,0,255).astype('u1'),ix,texture)
    for node in g['scenes'][g.get('scene',0)]['nodes']:traverse(node,ident)

for name in ['monza_stylized','fir_pass','countryside','alpine_snow']:
    chunks=defaultdict(list)
    for file in [art/(name+'.glb'),art/(name+'-props.glb')]:
        if file.exists():read_scene(file,chunks)
    with (root/'NativeSource/FullGame'/(name+'.batch')).open('wb') as f:
        f.write(struct.pack('<i',len(chunks)))
        for (texture,x,z),parts in chunks.items():
            tag=texture.encode();f.write(struct.pack('<i',len(tag)));f.write(tag)
            vertices=np.concatenate([v for v,ix in parts]); offs=0; inds=[]
            for v,ix in parts:inds.append(ix.astype('i4')+offs);offs+=len(v)
            f.write(struct.pack('<ii',len(vertices),sum(len(ix) for ix in inds)));f.write(vertices.tobytes());f.write(np.concatenate(inds).astype('<i4').tobytes())
    print(name,len(chunks),flush=True)

