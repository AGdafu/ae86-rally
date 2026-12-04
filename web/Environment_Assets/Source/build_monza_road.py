"""Bake Monza's flush, coloured road mesh. Requires Shapely >=2.1 and NumPy."""
import json
import math
import subprocess
from pathlib import Path

import numpy as np
from shapely import constrained_delaunay_triangles
from shapely.geometry import LineString, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from build import GLB, Shape, rgb

project = Path(__file__).resolve().parents[2]
sample = """
import {MONZA_TRAINING as track, trainingKerbs, pitOutline, trainingLevels} from './dist/mountain-stage.js'
import * as T from 'three'
import {monzaRim} from './dist/monza-envelope.js'
const curve=new T.CatmullRomCurve3(track.points.map(([x,z])=>new T.Vector3(x,0,z)),true,'centripetal',.32)
const count=Math.ceil(curve.getLength()/.55)
const points=Array.from({length:count},(_,i)=>{
  const p=curve.getPointAt(i/count),v=curve.getTangentAt(i/count)
  return [p.x,p.z,v.z,-v.x]
})
console.log(JSON.stringify({points,length:curve.getLength(),trainingKerbs,pitOutline,levels:trainingLevels(),monzaRim}))
"""
data = json.loads(subprocess.check_output(['node','--input-type=module','-e',sample], cwd=project))
points = np.array(data['points'])
length = data['length']
levels = np.array(data['levels'])
outline = Polygon(data['monzaRim'])
lane = LineString([*points[:,:2],points[0,:2]]).simplify(.014)
apron = Polygon(data['pitOutline'])
asphalt = lane.buffer(6.9)
# Follow the main straight as it swings east past the garages. The pit aisle stays on its right.
splitter=LineString([(10.6,-72),(10.6,-50),(10.8,-19),(11.5,5),(13.2,30),(15.1,51),(18.0,73)]).buffer(.48)

def at(m, offset):
    k = (m % length) * len(points) / length
    i = int(k)
    v = points[i]*(1-(k-i))+points[(i+1)%len(points)]*(k-i)
    return v[:2]+offset*v[2:]/np.linalg.norm(v[2:])

def band(start, end, left, right):
    along = np.linspace(start,end,max(2,math.ceil((end-start)/.7)+1))
    return Polygon([*(at(m,left) for m in along),*(at(m,right) for m in along[::-1])]).buffer(0)

white, red, runoff, dark = [], [], [], []
for a,b,side in data['trainingKerbs']:
    start,end=a*length,b*length
    runoff.append(band(start,end,side*8.8,side*13.2))
    for k,m in enumerate(np.arange(start,end,2.3)):
        (white if k%2 else red).append(band(m,min(m+2.3,end),side*6.90,side*7.87))
    for m in np.arange(start,end-3.4,6.4):
        white.append(Polygon([at(m,side*8.9),at(m+.56,side*8.9),
                              at(m+3.4,side*13.1),at(m+2.84,side*13.1)]))
# Draw a single outside edge through both junctions. Inside it, one rounded blue
# island describes the split instead of three intersecting outlines around the wall.
link=Polygon([(4,-81),(15,-76),(20,-65),(22,68),(19,79),(15,82),
              (7,67),(1,30),(-.2,-45),(1,-71)])
paving=asphalt.union(apron).union(link)
guide=lane.buffer(6.20).union(apron.buffer(-.30)).union(link)
white.append(guide.boundary.buffer(.115))
median=Polygon([(10.6,-76.8),(12.5,-68),(12.5,-25),(12.8,2),(14.0,28),
                (16.2,51),(18.9,70),(18.55,77.3),(16.2,72.8),(13.0,62),
                (10.4,48),(8.5,31),(6.9,5),(6.85,-48),(7.7,-67)]).buffer(.35).buffer(-.16)
white.append(median.boundary.buffer(.12))
for z in [48,54,60,66,72]:
    stripe=LineString([(6,z-4),(24,z+4)]).buffer(.17,cap_style='flat')
    white.append(stripe.intersection(median.buffer(-.46)).difference(splitter.buffer(.65)))
# Progressively shorter groups near the outside edge provide a braking reference.
for apex,side in [(.228,-1),(.62,1),(.81,-1)]:
    for distance,count in [(52,3),(34,2),(18,1)]:
        for j in range(count):
            m=apex*length-distance+j*1.15
            white.append(band(m,m+.34,side*5.15,side*6.12).difference(apron))
for x,z,dx,dz in [(13,-78,.80,.60),(18,-69,.46,.89),(22,67,-.10,.995),(20,77,-.48,.88)]:
    arrow=[(-.17,-1.65),(.17,-1.65),(.17,.20),(.78,.20),(0,1.55),(-.78,.20),(-.17,.20)]
    white.append(Polygon([(x+side*dz+ahead*dx,z-side*dx+ahead*dz) for side,ahead in arrow]))
for i in range(9):
    m=-(i+1)*5.2
    lateral=(-1 if i%2 else 1)*3.1
    white.extend([band(m+1.08,m+1.22,lateral-.92,lateral+.92),
                  band(m-.2,m+1.15,lateral-.96,lateral-.83),
                  band(m-.2,m+1.15,lateral+.83,lateral+.96)])
