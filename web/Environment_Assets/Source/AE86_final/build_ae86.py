from data import *
import math
# Keep shared GLB ranges immutable; append compact replacement primitives.
out=bytearray(binary)
def buffer(b):
 out.extend(bytes(-len(out)%4));o=len(out);out.extend(b);g['bufferViews'].append(dict(buffer=0,byteOffset=o,byteLength=len(b)));return len(g['bufferViews'])-1
def att(a):
 a=np.array(a,dtype='<f4');s=a.shape[1];g['accessors'].append(dict(bufferView=buffer(a.tobytes()),componentType=5126,count=len(a),type={2:'VEC2',3:'VEC3'}[s],min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist()));return len(g['accessors'])-1
def linear(c):
 v=int(c,16)/255;return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
def color(h):return [linear(h[i:i+2]) for i in (0,2,4)]
def material(name):
 g['materials'].append(dict(name=name,pbrMetallicRoughness=dict(metallicFactor=.10,roughnessFactor=.65)));return len(g['materials'])-1
class Shape:
 def __init__(self):self.p=[];self.n=[];self.c=[]
 def poly(self,vs,h,inside):
  for i in range(1,len(vs)-1):
   a,b,c=np.array([vs[0],vs[i],vs[i+1]],dtype=float);n=np.cross(b-a,c-a);mag=np.linalg.norm(n)
   if mag<.00000001:continue
   if np.dot(n,(a+b+c)/3-inside)<0:b,c=c,b;n=-n
   self.p.extend([a,b,c]);self.n.extend([n/mag]*3);self.c.extend([color(h)]*3)
 def loft(self,rings,colors,cap):
  for a,b in zip(rings,rings[1:]):
   mid=np.mean([*a,*b],axis=0)
   for i in range(len(a)):
    j=(i+1)%len(a);self.poly([a[i],a[j],b[j],b[i]],colors[i],mid)
  for end,adj in [(rings[0],rings[1]),(rings[-1],rings[-2])]:self.poly(end,cap,np.mean(adj,axis=0))
 def prim(self,mat):return dict(attributes=dict(POSITION=att(self.p),NORMAL=att(self.n),COLOR_0=att(self.c)),material=mat)
def texture(im,name):
 s=io.BytesIO();im.save(s,'PNG');g['images'].append(dict(bufferView=buffer(s.getvalue()),mimeType='image/png',name=name));g['textures'].append(dict(source=len(g['images'])-1,sampler=sampler));return {'index':len(g['textures'])-1}
sampler=len(g['samplers']);g['samplers'].append(dict(magFilter=9728,minFilter=9985,wrapS=33071,wrapT=33071))
# Remove both the old slab by the muffler and the thin floating strip above it.
# Coachwork is flattened across the width and meets the glass seal at z=-1.569.
body=g['meshes'][0]['primitives'];orig=body[0];pos=attr(orig['attributes']['POSITION'])[idx].copy();norm=attr(orig['attributes']['NORMAL'])[idx].copy();uv=attr(orig['attributes']['TEXCOORD_0'])[idx].copy()
# Shorten the projecting tailpipe and keep the sidewall and bore concentric.
pipe=np.isin(lab,[1411,1419]); pos[pipe,:,0]=-.516+(pos[pipe,:,0]+.516)*.92
pos[pipe,:,1]=.197+(pos[pipe,:,1]-.197)*.92
pos[pipe,:,2]+=np.clip((-pos[pipe,:,2]-1.78)/.218,0,1)*.028
for i in np.where(lab==1006)[0]:
 for v in pos[i]:
  x,y,z=v
  if z < -1.68 and y < .35:
   inset=np.clip((-z-1.68)/.21,0,1)*np.clip((.35-y)/.095,0,1)
   v[2]+=.070*inset
   v[1]+=.048*inset
  if -1.915<z<-1.4:
   old=np.interp(z,[-1.91,-1.78,-1.645,-1.526,-1.48,-1.379],[.813,.827,.841,.853,.858,.859])-.042*abs(x)
   gain=np.clip((y-old+.037)/.030,0,1)*np.clip((.855-abs(x))/.082,0,1)*np.clip((-1.41-z)/.12,0,1)
   target=.842+min(0,z+1.569)*.116-.0025*min(1,abs(x)/.73)**4
   v[1]+=(target-old)*gain
 if np.max(abs(pos[i]-t[i]))>.00003:
  n=np.cross(pos[i,1]-pos[i,0],pos[i,2]-pos[i,0]);nn=np.linalg.norm(n)
  if nn>1e-8:norm[i]=n/nn*(1 if np.dot(n,norm[i].mean(axis=0))>=0 else -1)
