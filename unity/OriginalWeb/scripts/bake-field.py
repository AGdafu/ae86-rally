"""Bake the countryside scenery and three independently loadable instanced crops."""
from pathlib import Path
from collections import defaultdict
from bisect import bisect_right
from copy import deepcopy
import json
import math
import random
import struct
import io
from PIL import Image

root = Path(__file__).resolve().parents[1] / "dist/assets"
source = (root / "stages/countryside.glb").read_bytes()
size = struct.unpack_from("<I", source, 12)[0]
art = json.loads(source[20:20 + size])
binary = memoryview(source)[28 + size:]
output = root / "field"
output.mkdir(exist_ok=True)

class Asset:
    def __init__(self):
        self.buffer = bytearray()
        self.doc = dict(asset=art["asset"], scene=0, scenes=[{"nodes": []}], nodes=[],
                        meshes=[], materials=art["materials"], bufferViews=[], accessors=[])
        self.copied = {}

    def accessor(self, data, desc):
        self.buffer.extend(b"\0" * (-len(self.buffer) % 4))
        views = self.doc["bufferViews"]
        views.append(dict(buffer=0, byteOffset=len(self.buffer), byteLength=len(data)))
        self.buffer.extend(data)
        self.doc["accessors"].append(dict(desc, bufferView=len(views)-1))
        return len(self.doc["accessors"])-1

    def copy_accessor(self, i):
        if i not in self.copied:
            self.copied[i] = self.accessor(raw(i), art["accessors"][i])
        return self.copied[i]

    def mesh(self, mesh):
        entry = deepcopy(mesh)
        for prim in entry["primitives"]:
            prim["attributes"] = {k: self.copy_accessor(i) for k,i in prim["attributes"].items()}
            prim["indices"] = self.copy_accessor(prim["indices"])
        self.doc["meshes"].append(entry)
        return len(self.doc["meshes"])-1

    def floats(self, rows):
        width = len(rows[0])
        data = b"".join(struct.pack("<"+"f"*width, *row) for row in rows)
        return self.accessor(data, dict(componentType=5126, count=len(rows), type=f"VEC{width}",
                                        min=list(map(min,zip(*rows))), max=list(map(max,zip(*rows)))))

    def node(self, node):
        self.doc["scenes"][0]["nodes"].append(len(self.doc["nodes"]))
        self.doc["nodes"].append(node)

    def write(self,name):
        self.doc["buffers"] = [dict(byteLength=len(self.buffer))]
        doc = json.dumps(self.doc,separators=(",",":")).encode()
        doc += b" " * (-len(doc)%4)
        self.buffer.extend(b"\0" * (-len(self.buffer)%4))
        header = struct.pack("<4s4I", b"glTF", 2, 28+len(doc)+len(self.buffer),len(doc),0x4E4F534A)
        (output / name).write_bytes(header+doc+struct.pack("<II",len(self.buffer),0x004E4942)+self.buffer)

def raw(i):
    v=art["bufferViews"][art["accessors"][i]["bufferView"]]
    start=v.get("byteOffset",0)
    return binary[start:start+v["byteLength"]]

art_dir = Path(__file__).parent / "field-art"
def vertices(name):
    mesh = next(m for m in art["meshes"] if m["name"] == name)
    return list(struct.iter_unpack("<3f",raw(mesh["primitives"][0]["attributes"]["POSITION"])))

left = vertices("ShoulderLeft")[0::4]
right = vertices("ShoulderRight")[3::4]
verges = defaultdict(list)
for x,_,z in left[::4]+right[::4]:
    verges[math.floor(x/32),math.floor(z/32)].append((x,z))

