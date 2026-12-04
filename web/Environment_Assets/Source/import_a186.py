"""Fit the supplied A186 cabin profile and separate its painted lamp lenses."""
import io
import json
import struct
import sys
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image

source = ZipFile(sys.argv[1]).read('A186.glb')
size = struct.unpack_from('<I', source, 12)[0]
doc = json.loads(source[20:20 + size])
binary = bytearray(source[28 + size:])

def view(index):
    v = doc['bufferViews'][index]
    start = v.get('byteOffset', 0)
    return binary[start:start + v['byteLength']]

def accessor(index):
    a = doc['accessors'][index]
    dtype = {5123:'<u2', 5125:'<u4', 5126:'<f4'}[a['componentType']]
    return np.frombuffer(view(a['bufferView']), dtype, offset=a.get('byteOffset', 0)).reshape(a['count'], -1)

# Taper the upper cabin from the window sill. Apply the same warp to the
# painted body, window frames and separate tinted panes (all in body space).
sill, rise = .90, .453
for mesh in doc['meshes']:
    if mesh['name'] not in ('Coachwork', 'Window tint'):
        continue
    attrs = mesh['primitives'][0]['attributes']
    points, normals = (accessor(attrs[key]) for key in ('POSITION', 'NORMAL'))
    upper = points[:, 1] > sill
    x, y, z = points[upper].astype(float).T
    height = (y - sill) / rise
    # Pull the roof ends towards its centre, with a little extra fall at the rear.
    dz = -.040 * (z + .48)
    dy = -.018 + .008 * (z + .48)
    dx = -.024 * x
    points[upper] += np.column_stack((dx, dy, dz)) * height[:, None]

    # Inverse-transpose of the local deformation preserves the authored shading.
    jac = np.tile(np.eye(3), (len(x), 1, 1))
    jac[:, 0, 0] -= .024 * height
    jac[:, 0, 1] = dx / rise
    jac[:, 1, 1] += dy / rise
    jac[:, 1, 2] = .008 * height
    jac[:, 2, 1] = dz / rise
    jac[:, 2, 2] -= .040 * height
    fitted = np.linalg.solve(jac.transpose(0, 2, 1), normals[upper, :, None])[:, :, 0]
    normals[upper] = fitted / np.linalg.norm(fitted, axis=1, keepdims=True)
    for key, values in [('POSITION', points), ('NORMAL', normals)]:
        a = doc['accessors'][attrs[key]]
        offset = doc['bufferViews'][a['bufferView']]['byteOffset'] + a.get('byteOffset', 0)
        binary[offset:offset + values.nbytes] = values.tobytes()
    bounds = doc['accessors'][attrs['POSITION']]
    bounds.update(min=points.min(axis=0).tolist(), max=points.max(axis=0).tolist())

body = next(m for m in doc['meshes'] if m['name'] == 'Coachwork')
primitive, = body['primitives']
attributes = primitive['attributes']
triangles = accessor(primitive['indices']).reshape(-1, 3)
xyz = accessor(attributes['POSITION'])[triangles].mean(axis=1)
uv = accessor(attributes['TEXCOORD_0'])[triangles].mean(axis=1) % 1
finish = doc['materials'][primitive['material']]
tex = finish['pbrMetallicRoughness']['baseColorTexture']['index']
paint = doc['images'][doc['textures'][tex]['source']]
image = np.asarray(Image.open(io.BytesIO(view(paint['bufferView']))).convert('RGB'))
colors = image[(uv[:,1]*image.shape[0]).astype(int), (uv[:,0]*image.shape[1]).astype(int)]
x, y, z = xyz.T
head = (z > 1.75) & (y > .5) & (y < .68) & ((colors == [204,215,191]).all(axis=1) | (colors == [237,243,213]).all(axis=1))
tail = (z < -1.90) & (y > .51) & (y < .73) & ((colors == [239,72,66]).all(axis=1) | (colors == [195,49,50]).all(axis=1))
amber = (z < -1.90) & (y > .51) & (y < .73) & (colors == [255,181,34]).all(axis=1)
assert all((mask & (x < 0)).any() and (mask & (x > 0)).any() for mask in [head, tail, amber])
body['primitives'] = []
for name,mask in [('Coachwork',~(head|tail|amber)),('A186 headlight',head),('A186 brake light',tail),('A186 amber tail',amber)]:
    indices = triangles[mask].flatten()
    binary.extend(bytes(-len(binary)%4))
    offset = len(binary)
    binary.extend(indices.tobytes())
    bv = len(doc['bufferViews'])
    doc['bufferViews'].append(dict(buffer=0,byteOffset=offset,byteLength=indices.nbytes,target=34963))
    acc = len(doc['accessors'])
    doc['accessors'].append(dict(bufferView=bv,componentType=doc['accessors'][primitive['indices']]['componentType'],
                                 count=int(indices.size),type='SCALAR',min=[int(indices.min())],max=[int(indices.max())]))
    mat = primitive['material']
    if name != 'Coachwork':
        mat=len(doc['materials'])
        doc['materials'].append(dict(finish,name=name))
    body['primitives'].append(dict(primitive,indices=acc,material=mat))
binary.extend(bytes(-len(binary)%4))
doc['buffers'][0]['byteLength']=len(binary)
header=json.dumps(doc,separators=(',',':')).encode()
header+=b' '*(-len(header)%4)
out=struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(binary),len(header),b'JSON')+header+struct.pack('<I4s',len(binary),b'BIN\0')+binary
(Path(__file__).resolve().parents[2]/'dist/assets/a186.glb').write_bytes(out)
print(f'{head.sum()} headlight and {tail.sum()} red and {amber.sum()} amber tail-light triangles')