for i in range(16):
    for j in range(2):
        (white if (i+j)%2 else dark).append(band(j*.46,(j+1)*.46,-6.64+i*.83,-6.64+(i+1)*.83))

# The surface types and paint partition the same sheet, with no stacked coplanar meshes.
runout=unary_union(runoff)
# Fill the shoulder right up to the same outline used by the barriers.
enclosure=unary_union([lane.buffer(9.35),apron.buffer(.85),runout.buffer(.65)])
enclosure=enclosure.buffer(1.0).buffer(-1.0).simplify(.07,preserve_topology=True)
enclosure=Polygon(enclosure.exterior,[r for r in enclosure.interiors if Polygon(r).area>10]).difference(splitter)
assert enclosure.geom_type=='Polygon' and len(enclosure.interiors)==2
regions=[('e9e7d7',unary_union(white)),('b95147',unary_union(red)),('29373c',unary_union(dark)),
         ('328583',median),('47555d',paving),('328583',enclosure),('a3aeb0',outline)]
remaining=outline
tiles={}
total=0
cuts=[outline.bounds[1],*[z for z,y in levels[1:-1] if -164<z<-45],outline.bounds[3]]
for tint,region in regions:
    patch=remaining.intersection(region)
    remaining=remaining.difference(region)
    color=rgb(tint)
    for low,high in zip(cuts,cuts[1:]):
        slab=patch.intersection(box(-219,low,219,high))
        for tri in constrained_delaunay_triangles(slab).geoms:
            center=tri.centroid
            tile=(math.floor(center.x/150),math.floor(center.y/150))
            if tile not in tiles:tiles[tile]=(Shape(),{})
            shape,vertices=tiles[tile]
            pts=list(tri.exterior.coords)[:3]
            if tri.area<1e-10:continue
            if tri.exterior.is_ccw:pts.reverse()
            total+=tri.area
            for x,z in pts:
                key=(tint,round(x,6),round(z,6))
                if key not in vertices:
                    vertices[key]=len(shape.p)
                    shape.p.append((x,float(np.interp(z,levels[:,0],levels[:,1])),z))
                    shape.c.append(color)
                shape.i.append(vertices[key])
assert abs(total-outline.area)<.002, (total,outline.area)
asset=GLB()
for (i,j),(shape,_) in tiles.items():
    name=f'CityRoad_{i}_{j}'
    mesh=asset.mesh(name,shape)
    positions=np.array(shape.p)
    slope=np.gradient(levels[:,1],levels[:,0])
    nz=-np.interp(positions[:,2],levels[:,0],slope)
    normals=np.column_stack((np.zeros(len(nz)),np.ones(len(nz)),nz))
    normals/=np.linalg.norm(normals,axis=1)[:,None]
    asset.doc['meshes'][mesh]['primitives'][0]['attributes']['NORMAL']=asset.array(normals)
    asset.node(name,mesh)
asset.save(project/'dist/assets/monza-city-road.glb')
print(f'{sum(len(g.i)//3 for g,_ in tiles.values())} triangles, {total:.2f} square metres')

wall=enclosure.buffer(.50).difference(enclosure)
shape=Shape()
for patch in wall.geoms if wall.geom_type=='MultiPolygon' else [wall]:
    patch=orient(patch.simplify(.018,preserve_topology=True),sign=1).segmentize(3.2)
    divider=patch.bounds[2]<20 and patch.bounds[0]>4
    for ring in [patch.exterior,*patch.interiors]:
        for i,(a,b) in enumerate(zip(ring.coords,ring.coords[1:])):
            x,z=a;ex,ez=b
            y=float(np.interp(z,levels[:,0],levels[:,1]));ey=float(np.interp(ez,levels[:,0],levels[:,1]))
            # Alternating panels at the divider tips remain legible on approach.
            band_color=('eeaa42' if i%2 else '303f4b') if divider and (z<patch.bounds[1]+8 or z>patch.bounds[3]-8) else ('2d8088' if divider or i%8<3 else '9eabb1')
            for low,high,tint in [(-.20,.18,'4a5660'),(.18,.76,'bac4c6'),(.76,.96,band_color),(.96,1.05,'677985')]:
                shape.poly([(x,y+low,z),(x,y+high,z),(ex,ey+high,ez),(ex,ey+low,ez)],rgb(tint))
    for tri in constrained_delaunay_triangles(patch).geoms:
        pts=list(tri.exterior.coords)[:3]
        if tri.exterior.is_ccw:pts.reverse()
        shape.poly([(x,float(np.interp(z,levels[:,0],levels[:,1]))+1.05,z) for x,z in pts],rgb('c3cdd0'))
    print('Barrier footprint',tuple(round(v,1) for v in patch.bounds),'pit divider' if divider else '')
barrier=GLB()
barrier.node('MonzaContinuousWalls',barrier.mesh('MonzaContinuousWalls',shape))
barrier.save(project/'dist/assets/monza-barriers.glb')