def terrain_palette(prim):
    colors = struct.iter_unpack("<3f",raw(prim["attributes"]["COLOR_0"]))
    rows = []
    for (x,_,z),(r,g,b) in zip(vertices("Terrain"),colors):
        cx,cz = math.floor(x/32),math.floor(z/32)
        gap = min(((x-px)**2+(z-pz)**2 for i in range(cx-1,cx+2) for j in range(cz-1,cz+2)
                   for px,pz in verges.get((i,j),())),default=32**2)
        t = min(1,max(0,(math.sqrt(gap)-7)/24))
        blend = t*t*(3-2*t)*min(1,max(0,(r-b-.045)/.15))
        # Lighten the ochre with a warm sand tone, retaining the baked relief.
        rows.append(tuple(c+(target-c)*.37*blend for c,target in zip((r,g,b),(.70,.51,.29))))
    return rows

base = Asset()
copied_meshes = {}
obstacles = []
for node in art["nodes"]:
    i = node["mesh"]
    mesh = art["meshes"][i]
    if mesh["name"] == "CompactWheatA":
        continue
    if i not in copied_meshes:
        if mesh["name"] == "Terrain":
            prim = mesh["primitives"][0]
            base.copied[prim["attributes"]["COLOR_0"]] = base.floats(terrain_palette(prim))
        copied_meshes[i] = base.mesh(mesh)
    base.node(dict(node,mesh=copied_meshes[i]))
    if mesh["name"].startswith(("Barn","Farmhouse","Rock","Bale","HayBlock","Bush")):
        bounds = art["accessors"][mesh["primitives"][0]["attributes"]["POSITION"]]
        sx,_,sz = node["scale"]
        radius = max(sx*(bounds["max"][0]-bounds["min"][0]),sz*(bounds["max"][2]-bounds["min"][2]))*.5
        x,_,z = node["translation"]
        obstacles.append((x,z,(radius+.45)**2))
base.write("scenery.glb")

def add_batches(asset,mesh,name,instances,cell):
    groups=defaultdict(list)
    for trs in instances:
        x,_,z=trs[0]
        key = (math.floor(x/cell),math.floor(z/cell)) if cell else (0,0)
        groups[key].append(trs)
    for (x,z),group in groups.items():
        attrs={k:asset.floats(rows) for k,rows in zip(("TRANSLATION","ROTATION","SCALE"),zip(*group))}
        asset.node(dict(name=f"{name}_{x}_{z}",mesh=mesh,extensions={"EXT_mesh_gpu_instancing":{"attributes":attrs}}))

# Plant on the outer edge of each authored shoulder. Both shoulder strips use
# the same longitudinal samples, including the closing segment of the lap.
heights = {(x,z):y for x,y,z in vertices("Terrain")}
xs = sorted({x for x,z in heights})
zs = sorted({z for x,z in heights})

def ground(x,z):
    i,j = bisect_right(xs,x)-1,bisect_right(zs,z)-1
    a,b = xs[i:i+2]
    c,d = zs[j:j+2]
    u,v = (x-a)/(b-a),(z-c)/(d-c)
    h00,h10,h01 = heights[a,c],heights[b,c],heights[a,d]
    if u+v<=1:
        return h00+(h10-h00)*u+(h01-h00)*v
    return h10*(1-v)+h01*(1-u)+heights[b,d]*(u+v-1)

rng = random.Random(86)
candidates = [[],[],[]]
for edge,opposite in [(left,right),(right,left)]:
    phase = rng.uniform(0,math.tau)
    for i,(x,_,z) in enumerate(edge):
        finish = edge[(i+1)%len(edge)]
        # Vary the belt's width in short runs so yellow soil shows between stands.
        t = math.tau*i/len(edge)
        fullness = .5+.31*math.sin(47*t+phase)+.19*math.sin(73*t-phase)
        for row,offset in enumerate([1.45,2.8,4.1,5.0]):
            if row>=2 and rng.random()>.20+.77*fullness:
                continue
            along = rng.uniform(.08,.92)
            px,pz = x+along*(finish[0]-x),z+along*(finish[2]-z)
            other = opposite[i]
            next_other = opposite[(i+1)%len(edge)]
            dx = px-(other[0]+along*(next_other[0]-other[0]))
            dz = pz-(other[2]+along*(next_other[2]-other[2]))
            width = math.hypot(dx,dz)
            depth = offset + .40*math.sin(18*t+phase) + rng.uniform(-.40,.40)
            px += depth*dx/width
            pz += depth*dz/width
            if any((px-ox)**2+(pz-oz)**2 < r2 for ox,oz,r2 in obstacles):
                continue
            yaw = rng.uniform(0,math.tau)
            h = rng.uniform(1.06,1.29)
            w = rng.uniform(1.02,1.22)
            trs = ((px,ground(px,pz)-.02,pz),(0,math.sin(yaw/2),0,math.cos(yaw/2)),(w,h,w))
            level = 0 if row==0 or (row==1 and i%2==0) else (1 if row==1 or (row==2 and i%2==1) else 2)
            candidates[level].append(trs)