view=g['bufferViews'][g['images'][0]['bufferView']];atlas=np.asarray(Image.open(io.BytesIO(binary[view['byteOffset']:view['byteOffset']+view['byteLength']])).convert('RGB'))
uvm=uv.mean(axis=1)%1;rgb=atlas[(uvm[:,1]*atlas.shape[0]).astype(int),(uvm[:,0]*atlas.shape[1]).astype(int)]
cent=pos.mean(axis=1);paint=(lab==1006)&(cent[:,2]<-.50)&(np.abs(norm.mean(axis=1)[:,0])>.35)&np.all(rgb==[242,241,232],axis=1)
backPaint=(lab==1006)&(cent[:,2]<-1.77)&(norm.mean(axis=1)[:,2]<-.40)&np.all(rgb==[242,241,232],axis=1)
paint &= ~backPaint
keep=~np.isin(lab,[1088,1011,1117,2094,1489]); original=keep&~paint&~backPaint
def surface(mask,coords,mat):
 return dict(attributes=dict(POSITION=att(pos[mask].reshape(-1,3)),NORMAL=att(norm[mask].reshape(-1,3)),TEXCOORD_0=att(coords.reshape(-1,2))),material=mat)
body[:]=[surface(original,uv[original],0)]
# Pixel-shaded ivory quarter panels. Project in car space so both sides follow
# the same wheel arch, sill and tail-light recess across triangle boundaries.
from PIL import ImageDraw
# A single polygon follows the aft side of the wheel arch; the second describes the sill return.
im=Image.new('RGB',(32,18),'#f2f1e8')
draw=ImageDraw.Draw(im)
draw.polygon([(2,8),(5,8),(7,9),(9,11),(11,13),(12,15),(9,15),(8,13),(6,11),(3,10),(2,10)],fill='#d6d9d2')
draw.polygon([(2,13),(7,13),(10,15),(20,15),(23,14),(23,16),(3,16)],fill='#c5cbc5')
panel=material('AE86 ivory pixel quarter');g['materials'][panel]['pbrMetallicRoughness'].update(baseColorTexture=texture(im,'rear-quarter pixel shading'),metallicFactor=.02,roughnessFactor=.66)
q=pos[paint];body.append(surface(paint,np.stack([(q[:,:,2]+2)/1.67,(.98-q[:,:,1])/.94],axis=2),panel))
# Fold shadow beneath the hatch, lamp pockets and sill returns. Keep the central paint clean.
im=Image.new('RGB',(32,14),'#f2f1e8')
draw=ImageDraw.Draw(im)
# One folded shadow below each lamp and one broad recessed band above the valance.
for side in [-1,1]:
 def mirror(poly):return [(x if side<0 else 31-x,y) for x,y in poly]
 draw.polygon(mirror([(1,6),(9,6),(8,7),(2,7)]),fill='#d6d9d2')
