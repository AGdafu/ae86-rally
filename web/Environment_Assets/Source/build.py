"""Build metre-scale, Y-up environment GLBs from the route and the shared art kit."""
import json, math, struct, sys
from pathlib import Path
import numpy as np
from functools import lru_cache
from painted_models import prototype


SOURCE=Path(__file__).resolve().parent
LIB=SOURCE.parent
MAPS=LIB.parent/'dist'/'assets'/'stages'
@lru_cache(maxsize=256)
def rgb(hexcode):
    c=np.array(list(bytes.fromhex(hexcode.lstrip('#'))))/255.
    return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
class Shape:
    def __init__(self): self.p=[];self.i=[];self.c=[]
    def poly(self,pts,color):
        start=len(self.p);self.p.extend(pts);self.c.extend([color]*len(pts))
        for j in range(2,len(pts)):self.i.extend([start,start+j-1,start+j])
    def box(self,x,y,z,w,h,d,c):
        v=[(x+i*w/2,y+j*h/2,z+k*d/2) for i,j,k in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
        for f in [(3,2,1,0),(4,5,6,7),(4,7,3,0),(1,2,6,5),(3,7,6,2),(0,1,5,4)]:self.poly([v[i] for i in f],c)
    def rings(self,levels,n,c):
        r=[[(x+rad*math.cos(i*math.tau/n),y,z+rad*math.sin(i*math.tau/n)) for i in range(n)] for x,y,z,rad in levels]
        for lo,hi in zip(r,r[1:]):
            for i in range(n): self.poly([lo[i],hi[i],hi[(i+1)%n],lo[(i+1)%n]],c)
class GLB:
    def __init__(self):
        self.doc={'asset':{'version':'2.0','generator':'Rally environment production'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'bufferViews':[],'accessors':[],'materials':[{'name':'Rally flat palette','pbrMetallicRoughness':{'metallicFactor':0,'roughnessFactor':1},'doubleSided':True}]}
        self.buf=bytearray()
    def array(self,data,indices=False,components=3):
        arr=np.asarray(data,dtype='<u4' if indices else '<f4').reshape(-1,1 if indices else components)
        off=len(self.buf);self.buf.extend(arr.tobytes());dv=self.doc['bufferViews'];ac=self.doc['accessors']
        dv.append({'buffer':0,'byteOffset':off,'byteLength':arr.nbytes,'target':34963 if indices else 34962})
        ac.append({'bufferView':len(dv)-1,'componentType':5125 if indices else 5126,'count':len(arr),'type':'SCALAR' if indices else f'VEC{components}','min':arr.min(0).tolist(),'max':arr.max(0).tolist()})
        return len(ac)-1
    def mesh(self,name,g):
        self.doc['meshes'].append({'name':name,'primitives':[{'attributes':{'POSITION':self.array(g.p),'COLOR_0':self.array(g.c)},'indices':self.array(g.i,True),'material':0}]})
        return len(self.doc['meshes'])-1
    def node(self,name,mesh,pos=(0,0,0),scale=(1,1,1),yaw=0):
        nodes=self.doc['nodes'];self.doc['scenes'][0]['nodes'].append(len(nodes))
        nodes.append({'name':name,'mesh':mesh,'translation':list(pos),'scale':list(scale),'rotation':[0,math.sin(yaw/2),0,math.cos(yaw/2)]})
    def save(self,p):
        self.doc['buffers']=[{'byteLength':len(self.buf)}];j=json.dumps(self.doc,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
        data=struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(self.buf),b'BIN\0')+self.buf
        p.parent.mkdir(exist_ok=True,parents=True);p.write_bytes(struct.pack('<4sII',b'glTF',2,12+len(data))+data)

def library(write_assets=True):
    objects={}
    for file in sorted((SOURCE/'Quaternius').glob('*.obj')):
        name=file.stem;kind=name[:-1];v=[];faces=[];material=''
        for line in file.read_text().splitlines():
            t=line.split()
            if not t:continue
            if t[0]=='v':v.append([float(a) for a in t[1:4]])
            if t[0]=='usemtl':material=t[1]
            if t[0]=='f':faces.append((material,[int(a.split('/')[0])-1 for a in t[1:]]))
        v=np.array(v);v[:,1]-=v[:,1].min();v[:,[0,2]]-=(v.max(0)+v.min(0))[[0,2]]/2;v/=v[:,1].max()
        g=Shape(); mats={m for m,_ in faces}
        trunk=min(mats,key=lambda m:min(v[ix,1].min() for mm,ix in faces if mm==m))
        tint={'Tree':['649551','7da64f','4a875a','72974b'],'Rock':['8c887a','a49b87','777e77'],'Bush':['699047','748e4b','487d52'],'Grass':['95ac56','83a65a','b0ae62']}[kind][int(name[-1])-1]
        for m,idx in faces:g.poly(v[idx],rgb('745540' if kind=='Tree' and m==trunk else tint))
        folder={'Tree':'Trees','Rock':'Rocks','Bush':'Bushes','Grass':'Grass'}[kind]
        objects[name]=(g,folder)
    def new(name,folder):
        g=Shape();objects[name]=(g,folder);return g
    for snow in (False,True):
        g=new('SnowFir' if snow else 'Fir','Snow_Assets' if snow else 'Trees')
        g.rings([(0,0,0,.036),(0,.76,0,.019)],7,rgb('705a48'))
        for j,(root,tip,r) in enumerate([(.22,.69,.27),(.40,.86,.218),(.60,1,.158)]):
            g.rings([(0,root,0,r),(.008,tip,0,.004)],8,rgb(['365f51','3e725d','487e64'][j]))
            if snow:g.rings([(.004,root+.085,0,r*.86),(.008,tip+.019,0,.004)],8,rgb(['c7d9df','e0edf0','f1f5f2'][j]))
    g=new('BareLarch','Snow_Assets');g.rings([(0,0,0,.043),(0,.97,.03,.014)],6,rgb('6a6465'))
    for side,h in [(-1,.36),(1,.48),(-1,.65),(1,.73)]:g.rings([(0,h,0,.022),(side*.17,h+.22,.02,.006)],5,rgb('706769'))
    for name,wall,roof in [('Farmhouse','f0dcb6','aa553e'),('Barn','bf6348','524e51'),('Chalet','987357','dce7ea')]:
        g=new(name,'Buildings');g.box(0,1.6,0,5.6,3.2,4,rgb(wall))
        for z in [-2,2]:g.poly([(-2.8,3.2,z),(2.8,3.2,z),(0,4.74,z)],rgb(wall))
        for sign in [-1,1]:g.poly([(0,4.84,-2.32),(sign*3.14,3.10,-2.32),(sign*3.14,3.10,2.32),(0,4.84,2.32)],rgb(roof))
        g.box(.3,.98,2.04,1.16,1.96,.12,rgb('695047'))
        for x in [-1.65,1.84]:
            for z in [-2.025,2.025]:g.box(x,1.86,z,.78,.9,.12,rgb('578188'))
        g.box(1.52,4.18,-.87,.48,1.38,.49,rgb('a18570'))
    for name,tint,folder in [('StoneWall','9c9988','Guardrails'),('SteelRail','a9b6b4','Guardrails'),('PaddockFence','96704c','Guardrails'),('Tyres','383f47','Guardrails')]:
        g=new(name,folder)
        if name=='StoneWall':
            for row in range(2):
                for i in range(4):g.box((i-1.5)*.25+(row%2)*.022,.19+row*.35,0,.245,.32,.43,rgb(tint)*(.88+.06*((i+row)%4)))
        elif name=='Tyres':
            for y in [.16,.45]:g.rings([(0,y-.14,0,.48),(0,y+.14,0,.48)],12,rgb(tint))
        else:
            for x in [-.45,.45]:g.box(x,.52,0,.045,1.04,.12,rgb('726658'))
            for y in ([.70] if name=='SteelRail' else [.43,.85]):g.box(0,y,0,1,.18,.10,rgb(tint))
    g=new('Bale','Countryside_Assets');g.rings([(0,0,0,.82),(0,.08,0,.90),(0,1.12,0,.90),(0,1.19,0,.82)],11,rgb('d5a54e'));g.poly([(math.cos(i*math.tau/11)*.82,1.19,math.sin(i*math.tau/11)*.82) for i in range(11)],rgb('ebc56a'))
    g=new('Flowers','Grass')
    for x,z,h in [(-.20,.05,.43),(.14,.12,.62),(.05,-.16,.38)]:
        g.box(x,h/2,z,.036,h,.036,rgb('71905a'));g.rings([(x,h-.04,z,.105),(x,h+.06,z,.036)],6,rgb('f8d96b' if h>.5 else 'fbefcf'))
    g=new('BendSign','RoadSigns');g.box(0,.92,0,.10,1.84,.1,rgb('888b80'))
    for z in [-.046,.046]:
        g.poly([(-.53,1.52,z),(.53,1.52,z),(0,2.40,z)],rgb('c64b37'));g.poly([(-.39,1.59,z*1.1),(.39,1.59,z*1.1),(0,2.22,z*1.1)],rgb('ffe09b'))
    g=new('SnowPole','RoadSigns');g.box(0,.84,0,.16,1.68,.16,rgb('c93434'));g.box(0,1.28,0,.17,.24,.17,rgb('ffede2'))
    g=new('HayBlock','Countryside_Assets')
    for row in range(4):
        g.box(0,.15+row*.26,0,2.14-.04*abs(row-1.5),.28,1.15,rgb(['bd8938','daaa4d','c99741','e2b65d'][row]))
    for at in [-.60,.60]:g.box(at,.55,0,.058,1.10,1.17,rgb('8d723b'))
    g=new('SnowDrift','Snow_Assets');g.rings([(0,0,0,1),(0,.33,0,.80),(.08,.51,0,.34),(.1,.53,0,.005)],10,rgb('e5edf0'))
    shared=GLB()
    for i,(name,folder) in enumerate([
        ('OakA','Trees'),('OakB','Trees'),('OakFar','Trees'),('Pine','Trees'),('PineFar','Trees'),('SnowFir','Snow_Assets'),
        ('Barn','Buildings'),('Farmhouse','Buildings'),('Chalet','Buildings'),('BlueChalet','Buildings'),
        ('Bale','Countryside_Assets'),('BalloonOchre','Countryside_Assets'),('BalloonTeal','Countryside_Assets'),
        ('AppleTreeA','Countryside_Assets'),('AppleTreeB','Countryside_Assets')]):
        g=Shape()
        for layer in prototype('Pine' if name=='PineFar' else name,270+i*17,name.endswith('Far')).values():
            for poly in layer.faces:
                g.poly([(layer.vertices[k][0],layer.vertices[k][2],-layer.vertices[k][1]) for k in poly],rgb(layer.colors[poly[0]]))
        objects[name]=(g,folder)
        if folder=='Trees':shared.node(name,shared.mesh(name,g))
    if not write_assets:return objects
    shared.save(MAPS.parent/'painted-trees.glb')
    for name,(g,folder) in objects.items():
        lib=GLB();lib.node(name,lib.mesh(name,g));lib.save(LIB/folder/(name+'.glb'))
    return objects

if __name__=='__main__' and sys.argv[1]=='library':
    print('Shared models',len(library()))
def build_stage(trackid):
    route=json.loads((SOURCE/(trackid+'.json')).read_text())
    road=np.array(route['points']); half=route['width']/2
    snow=trackid=='alpine_snow'; sample=trackid=='environment_sample'
    random=np.random.default_rng(827 if snow else 611)
    extent=74 if sample else 219 if snow else 183
    inner=np.arange(-extent,extent+1,2.)
    outer=np.array([7,16,29,47,70,101,143,207,295,410])
    if snow:outer=np.array([6,15,25,37,51,68,88,114,152,410])
    if trackid=='countryside':outer=np.r_[np.arange(8,136,8),151,180,220,295,410]
    axis=np.concatenate(((-extent-outer)[::-1],inner,extent+outer))
    X,Z=np.meshgrid(axis,axis)
    def dist(x,z):
        # Linear distance to the dense centreline samples (at most 1.05 m apart).
        best=np.full(np.broadcast(x,z).shape,np.inf)
        for px,pz in road[:,:2]:best=np.minimum(best,(x-px)**2+(z-pz)**2)
        return np.sqrt(best)
    def ease(v):
        k=np.clip(v,0,1);return k*k*(3-2*k)
    d=dist(X,Z)
    plots=[(-6,-7),(9,-14),(-15,-15),(21,1),(-136,-28),(-145,-14),(12,15)] if not snow else [(-21,85),(-11,79),(-59,19),(-8,68),(1,61),(17,68)]
    xc=np.clip(X,-210,210);zc=np.clip(Z,-210,210)
    if snow:
        base=22-.115*zc+.038*xc+2.6*np.sin(xc*.019+zc*.012)
        # Each chain follows a crest through summits and saddles. Branches drop from
        # the same summits into the valley, forming buttresses on their visible faces.
        crests=[
            [(-320,-216,49),(-266,-171,109),(-248,-143,89),(-235,-108,179),(-224,-79,115),(-244,-46,133),(-250,22,58),(-225,70,22)],
            [(-235,-108,179),(-215,-85,124),(-202,-71,91),(-198,-32,48),(-160,-8,6)],
            [(-235,-108,179),(-210,-129,119),(-197,-144,76),(-158,-156,10)],
            [(-168,-265,42),(-110,-266,119),(-78,-253,91),(-41,-266,166),(-12,-254,122),(25,-267,143),(77,-249,66),(131,-273,112),(189,-254,51)],
            [(-41,-266,166),(-50,-240,107),(-25,-218,62),(-9,-200,20)],
            [(244,-180,30),(266,-120,103),(252,-80,82),(248,-36,164),(256,-13,116),(238,19,130),(250,59,69),(225,104,32)],
            [(248,-36,164),(229,-22,117),(219,-4,74),(191,7,40),(169,35,5)],
            [(-208,154,28),(-165,183,81),(-140,168,68),(-109,177,122),(-74,191,79),(-18,207,53),(22,235,91),(77,234,67),(127,207,39)],
            [(-109,177,122),(-102,149,80),(-84,134,49),(-72,114,13)],
            [(-65,-60,9),(-48,-44,29),(-21,-52,46),(-4,-57,30),(19,-49,39),(50,-18,12)],
            [(-343,40,37),(-333,-37,133),(-345,-86,108),(-332,-153,196),(-307,-180,150),(-289,-212,165),(-246,-248,99)],
            [(-238,-319,82),(-165,-333,173),(-124,-315,121),(-57,-337,198),(-15,-324,135),(65,-332,180),(130,-310,96)],
            [(325,-191,71),(335,-119,179),(318,-79,134),(333,-17,202),(311,43,112),(324,106,145),(306,177,50)],
        ]
        relief=np.maximum(0,5+4*np.sin(X*.026+Z*.018)+3*np.cos(Z*.032))
        crest_distance=np.full_like(relief,999.)
        for chain in crests:
            for (x0,z0,h0),(x1,z1,h1) in zip(chain,chain[1:]):
                dx,dz=x1-x0,z1-z0
                u=np.clip(((X-x0)*dx+(Z-z0)*dz)/(dx*dx+dz*dz),0,1)
                across=np.hypot(X-x0-u*dx,Z-z0-u*dz)
                # Steeper lee face, broader snow shoulder on the other side.
                flank=np.where((X-x0)*dz-(Z-z0)*dx>0,1.29,1.02)
                face=h0+(h1-h0)*u-flank*across
                crest_distance=np.where(face>relief,across,crest_distance)
                relief=np.maximum(relief,face)
        rock_band=ease((relief-15)/42)
        flute=.079*X+.037*Z+.031*relief+1.30*np.sin(.031*Z-.017*X)
        gullies=np.abs(np.sin(flute))
        ribs=1-np.abs(np.sin(.043*Z-.053*X+.045*relief+.67*np.sin(X*.059)))
        relief=.57*relief+rock_band*(9*gullies+6*ribs-7)
        valley=np.maximum(0,d-half-4)
        relief=np.minimum(relief,.30*valley+.0088*valley**2)
    else:
        base=13+.045*xc-.032*zc+3.8*np.sin((xc+.62*zc)*.014)+1.7*np.cos(zc*.028)
        if sample:
            relief=3.5*np.sin(.031*X+.018*Z)+3*np.cos(.025*Z)
            for cx,cz,w,h,peak in [(-147,-80,105,139,48),(151,74,96,136,54),(21,-190,132,87,65),(-44,220,147,90,62)]:
                relief+=peak*np.exp(-(((X-cx)/w)**2+((Z-cz)/h)**2))
    if snow or sample:y=base+relief*ease((d-half-4)/(43 if snow else 53))
    if trackid=='countryside':
        # Independent ridgelines leave passes between the farms and the skyline.
        # Inner shoulders angle into the valley, far crests run across the view.
        crests=[
            [(-174,-125,39),(-165,-79,52),(-145,-54,31),(-157,-16,45),(-148,22,27),(-171,73,46),(-139,115,24)],
            [(-147,-69,33),(-131,-43,21),(-124,-13,9),(-100,19,2)],
            [(-104,-150,37),(-70,-167,53),(-35,-149,30),(4,-161,49),(47,-143,28),(82,-155,40)],
            [(-56,-153,36),(-40,-127,22),(-11,-108,8),(19,-91,2)],
            [(137,-121,29),(158,-81,46),(138,-43,28),(163,-8,53),(145,34,35),(165,71,49),(142,108,29)],
            [(152,-8,43),(128,10,26),(107,32,15),(84,40,3)],
            [(-138,147,37),(-99,162,47),(-62,141,27),(-31,169,51),(9,148,30),(50,170,45),(96,146,28)],
            [(-89,143,34),(-73,118,18),(-49,90,8),(-21,77,2)],
            [(-278,140,65),(-253,71,82),(-277,0,62),(-246,-68,93),(-275,-153,68),(-213,-215,83)],
            [(-223,-216,65),(-146,-272,96),(-82,-243,68),(-12,-275,106),(58,-239,70),(122,-264,92),(204,-221,60)],
            [(236,-197,69),(272,-111,93),(242,-51,65),(279,28,99),(247,99,66),(261,170,83)],
            [(-213,196,60),(-152,254,86),(-78,234,63),(-11,271,96),(52,239,67),(126,258,89),(204,211,58)]
        ]
        relief=np.zeros_like(X)
        for chain in crests:
            for (ax,az,ah),(bx,bz,bh) in zip(chain,chain[1:]):
                dx,dz=bx-ax,bz-az
                u=np.clip(((X-ax)*dx+(Z-az)*dz)/(dx*dx+dz*dz),0,1)
                across=np.sqrt((X-ax-u*dx)**2+(Z-az-u*dz)**2+64)-8
                relief=np.maximum(relief,ah+(bh-ah)*u-.58*across)
        run=np.maximum(0,d-half-5)
        flutes=.072*X+.046*Z+1.18*np.sin(.042*Z)+.72*np.sin(.047*X-.021*Z)
        shoulders=(.5+.5*np.cos(flutes))**2
        apron=ease(run/19)*(1-ease((run-53)/36))
        # Distinct summits rise from the ridge base. Interpolate asymmetric ribs
        # as planar triangles so the sunny face reads from road height as well.
        peaks=[
            (-179,-75,83,67,18,.44),(-194,49,72,86,13,-.42),
            (-96,-187,82,65,19,-.63),(37,-169,73,55,15,.37),
            (171,-107,65,67,19,.24),(178,19,79,63,20,-.49),
            (146,132,70,54,16,.64),(29,184,71,65,17,-.23),
            (-107,157,85,60,19,.72),
            (-253,-119,71,61,60,-.36),(-229,83,68,63,44,.61),
            (-167,-222,58,60,44,-.35),(-34,-252,103,73,69,.42),(101,-229,63,70,50,-.47),
            (242,-83,63,64,51,-.52),(245,88,74,64,62,.39),
            (127,229,65,68,51,.49),(-40,248,84,64,66,-.28),(-181,201,57,59,41,.66)]
        ribs=np.zeros_like(X)
        for cx,cz,rx,rz,rise,yaw in peaks:
            cs,sn=math.cos(yaw),math.sin(yaw)
            u=((X-cx)*cs+(Z-cz)*sn)/rx
            v=(-(X-cx)*sn+(Z-cz)*cs)/rz
            # Some high points extend into sloping crests. A broken shoulder
            # on the lee side gives a different outline when the course turns.
            ridge_length=.12+.32*(.5+.5*math.sin(cx*.063+cz*.032))
            along=np.clip(u-.06,0,ridge_length)
            u=u-along
            v=v-along*(.18+.34*math.sin(cz*.074))
            shoulder=1-.29*along/ridge_length
            footprint=[(-1,-.26),(-.64,-.91),(.05,-.79),(.74,-.64),(1,.13),(.58,.87),(-.23,.96),(-.77,.58)]
            summit=(.06,-.14)
            for (ax,az),(bx,bz) in zip(footprint,footprint[1:]+footprint[:1]):
                dx,dz=ax-summit[0],az-summit[1]
                ex,ez=bx-summit[0],bz-summit[1]
                det=dx*ez-dz*ex
                a=((u-summit[0])*ez-(v-summit[1])*ex)/det
                b=(dx*(v-summit[1])-dz*(u-summit[0]))/det
                facet=np.where((a>=0)&(b>=0),np.maximum(0,1-a-b),0)
                ribs=np.maximum(ribs,rise*facet*shoulder*(1-.28*np.clip(np.minimum(a,b),0,1)))
        # The chase lens looks downhill at the car. Keep the saddles below
        # that sight line; the height difference comes from the individual peaks.
        valley=ease(run/52)
        y=base+(.17*relief+ribs)*valley+apron*(shoulders*(3.2+1.4*np.sin(.05*Z))-.8)
        # Open the farm skyline into rolling hills, keeping one long ridge on the valley flank.
        ridge_axis=.62*(X+204)-.78*(Z+115)
        ridge_span=.78*(X+204)+.62*(Z+115)
        ridge=38*np.exp(-(ridge_axis/52)**2-(ridge_span/150)**2)
        rolling=6*np.sin(.018*X+.009*Z)+3*np.cos(.024*Z-.014*X)
        hills=base+(.042*relief+.11*ribs+ridge+rolling)*valley
        blend=ease((d-half-24)/63)
        y=y*(1-blend)+hills*blend
        # Cut into the existing banks along the established drainage lines.
        # All offsets are downward so neither the crests nor the skyline rise.
        from painted_fields import WHEAT_FIELDS
        field_interior=np.zeros_like(X)
        for cx,cz,rx,rz in WHEAT_FIELDS:
            radius=np.hypot((X-cx)/rx,(Z-cz)/rz)
            field_interior=np.maximum(field_interior,1-ease((radius-.76)/.32))
        bank_hollow=np.zeros_like(X)
        for side in (-1,1):
            for j in range(24):
                t=(j+.26*side+.16*math.sin(j*1.81+side))/24 % 1
                x,z,nx,nz,_=road[int(t*len(road))]
                across=((X-x)*nx+(Z-z)*nz)*side
                along=(X-x)*(-nz)+(Z-z)*nx
                toe=8.5+2*math.sin(j*.93+side)
                depth=(across-toe)/(30+5*math.cos(j*1.07))
                span=np.clip(depth,0,1)
                crest=along-(span-.4)*(17+7*math.sin(j*.59+side))*side-3*np.sin(span*math.pi)
                width=5.8+4.7*span+1.4*math.cos(j*1.32)
                profile=ease(depth/.82)*(1-ease((depth-.92)/.72))
                ditch=1-ease(np.abs(crest+.95*width)/(width*.69))
                depth_m=1.65+1.85*max(0,math.cos(j*.86+side))**2
                bank_hollow=np.maximum(bank_hollow,depth_m*ditch*profile)
        # Leave the sight lines from the approaching road to the farms open.
        bank_zone=ease((d-half-3.5)/4)*(1-ease((d-44)/17))*(1-.78*field_interior)
        approach_points={}
        for hx,hz in plots:
            nearest=int(np.argmin((road[:,0]-hx)**2+(road[:,1]-hz)**2))
            px,pz=road[(nearest-18)%len(road),:2]
            approach_points[hx,hz]=(px,pz)
            dx,dz=hx-px,hz-pz
            u=np.clip(((X-px)*dx+(Z-pz)*dz)/(dx*dx+dz*dz),0,1)
            bank_zone*=ease((np.hypot(X-px-u*dx,Z-pz-u*dz)-3)/7)
        cut_depth=bank_zone*bank_hollow
        y-=cut_depth
        # Shallow, connected planes on the existing hillside. A 6 m cell
        # follows the same diagonal as its 2 m terrain triangles.
        rows,cols=np.indices(y.shape)
        cell_r,cell_c=rows//3,cols//3
        facet_rng=np.random.default_rng(18112)
        cuts=facet_rng.uniform(.02,1.15,(cell_r.max()+2,cell_c.max()+2))
        u,v=cols%3/3,rows%3/3
        a,b=cuts[cell_r,cell_c],cuts[cell_r,cell_c+1]
        c,e=cuts[cell_r+1,cell_c],cuts[cell_r+1,cell_c+1]
        plane_cut=np.where(u+v<=1,a+(b-a)*u+(c-a)*v,b*(1-v)+c*(1-u)+e*(u+v-1))
        facet_zone=ease((d-half-3.5)/4)*(1-ease((d-132)/50))
        y-=plane_cut*facet_zone
    def lake_radius(x,z):
        return np.sqrt(((x+36)/33)**2+((z-45)/34)**2)+.022*np.sin(x*.19+z*.14)
    if snow:
        shore=lake_radius(X,Z)
        # Preserve the existing road cut and glacial basin where the new
        # mountains meet the authored shoulders, waterline and village.
        old_relief=27*np.tanh((X-30+.30*Z)/30)+9*np.cos(.033*X-.019*Z)
        for cx,cz,w,h,peak in [(-171,-102,78,110,112),(78,-196,92,83,118),(193,25,68,133,134),(-132,146,83,91,78),(17,262,119,85,99)]:
            old_relief+=peak*np.exp(-(((X-cx)/w)**2+((Z-cz)/h)**2)*1.35)
        spur=np.sin(.048*X+.024*Z+.72*np.sin(.031*Z))
        old_relief+=ease((old_relief-28)/53)*(9*np.sin(.033*Z-.019*X)+6.8*np.abs(spur)-10*np.exp(-7*spur**2))
        old_floor=base+old_relief*ease((d-half-4)/43)
        new_weight=ease((shore-1.57)/.42)*ease((d-half-14)/12)
        y=old_floor+(y-old_floor)*new_weight
        lake_level=6.65
        cut=(1-ease((shore-.80)/.52))*ease((d-half-3)/15)
        bed=lake_level-1.85+.45*np.sin(X*.06+Z*.03)
        bed+=3.45*np.exp(-((X+53)/6.8)**2-((Z-36)/4.6)**2)
        y=y*(1-cut)+bed*cut
        bank_band=(1-ease((shore-1.20)/.48))*ease((d-half-3)/11)
        bank_ceiling=lake_level+1.15+np.maximum(0,shore-.88)*21
        y-=np.maximum(0,y-bank_ceiling)*bank_band
        # Keep the lip of the basin above the lake even on the downhill side.
        lip=ease((shore-1.03)/.20)*(1-ease((shore-1.45)/.18))*ease((d-half-3)/6)
        y+=np.maximum(0,lake_level+.6-y)*lip
    if snow:
        for t in [.025,.060,.122]:
            a=road[int(t*len(road))]
            plots.append(tuple(a[:2]+a[2:4]*15))
    for x,z in plots:
        if dist(x,z)<12:continue
        iz=np.argmin(abs(axis-z));ix=np.argmin(abs(axis-x))
        grade=1-ease((np.hypot(X-x,Z-z)-5.3)/4.5)
        grade*=ease((d-half-3)/3)
        y=y*(1-grade)+y[iz,ix]*grade
    def ground(x,z):
        ix=np.clip(np.searchsorted(axis,x)-1,0,len(axis)-2);iz=np.clip(np.searchsorted(axis,z)-1,0,len(axis)-2)
        u=(x-axis[ix])/(axis[ix+1]-axis[ix]);v=(z-axis[iz])/(axis[iz+1]-axis[iz])
        a,b,c,e=y[iz,ix],y[iz,ix+1],y[iz+1,ix],y[iz+1,ix+1]
        return np.where(u+v<=1,a+(b-a)*u+(c-a)*v,b*(1-v)+c*(1-u)+e*(u+v-1))
    g=Shape();g.p=np.stack([X,y,Z],-1).reshape(-1,3)
    iy,ix=np.mgrid[:len(axis)-1,:len(axis)-1];k=iy*len(axis)+ix;n=len(axis)
    g.i=np.stack([k,k+n,k+1,k+1,k+n,k+n+1],-1).reshape(-1)
    gy,gx=np.gradient(y,axis,axis);slope=np.hypot(gy,gx);wave=(1+np.sin(.037*X+.012*Z)*np.cos(.028*Z))/2
    def colors(a,b,w):return rgb(a)+(rgb(b)-rgb(a))*w[...,None]
    if snow:
        aspect=(.80*gx-.60*gy)/np.sqrt(1+slope*slope)
        high=ease((y-base-6)/21)
        tint=colors('c7dae4','f0f4ee',wave)
        snow_face=colors('9db9ce','f7f5e9',np.clip(.57+.74*aspect,0,1))
        tint=tint*(1-high[...,None])+snow_face*high[...,None]
        # Layered rock breaks through steep faces; the same elevation can hold
        # exposed rock on one flank and a continuous snow cornice on the other.
        bedding=np.sin(.12*y+.047*X-.016*Z+.65*np.sin(.029*X))
        exposure=slope-.25*aspect+.23*bedding+.63*(gullies-.54)+.32*(ribs-.45)
        stone=ease((exposure-.55)/.18)*(.16+.84*high)
        # Wind packs the aretes and avalanche channels with snow, leaving rock
        # ribs in between. Carry the white crest down in broken diagonal tongues.
        cornice=1-ease((crest_distance-3.5-3*gullies)/9)
        chute=1-ease((gullies-.14-.13*ribs)/.32)
        stone*=1-.76*high*np.maximum(cornice,chute)
        rock=colors('394a62','89909a',np.clip(.48+.31*aspect+.26*bedding,0,1))
        tint=tint*(1-stone[...,None])+rock*stone[...,None]
        frost=ease((lake_level+.25-y)/.6)*(1-ease((shore-1.2)/.12))
        tint=tint*(1-frost[...,None])+colors('559eb8','94cad5',wave)*frost[...,None]
    elif sample:
        tint=colors('75a652','a1bc62',wave)
        field=(((X+3)**2/47**2+(Z-3)**2/38**2<1)|((X+142)**2/26**2+(Z+8)**2/41**2<1))&(d>9)
        stripe=(1+np.sin(.84*X+.24*Z))*.5;tint[field]=colors('946221','bd8b32',stripe)[field]
    else:
        aspect=np.clip(.55+(.72*gx-.47*gy)/np.sqrt(1+slope*slope),0,1)
        tint=colors('997047','cca15a',.55*wave+.45*aspect)
        escarpment=(ease((slope-.26)/.33)*ease((d-16)/17))[...,None]
        tint=tint*(1-escarpment)+colors('8b6854','bd996a',aspect)*escarpment
        high=ease((y-base-9)/22)[...,None]
        rocklight=np.clip(.48+(1.32*gx-.91*gy)/np.sqrt(1+slope*slope),0,1)
        tint=tint*(1-high)+colors('70584f','c6a37a',rocklight)*high
        sown=ease((d-half-1.5)/2)*(1-ease((d-half-9)/4))
        for cx,cz,rx,rz in WHEAT_FIELDS:
            radius=np.hypot((X-cx)/rx,(Z-cz)/rz)
            sown=np.maximum(sown,(1-ease((radius-.9)/.19))*ease((d-half)/3))
        straw=(.5+.5*np.sin(.71*X+.21*Z+.4*np.sin(.053*Z)))
        tint=tint*(1-sown[...,None])+colors('a67532','c99542',.52*wave+.48*straw)*sown[...,None]
        # Read the slope across adjacent grid faces: exposed shoulders catch
        # warm light, concave folds hold darker soil, even under the apple trees.
        curvature=np.gradient(gx,axis,axis=1)+np.gradient(gy,axis,axis=0)
        facing=np.clip(.51+(1.8*gx-1.2*gy)/np.sqrt(1+slope*slope)-1.9*curvature,0,1)
        soil=colors('795639','d0a561',facing)
        cut=bank_zone*np.maximum(.84*ease((slope-.045)/.39),.77*ease(cut_depth/1.9))
        tint=tint*(1-cut[...,None])+soil*cut[...,None]
        tint*=1-(.19*ease(cut_depth/2.4))[...,None]
    g.c=np.clip(tint.reshape(-1,3),0,1)
    visual_ground=g
    if trackid=='countryside':
        # Separate colour vertices at facet edges. Adjacent planes can now
        # carry distinct soil tones without smoothing across the shared edge.
        triangles=g.i.reshape(-1,3)
        row=(triangles//n).sum(axis=1)//3
        col=(triangles%n).sum(axis=1)//3
        local_r=triangles//n-3*(row//3)[:,None]
        local_c=triangles%n-3*(col//3)[:,None]
        upper=(local_r+local_c).sum(axis=1)>9
        face_id=2*((row//3)*cuts.shape[1]+col//3)+upper
        active=facet_zone.ravel()[triangles].max(axis=1)>0
        groups=np.where(active,face_id+1,0)
        vertex_count=len(g.p)
        keys,index=np.unique((groups[:,None]*vertex_count+triangles).ravel(),return_inverse=True)
        source=keys%vertex_count
        # The exposure and mineral tint belong to the entire triangle.
        slope_x=np.bincount(face_id,weights=gx[row,col])
        slope_z=np.bincount(face_id,weights=gy[row,col])
        count=np.maximum(1,np.bincount(face_id))
        exposure=np.clip((1.20*slope_x-.85*slope_z)/count,-.34,.26)
        tone=.44*exposure+facet_rng.uniform(-.085,.07,len(count))
        factor=1+facet_zone.ravel()[source]*np.r_[0,tone][keys//vertex_count]
        visual_ground=Shape()
        visual_ground.p=g.p[source]
        visual_ground.i=index
        visual_ground.c=np.clip(g.c[source]*factor[:,None],0,1)
    glb=GLB();glb.node('Terrain',glb.mesh('Terrain',visual_ground))
    if trackid=='countryside':
        # Colour seams share the same hillside normal, so sunlight follows
        # the slope continuously instead of outlining each grid triangle.
        normals=np.stack((-gx,np.ones_like(y),-gy),axis=-1)
        normals/=np.linalg.norm(normals,axis=-1,keepdims=True)
        glb.doc['meshes'][0]['primitives'][0]['attributes']['NORMAL']=glb.array(normals.reshape(-1,3)[source])
    if snow:
        # Inaccessible skyline beyond the perimeter. Bake all horns together;
        # each rock wall tapers into a wind-packed, split snow crest.
        summits=Shape()
        for cx,cz,rx,rz,rise,yaw,lean in [
            (-284,-100,37,64,49,.16,.24),(-295,-173,44,63,57,-.15,-.19),
            (-81,-291,46,31,58,.31,.21),(-24,-294,42,36,40,-.15,-.27),
            (109,-300,57,33,44,.09,.25),(287,-31,40,61,54,-.14,-.23),
            (299,51,39,60,38,.19,.22),(-120,284,52,31,51,.24,.18)]:
            cs,sn=math.cos(yaw),math.sin(yaw)
            def at(u,v):
                return cx+rx*u*cs-rz*v*sn,cz+rx*u*sn+rz*v*cs
            ring=[(-.97,-.16),(-.58,-.83),(-.28,-.94),(.09,-.76),(.61,-.78),
                  (.91,-.30),(.82,.13),(.99,.53),(.42,.83),(.02,.68),(-.44,1),(-.74,.47)]
            peak_y=float(ground(cx,cz))+rise
            rows=[]
            for level,(scale,offset) in enumerate([(1,0),(.68,.28),(.31,.69)]):
                row=[]
                for j,(u,v) in enumerate(ring):
                    x,z=at(scale*u+lean*offset,scale*v-.14*offset)
                    bx,bz=at(u,v)
                    foot=float(ground(bx,bz))-3.5
                    height=foot+(peak_y-foot)*(offset+([0,-.06,.07,.015][j%4] if level else 0))
                    row.append(np.array([x,height,z]))
                rows.append(row)
            px,pz=at(lean,-.16);summit=np.array([px,peak_y,pz])
            for j in range(len(ring)):
                k=(j+1)%len(ring)
                light=(math.cos(j*math.tau/len(ring)+yaw)+1)/2
                shale=rgb('515e72')*(1-light)+rgb('929297')*light
                snowcap=rgb('bdd1dd')*(1-light)+rgb('f6f4eb')*light
                lower,mid,upper=rows
                summits.poly([lower[j],mid[k],lower[k]],shale*.89)
                summits.poly([lower[j],mid[j],mid[k]],snowcap if j in (1,5,8) else shale)
                summits.poly([mid[j],upper[j],upper[k]],snowcap if j%3!=0 else shale*1.06)
                summits.poly([mid[j],upper[k],mid[k]],shale if j%3!=1 else snowcap*.93)
                summits.poly([upper[j],summit,upper[k]],snowcap)
        glb.node('AlpineSummits',glb.mesh('AlpineSummits',summits))
    collisions=GLB();collisions.node('Terrain',collisions.mesh('Terrain',g))
    kit=library(write_assets=False);meshes={};solid=Shape();barriers=Shape()
    if trackid=='countryside':
        for name,tone in [('Grass1','bc9551'),('Grass2','af8644'),('Grass3','ccaa64')]:
            grass=kit[name][0]
            grass.c=[rgb(tone)]*len(grass.p)
    def place(name,x,z,height=1,yaw=0,scale_x=None,scale_z=None,physical=None):
        if snow and name not in ('SnowPole','SteelRail','BendSign') and lake_radius(x,z)<1.08:return
        if name in ('StoneWall','SteelRail','PaddockFence'):
            c,s=math.cos(yaw),math.sin(yaw)
            def drape(points):
                arr=np.array(points);xx=x+arr[:,0]*scale_x*c+arr[:,2]*s;zz=z-arr[:,0]*scale_x*s+arr[:,2]*c
                return np.stack([xx,ground(xx,zz)+arr[:,1]-.025,zz],-1)
            geo=kit[name][0];off=len(barriers.p)
            barriers.p.extend(drape(geo.p));barriers.i.extend(off+i for i in geo.i);barriers.c.extend(geo.c)
            proxy=Shape();proxy.box(0,.40,0,1,.80,.43 if name=='StoneWall' else .15,(.5,.5,.5))
            off=len(solid.p);solid.p.extend(drape(proxy.p));solid.i.extend(off+i for i in proxy.i);solid.c.extend(proxy.c)
            return
        if name not in meshes:meshes[name]=glb.mesh(name,kit[name][0])
        sy=height;sx=sy if scale_x is None else scale_x;sz=sy if scale_z is None else scale_z
        gy=float(ground(x,z))-(sy*.13 if name.startswith('Rock') else 0)
        glb.node(name,meshes[name],(float(x),gy,float(z)),(sx,sy,sz),yaw)
        if physical:
            if name.startswith('Rock') or name in ('Chalet','BlueChalet','Barn','Farmhouse','HayBlock','Bale','Tyres','BendSign'):
                source=kit[name][0];offset=len(solid.p)
                for px,py,pz in source.p:
                    solid.p.append((x+px*sx*math.cos(yaw)+pz*sz*math.sin(yaw),gy+py*sy,z-px*sx*math.sin(yaw)+pz*sz*math.cos(yaw)))
                solid.i.extend(offset+i for i in source.i);solid.c.extend(source.c)
                return
            w,h,l=physical;proxy=Shape();proxy.box(0,h/2,0,w,h,l,(.5,.5,.5))
            for px,py,pz in proxy.p:solid.p.append((x+px*math.cos(yaw)+pz*math.sin(yaw),gy+py,z-px*math.sin(yaw)+pz*math.cos(yaw)))
            offset=len(solid.p)-len(proxy.p);solid.i.extend(offset+i for i in proxy.i);solid.c.extend(proxy.c)
    def ribbon(name,offsets,palette):
        geom=Shape();tread=Shape()
        for side,c in enumerate(palette):
            off=np.array(offsets[side:side+2])
            px=road[:,0,None]+road[:,2,None]*off;pz=road[:,1,None]+road[:,3,None]*off
            py=ground(px,pz)+.016
            pts=np.stack((px,py,pz),-1)
            for i,p in enumerate(pts):
                q=pts[(i+1)%len(pts)]
                tone=c
                geom.poly([p[0],q[0],q[1],p[1]],rgb(tone))
                if snow and name=='Road':
                    corners=np.asarray(geom.p[-4:])
                    # Ploughed village road wraps across the lap seam. Snow creeps in from the verges.
                    ts=np.array([i,(i+1)%len(road),(i+1)%len(road),i])/len(road)
                    ice=(ease((ts-.66)/.026)*(1-ease((ts-.944)/.025)))[:,None]
                    iceColor=rgb('8bb3be') if side in (2,6) else rgb('a4c9d3')
                    snowtone=rgb(tone)*(1-ice)+iceColor*ice
                    cleared=np.maximum(1-ease((ts-.30)/.036),ease((ts-.946)/.027))
                    lateral=np.array([off[0],off[0],off[1],off[1]])
                    cleared*=1-.77*ease((abs(lateral)-half+.48)/.48)
                    pavement=rgb('e2e5dc' if max(abs(off))<.10 and i%9<4 else '79858c')
                    geom.c[-4:]=list(snowtone*(1-cleared[:,None])+pavement*cleared[:,None])
                if name=='Road':tread.poly([p[0]-[0,.016,0],q[0]-[0,.016,0],q[1]-[0,.016,0],p[1]-[0,.016,0]],rgb(tone))
        glb.node(name,glb.mesh(name,geom))
        asset=GLB();asset.node(name,asset.mesh(name,geom));asset.save(LIB/'Roads'/(trackid+'-'+name+'.glb'))
        if name=='Road':
            asset=GLB();asset.node('RoadCollision',asset.mesh('RoadCollision',tread));asset.save(LIB/'Roads'/(trackid+'-collision.glb'))
    if snow:ribbon('Road',[-half,-half+.48,-2.05,-1.32,-.083,.083,1.32,2.05,half-.48,half],['d6e3e7','d6e3e7','c3d5db','d3e2e8','d3e2e8','d3e2e8','c3d5db','d6e3e7','d6e3e7'])
    elif sample:ribbon('Road',[-half,-half+.18,-half+.29,0,half-.29,half-.18,half],['49535b','e8dfba','49535b','49535b','e8dfba','49535b'])
    else:ribbon('Road',[-half,-half+.40,-1.36,-.79,.79,1.36,half-.40,half],['bca478','d4be95','ccb58b','d5bf95','ccb58b','d4be95','bca478'])
    for side,label in [(-1,'Left'),(1,'Right')]:ribbon('Shoulder'+label,sorted([side*half,side*(half+1.5)]),['dcecf0' if snow else 'beaa80'])
    for i,(x,z) in enumerate(plots[:3] if sample else plots):
        yaw=.13+random.uniform(-.4,.4)
        if not snow:
            if trackid=='countryside':
                px,pz=approach_points[x,z]
                # The authored door and window wall points along local +Z.
                yaw=math.atan2(px-x,pz-z)
            if dist(x,z)>12:place('Barn' if i%3==0 else 'Farmhouse',x,z,1.15,yaw,physical=(7,4.8,5))
        elif dist(x,z)>12:
            place('BlueChalet' if i==4 else 'Chalet',x,z,1.24,yaw,physical=(6.3,4,4.7))
            # Two fence runs leave an entrance facing the closest road.
            nearest=road[np.argmin((road[:,0]-x)**2+(road[:,1]-z)**2),:2]
            away=np.array([x,z])-nearest;away/=np.linalg.norm(away);tangent=np.array([-away[1],away[0]])
            for direction,center in [(tangent,np.array([x,z])+away*4.6),(away,np.array([x,z])+tangent*5.3)]:
                for offset in [-2.2,2.2]:
                    cp=center+offset*direction
                    if dist(*cp)>half+4:place('PaddockFence',*cp,1,-math.atan2(direction[1],direction[0]),4.4,1)
    for i in range(340 if sample else 2100):
        x,z=random.uniform(-extent,extent,2);distance=float(dist(x,z));yaw=random.uniform(0,math.tau)
        if distance<half+6.1 or any((x-a)**2+(z-b)**2<7.5**2 for a,b in plots):continue
        if snow and -89<x<-10 and 22<z<90 and lake_radius(x,z)<1.72:continue
        if not snow and (x/51)**2+(z/45)**2<1:continue
        if snow and x>12 and z<-10 and math.sin(x*.07+z*.02)>.5:continue
        pocket=math.sin(.060*x+.041*z)+math.cos(.082*z-.024*x)
        if pocket<-.50:continue
        if snow:
            cell=(np.searchsorted(axis,z)-1,np.searchsorted(axis,x)-1)
            if slope[cell]>.78 or y[cell]-base[cell]>33+5*math.sin(.05*x):continue
        t=random.random()
        if t<.57:
            h=random.uniform(4.2,10.2);name=('BareLarch' if t<.042 else 'SnowFir') if snow else ('Pine' if t<.1 else ('OakA' if i%2 else 'OakB') if distance<45 else 'OakFar')
            if trackid=='countryside' and name in ('OakA','OakB') and distance<35:
                name='AppleTreeA' if i%2 else 'AppleTreeB'
                h=3.9+(h-4.2)*.29
                nearest=road[np.argmin((road[:,0]-x)**2+(road[:,1]-z)**2)]
                yaw=math.atan2(nearest[0]-x,nearest[1]-z)+.25*math.sin(yaw)
            # Use a narrow trunk proxy so the crown never blocks the verge.
            place(name,x,z,h,yaw,physical=(h*.10,h*.70,h*.10))
        elif t<.75:
            h=random.uniform(.45,2.15);place('Rock'+str(random.integers(1,4)),x,z,h,yaw,physical=(1.35*h,.82*h,1.15*h))
        elif t<.92:place('SnowDrift' if snow else 'Bush'+str(random.integers(1,4)),x,z,random.uniform(.55,1.35),yaw)
        else:place('BareLarch' if snow else 'Grass2',x,z,random.uniform(.3,.75),yaw)
    if not snow and not sample:
        for name,x,z,h,size in [('BalloonOchre',-128,-49,28,5.8),('BalloonTeal',-98,-76,38,4.8),('BalloonOchre',-149,-4,34,3.4),('BalloonTeal',77,110,30,5.1),('BalloonOchre',103,90,37,3.8)]:
            if name not in meshes:meshes[name]=glb.mesh(name,kit[name][0])
            glb.node(name,meshes[name],(x,float(ground(x,z))+h,z),(size,size,size))
        field_obstacles=[(n['translation'][0],n['translation'][2],n['scale'][0]*(.55 if n['name'].startswith('Rock') else .10)) for n in glb.doc['nodes'] if n['name'].startswith(('Rock','Oak','Pine','AppleTree'))]
        stacks=[]
        for t,side in [(.035,-1),(.105,1),(.235,1),(.32,-1),(.475,-1),(.60,1),(.738,1),(.89,-1),(.975,1)]:
            for along,depth in [(0,9),(4,10),(8,12)]:
                a=road[(int(t*len(road))+along)%len(road)];p=a[:2]+side*depth*a[2:4]
                size=1.45 if along==8 else 1.10
                clearance=1.22*size+.31
                if dist(*p)>half+3 and min(math.hypot(p[0]-x,p[1]-z) for x,z in plots)>8 and all(math.hypot(p[0]-x,p[1]-z)>r+clearance for x,z,r in field_obstacles):
                    place('HayBlock',*p,size,math.atan2(a[2],a[3])+.21,physical=(2.14*size,1.1*size,1.17*size))
                    stacks.append((*p,clearance))
        from painted_fields import plant_wheat
        plant_wheat(glb,road,half,ground,plots,stacks)
    if snow:
        # Short groves frame the inlet from the road. The central sight line stays open.
        for cx,cz in [(-56,11),(-18,12),(-64,70),(-5,76)]:
            for j in range(9):
                x=cx+4.2*math.cos(j*2.4)*(j/9);z=cz+5.6*math.sin(j*2.4)*(j/9)
                if lake_radius(x,z)<1.06 or dist(x,z)<half+6 or min(math.hypot(x-a,z-b) for a,b in plots)<6.8:continue
                h=3.2+(j*1.37)%3.7
                place('SnowFir',x,z,h,.78*j,physical=(h*.08,h*.67,h*.08))
        water=Shape()
        # Intersect the water plane with the exact triangles used for the drivable banks.
        for ids in np.asarray(g.i).reshape(-1,3):
            triangle=g.p[ids]
            if triangle[:,1].min()>=lake_level:continue
            x,_,z=triangle[0]
            if lake_radius(x,z)>1.4:continue
            polygon=[]
            for a,b in zip(triangle,np.roll(triangle,-1,axis=0)):
                if a[1]<lake_level:polygon.append((a[0],lake_level,a[2]))
                if (a[1]<lake_level)!=(b[1]<lake_level):
                    q=a+(b-a)*((lake_level-a[1])/(b[1]-a[1]))
                    polygon.append((q[0],lake_level,q[2]))
            if len(polygon)>=3:water.poly(polygon,rgb('74aebb'))
        glb.node('GlacialWater',glb.mesh('GlacialWater',water))
    if not snow:
        for i in range(24):
            a=random.uniform(0,math.tau);r=random.uniform(12,39);x=r*math.cos(a);z=.68*r*math.sin(a)+8
            if dist(x,z)>10 and min(math.hypot(x-cx,z-cz) for cx,cz in [(-6,-7),(9,-14),(-15,-15),(21,1),(12,15)])>5:place('Bale',x,z,1.18,physical=(1.6,1.2,1.6))
    for i,(x,z,nx,nz,h) in enumerate(road):
        frac=i/len(road)
        if i%5==0:
            side=1 if i%2 else -1
            ox=x+nx*side*(half+2);oz=z+nz*side*(half+2)
            if dist(ox,oz)>half+.8:place('SnowDrift' if snow else ('Flowers' if i%3 else 'Grass1'),ox,oz,random.uniform(.32,.83),random.uniform(0,6.28))
        if snow and i%(8 if frac<.18 or frac>.91 else 13)==0:
            for side in [-1,1]:
                place('SnowPole',x+nx*side*(half+1.25),z+nz*side*(half+1.25),1,physical=(.16,1.68,.16))
        if i%89==14:
            setback=half+(5.7 if trackid=='countryside' else 2.2)
            place('BendSign',x+nx*setback,z+nz*setback,1,math.atan2(-nz,nx),physical=(.22,1.95,.2))
        if i%5!=0:continue
        guard=(.05<frac<.29 or .44<frac<.55 or .73<frac<.92)
        if guard:
            side=-1 if frac<.35 else 1
            other=road[(i+5)%len(road)];offset=side*(half+2.9)
            a=np.array([x+nx*offset,z+nz*offset]);b=other[:2]+other[2:4]*offset
            mid=(a+b)/2;dx,dz=b-a;l=math.hypot(dx,dz)
            if dist(*mid)<half+1.8:continue
            name='SteelRail' if snow or frac>.73 else 'StoneWall' if frac<.29 else 'PaddockFence'
            place(name,*mid,1,-math.atan2(dz,dx),l,1,physical=(l,.80,.30))
        if trackid!='countryside' and .34<frac<.37:
            mx=x-nx*(half+3.2);mz=z-nz*(half+3.2)
            if dist(mx,mz)>half+2:place('Tyres',mx,mz,1.45,physical=(1.25,.84,1.25))
    if barriers.p:glb.node('FittedGuardrails',glb.mesh('FittedGuardrails',barriers))
    if solid.p:collisions.node('Solids',collisions.mesh('Solids',solid))
    MAPS.mkdir(exist_ok=True,parents=True);glb.save(MAPS/(trackid+'.glb'));collisions.save(MAPS/(trackid+'-collision.glb'))
    np.savez_compressed(SOURCE/(trackid+'-heightfield.npz'),axis=axis,height=y)
    from PIL import Image
    normalized=np.uint16(65535*(y-y.min())/(y.max()-y.min()));Image.fromarray(normalized).save(SOURCE/(trackid+'-height.png'))
    meta={'axis':axis.tolist(),'minHeight':float(y.min()),'maxHeight':float(y.max()),'roadHeightMin':float(road[:,4].min()),'roadHeightMax':float(road[:,4].max()),'width':route['width'],'length':route['length'],'nodes':len(glb.doc['nodes']),'terrainTriangles':len(g.i)//3}
    if snow:meta['lakeLevel']=lake_level
    (MAPS/(trackid+'.json')).write_text(json.dumps(meta),encoding='utf8')
    print(trackid,'length',round(route['length'],2),'nodes',meta['nodes'],'terrain tris',meta['terrainTriangles'])
if __name__=='__main__' and sys.argv[1]!='library':build_stage(sys.argv[1])