# Place the low tier first. Later tiers fill its gaps without moving existing clumps.
tiers = []
planted = []
cells = defaultdict(list)
spacing = 1.05
for layer in candidates:
    rng.shuffle(layer)
    for trs in layer:
        (x,_,z),_,_ = trs
        cx,cz = math.floor(x/spacing),math.floor(z/spacing)
        if any((x-px)**2+(z-pz)**2<spacing**2
               for i in range(cx-1,cx+2) for j in range(cz-1,cz+2)
               for px,pz in cells.get((i,j),())):
            continue
        cells[cx,cz].append((x,z))
        planted.append(trs)
    tiers.append(planted.copy())

atlas=Image.open(art_dir/"straight-pale.png").convert("RGBA")
for plants,(name,res) in zip(tiers,[("low",256),("medium",384),("high",512)]):
    asset=Asset()
    asset.doc["materials"]=deepcopy(art["materials"])+[{
        "name":"Straight pale wheat","doubleSided":True,"alphaMode":"MASK","alphaCutoff":.29,
        "pbrMetallicRoughness":{"baseColorTexture":{"index":0},"metallicFactor":0,"roughnessFactor":1}}]
    image=io.BytesIO()
    scaled = atlas.resize((res,res),Image.Resampling.LANCZOS)
    # Mip filtering samples both sides of the mask. Carry straw RGB through
    # the transparent texels instead of letting transparent black form a rim.
    pixels = scaled.load()
    for y in range(res):
        height = 1-y/(res-1)
        for x in range(res):
            r,g,b,a = pixels[x,y]
            if a<12:
                r,g,b = 184+32*height,157+26*height,98+24*height
            pixels[x,y] = (round(r*(.75+.15*height)),round(g*(.77+.14*height)),round(b*(.78+.14*height)),a)
    scaled.save(image,"PNG")
    png=image.getvalue()
    asset.doc["bufferViews"].append(dict(buffer=0,byteOffset=0,byteLength=len(png)))
    asset.buffer.extend(png)
    asset.doc.update(images=[dict(bufferView=0,mimeType="image/png")],textures=[dict(source=0,sampler=0)],
                     samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)],
                     extensionsUsed=["EXT_mesh_gpu_instancing"],extensionsRequired=["EXT_mesh_gpu_instancing"])
    xyz=[];uv=[];normals=[]
    for x,z in [(1,0),(0,1)]:
        for u,v in [(0,0),(0,1),(1,0),(1,0),(0,1),(1,1)]:
            xyz.append(((u-.5)*1.58*x,1.15-v*1.19,(u-.5)*1.58*z))
            uv.append((u,v))
            tilt = (u-.5)*(.84+.60*v)
            inv = 1/math.sqrt(1+tilt*tilt)
            normals.append((tilt*x*inv,inv,tilt*z*inv))
    attrs={"POSITION":asset.floats(xyz),"NORMAL":asset.floats(normals),"TEXCOORD_0":asset.floats(uv)}
    asset.doc["meshes"].append(dict(name="StraightWheat",primitives=[dict(attributes=attrs,material=1)]))
    add_batches(asset,0,"Wheat",plants,88)
    asset.write(name+".glb")
    print(name,len(plants))