draw.polygon([(1,9),(7,10),(24,10),(30,9),(30,12),(1,12)],fill='#c5cbc5')
rearMat=material('AE86 rear panel pixel shading');g['materials'][rearMat]['pbrMetallicRoughness'].update(baseColorTexture=texture(im,'hatch fold and lamp shadows'),roughnessFactor=.66,metallicFactor=.02)
q=pos[backPaint];body.append(surface(backPaint,np.stack([(q[:,:,0]+.87)/1.74,(.86-q[:,:,1])/.70],axis=2),rearMat))
# Pixel lenses each have their own small colour ramp and their own physical housing.
def lens(name,mat,x0,x1,y0,y1,zbase,slope,front,palette,cols,rows):
 im=Image.new('RGB',(cols,rows))
 for y in range(rows):
  for x in range(cols):
   band=[1,3,2,0,1,0][y%6];reflect=((x//2+2*(y//2))%5 in [0,3]);tone=min(4,band+reflect)
   im.putpixel((x,y),tuple(bytes.fromhex(palette[tone])))
 tex=texture(im,name);m=g['materials'][mat];m['pbrMetallicRoughness']=dict(baseColorTexture=tex,metallicFactor=.04,roughnessFactor=.42);m['emissiveTexture']=tex
 pts=[];ns=[];coord=[]
 for side in [-1,1]:
  def v(u,w):return [side*(x0+(x1-x0)*u),y1+(y0-y1)*w,zbase+slope*u]
  corners=[(0,0),(1,0),(1,1),(0,1)]
  for triIds in [(0,1,2),(0,2,3)]:
   seq=list(triIds);vs=np.array([v(*corners[i]) for i in seq]);n=np.cross(vs[1]-vs[0],vs[2]-vs[0])
   if n[2]*(1 if front else -1)<0:seq.reverse();n=-n
   pts.extend(v(*corners[i]) for i in seq);coord.extend(corners[i] for i in seq);ns.extend([n/np.linalg.norm(n)]*3)
 body.append(dict(attributes=dict(POSITION=att(pts),NORMAL=att(ns),TEXCOORD_0=att(coord)),material=mat))
lens('front reflector',2,.368,.724,.504,.647,1.800,-.002,True,['797f82','a0a5a2','c5c8bb','dedecd','f1ebd1'],14,6)
lens('red stop lens',3,.393,.674,.555,.662,-1.929,.002,False,['6a2229','82242d','9d2e36','b33d43','bf4b50'],10,4)
lens('amber signal',4,.674,.739,.555,.662,-1.927,.005,False,['8d512c','a05b2e','bb713a','ca8846','d39955'],3,4)
rev=material('AE86 reverse lens');lens('reverse cells',rev,.338,.393,.555,.662,-1.929,0,False,['757e7c','949b96','afb4a9','c4c7b9','d4d4c6'],2,4)
# Wrapped rear valance. The opening is cut into its lower edge around the real pipe.
shape=Shape()
xs=[-.825,-.775,-.68,-.594,-.577,-.546,-.486,-.455,-.438,-.29,.29,.68,.775,.825]
rings=[]
for x in xs:
 corner=np.clip((abs(x)-.68)/.145,0,1);back=-1.952+.123*corner**1.45
 notch=np.interp(x,[-.594,-.577,-.546,-.486,-.455,-.438],[0,.022,.052,.052,.022,0],left=0,right=0)
 low=.208+.047*corner+notch
 rings.append([[x,.359,back+.044],[x,.35,back+.011],[x,.321,back],[x,.313,back+.003],[x,low+.018,back+.011],[x,low,back+.024],[x,low+.014,back+.095],[x,.347,back+.107]])
shape.loft(rings,['505756','394140','626866','333a3a','41494a','242b2b','292f30','373e3d'],'343c3c')
# Shallow octagonal flange instead of a squared-off grey plate block.
def flange(w,h,r,z):
 return [[x,y+.546,z] for x,y in [(-w+r,-h),(w-r,-h),(w,-h+r),(w,h-r),(w-r,h),(-w+r,h),(-w,h-r),(-w,-h+r)]]
shape.loft([flange(.267,.085,.017,-1.908),flange(.256,.074,.015,-1.932)],['9ca5a2']*8,'aeb5af')
finish=material('AE86 satin trim');body.append(shape.prim(finish))
# Alternatives are separate glTF scenes; the default car has an unobstructed hatch.
assert g['nodes'][-1]['name']=='AE86_RaisedWing'
g['scenes'][0]['nodes'].remove(len(g['nodes'])-1);g['nodes'].pop();g['meshes'].pop()
def deck(x,z):return .842+min(0,z+1.569)*.116-.0025*min(1,abs(x)/.73)**4
def blade(s,stations,upper,lower):
 rings=[]
 for x,lead,trail,y,th in stations:
  c=lead-trail
  rings.append([[x,y,lead],[x,y+th*.55,lead-.2*c],[x,y+th,trail+.10*c],[x,y+th*.90,trail],[x,y+th*.46,trail-.003],[x,y-th*.27,lead-.22*c]])
 s.loft(rings,[upper,upper,upper,lower,lower,lower],lower)
def post(s,x,footZ,topZ,y,width,chord,finish):
 rings=[]
 for scale,z,level in [(1,footZ,None),(.70,(footZ+topZ)*.5,(deck(x,footZ)+y)/2),(.86,topZ,y)]:
  ring=[]
  for dx,dz in [(-1,1),(1,1),(1,-1),(-1,-1)]:
   px=x+dx*width*scale;pz=z+dz*chord*scale;ring.append([px,deck(px,pz)-.003 if level is None else level,pz])
  rings.append(ring)
 s.loft(rings,[finish]*4,finish)
wingMetal=material('AE86 pewter wing');g['materials'][wingMetal]['pbrMetallicRoughness'].update(metallicFactor=.36,roughnessFactor=.43)
for code in 'ABCD':
 s=Shape()
 if code=='A':
  # Low touring blade, laid over two inboard plinths; swept, tapered tips.
  blade(s,[(x,-1.716-.065*abs(x/.70)**2,-1.935+.046*abs(x/.70)**2, .979-.026*abs(x/.70)**3,.029) for x in [-.70,-.63,-.39,0,.39,.63,.70]],'494f51','292f32')
  for side in [-1,1]:post(s,side*.34,-1.753,-1.824,.984,.042,.063,'464b4b')
 if code=='D':
  # An ivory wedge with outboard, forward-rooted mounts. Taper the chord and
  # roll the tips into a downward bevel to match the hatch's side crease.
  stations=[(-.735,-1.805,-1.914,.987,.030),(-.674,-1.750,-1.947,1.015,.049),
            (-.50,-1.707,-1.937,1.024,.054),(0,-1.689,-1.916,1.024,.054),
            (.50,-1.707,-1.937,1.024,.054),(.674,-1.750,-1.947,1.015,.049),
            (.735,-1.805,-1.914,.987,.030)]
  blade(s,stations,'e4e3d9','909a96')
  for side in [-1,1]:
   post(s,side*.54,-1.725,-1.803,1.041,.036,.052,'c1c6bf')
 if code=='B':
  # A body-colour hoop; continuous shoulders rise out of the two hatch edges.
  stations=[(-.714,.814,.105),(-.712,.879,.11),(-.681,1.011,.11),(-.608,1.074,.106),(-.50,1.081,.10),(0,1.081,.10),(.50,1.081,.10),(.608,1.074,.106),(.681,1.011,.11),(.712,.879,.11),(.714,.814,.105)]
  stations=[(x,y-.095*max(0,min(1,(y-.814)/(.267))),half) for x,y,half in stations]
  rings=[]
  for j,(x,y,half) in enumerate(stations):
   prev=stations[max(0,j-1)];nxt=stations[min(len(stations)-1,j+1)];ax=nxt[0]-prev[0];ay=nxt[1]-prev[1];mag=math.hypot(ax,ay);nx,ny=-ay/mag,ax/mag;z=-1.805-.047*np.clip((y-.82)/.25,0,1)
   rings.append([[x+nx*d,y+ny*d,z+dz] for d,dz in [(.017,half),(.027,half*.72),(.035,-half*.78),(.026,-half),(-.010,-half),(-.019,half*.7)]])
  for ring in [rings[0],rings[-1]]:
   for v in ring:v[1]=deck(v[0],v[2])-.004
  s.loft(rings,['dadbd3','e5e5db','d7d9d3','aeb3af','858d8b','bfc4bd'],'b0b5ae')
 if code=='C':
  # Narrow brushed-metal gull wing on a flared central pedestal.
  stations=[(-.665,-1.840,-1.947,1.117,.017),(-.615,-1.812,-1.948,1.109,.024),
            (-.39,-1.758,-1.921,1.047,.025),(-.18,-1.731,-1.915,1.038,.026),
            (.18,-1.731,-1.915,1.038,.026),(.39,-1.758,-1.921,1.047,.025),
            (.615,-1.812,-1.948,1.109,.024),(.665,-1.840,-1.947,1.117,.017)]
  blade(s,stations,'9aa6aa','4c575d')
  rings=[]
  for w,z,d,y in [(.142,-1.745,.060,None),(.071,-1.775,.044,.927),(.145,-1.820,.046,1.050)]:
   ring=[]
   for u,v in [(-.78,1),(.78,1),(1,.5),(1,-.55),(.76,-1),(-.76,-1),(-1,-.55),(-1,.5)]:
    x=w*u;pz=z+v*d;ring.append([x,deck(x,pz)-.004 if y is None else y,pz])
   rings.append(ring)
  s.loft(rings,['4f5a5b']*8,'3c474b')
 g['meshes'].append(dict(name='Wing '+code,primitives=[s.prim(wingMetal if code=='C' else finish)]));g['nodes'].append(dict(name='Wing '+code,mesh=len(g['meshes'])-1));g['scenes'].append(dict(name='Wing'+code,nodes=[len(g['nodes'])-1]))
# Apply the signed-off fit to the ivory wing: rock it towards the chase
# camera around its upper mount, rake the posts back, then lower the blade.
access=next(m for m in g['meshes'] if m['name']=='Wing D')['primitives'][0]['attributes']
def wing_array(key):
 a=g['accessors'][access[key]]
 v=g['bufferViews'][a['bufferView']]
 return a,np.frombuffer(out,'<f4',count=3*a['count'],offset=v['byteOffset']).reshape(-1,3)
pa,pos=wing_array('POSITION');na,norm=wing_array('NORMAL');old=pos.copy()
blade=(7-1)*6*6+2*(6-2)*3
s,c=math.sin(math.radians(12)),math.cos(math.radians(12))
y=old[:,1]-1.041;z=old[:,2]+1.803
w=np.ones(len(pos));w[blade:]=np.interp(old[blade:,1],[.85,.93,1.04099],[0,.52,1.0])
pos[:,1]+=((c-1)*y+s*z)*w;pos[:,2]+=(-s*y+(c-1)*z-.035)*w
for i in range(0,len(pos),3):
 u,v,b=pos[i:i+3];n=np.cross(v-u,b-u);norm[i:i+3]=n/np.linalg.norm(n)
post_y=old[blade:,1];weight=np.where(post_y<.85,0,np.where(post_y<1.,.5,1))
pos[:blade,1]-=.020;pos[blade:,1]-=.020*weight
for i in range(blade,len(pos),3):
 u,v,b=pos[i:i+3];n=np.cross(v-u,b-u);norm[i:i+3]=n/np.linalg.norm(n)
for a,b in [(pa,pos),(na,norm)]:a.update(min=b.min(axis=0).tolist(),max=b.max(axis=0).tolist())
g['buffers'][0]['byteLength']=len(out);out.extend(bytes(-len(out)%4));j=json.dumps(g,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
(Path(__file__).resolve().parents[3]/'dist/assets/a186.glb').write_bytes(struct.pack('<4sIIII',b'glTF',2,28+len(j)+len(out),len(j),0x4e4f534a)+j+struct.pack('<II',len(out),0x004e4942)+out)
