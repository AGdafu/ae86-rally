"""Production models from the approved Blender studies. Z-up in the modelling functions."""
from pathlib import Path
from math import sin,cos,pi,exp,sqrt,tau,atan2
from collections import defaultdict
from random import Random
import sys,math
import numpy as np

OUT=Path(__file__).resolve().parent
def colour(s):
    a=np.array(tuple(bytes.fromhex(s)))/255
    return tuple(np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4))+(1.,)
class Layer:
    def __init__(self):self.vertices=[];self.faces=[];self.colors=[]
    def face(self,points,tint):
        start=len(self.vertices);self.vertices.extend(points);self.colors.extend([tint]*len(points))
        self.faces.append(tuple(range(start,start+len(points))))
def prototype(name,seed=270,far=False):
    rng=Random(seed)
    groups=defaultdict(Layer)
    def face(g,pts,c):groups[g].face(pts,c)
    def box(g,x,y,z,w,d,h,c):
        a=[(x+i*w/2,y+j*d/2,z+k*h) for i,j,k in [(-1,-1,0),(1,-1,0),(1,1,0),(-1,1,0),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
        for f in [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]:face(g,[a[i] for i in f],c)
    def tube(g,a,b,r1,r2,c,n=7):
        a=np.asarray(a);b=np.asarray(b);v=b-a;v=v/np.linalg.norm(v)
        e=np.cross(v,(0,1,0) if abs(v[1])<.95 else (1,0,0));e=e/np.linalg.norm(e);f=np.cross(v,e)
        circle=[e*cos(tau*i/n)+f*sin(tau*i/n) for i in range(n)]
        lo=[a+d*r1 for d in circle];hi=[b+d*r2 for d in circle]
        for i in range(n):face(g,[lo[i-1],lo[i],hi[i],hi[i-1]],c)
        face(g,hi,c);face(g,list(reversed(lo)),c)
    def blob(g,x,y,z,rx,ry,rz,palette,n=8,levels=4):
        rings=[];angle=rng.random()*.7
        for j in range(1,levels):
            lat=-pi/2+pi*j/levels;ring=[]
            for i in range(n):
                a=tau*i/n+angle+(j%2)*.28;v=cos(lat)*rng.uniform(.88,1.09)
                ring.append((x+rx*v*cos(a),y+ry*v*sin(a),z+rz*(sin(lat)+rng.uniform(-.09,.09))))
            rings.append(ring)
        for i in range(n):
            face(g,[(x,y,z-rz),rings[0][i],rings[0][i-1]],palette[0])
            face(g,[rings[-1][i-1],rings[-1][i],(x+.07*rx,y,z+rz)],rng.choice(palette[-2:]))
        for j,(a,b) in enumerate(zip(rings,rings[1:])):
            for i in range(n):
                tone=rng.choice(palette[max(0,j-1):min(len(palette),j+3)])
                face(g,[a[i-1],a[i],b[i]],tone);face(g,[a[i-1],b[i],b[i-1]],tone)
    def ground(x,y):return 0
    def grove(x,y,h):
        b=ground(x,y)
        lean=rng.uniform(-.055,.055)*h
        tube('Oak trunks',(x,y,b),(x+lean,y+.04*h,b+h*.59),h*.052,h*.025,'715036',8)
        p=rng.choice([['345843','48683d','5e823e','759546','8ea548'],['3d654e','4c754c','63884a','819e58','99ac58'],['436542','5c7e41','739648','94aa50','a3b758']])
        if far:
            for i in range(3):
                a=tau*i/3+.4
                blob('Broadleaf crowns',x+lean+.18*h*cos(a),y+.18*h*sin(a),b+(.74+i*.047)*h,.29*h,.26*h,.24*h,p,5,3)
            return
        for i in range(7):
            a=i*tau/6+.47*rng.random();r=(.20 if i<6 else .025)*h*rng.uniform(.76,1.25)
            tx=x+lean+r*cos(a);ty=y+r*sin(a);tz=b+h*(.72+rng.uniform(-.045,.045) if i<6 else .92)
            if i<6:tube('Oak trunks',(x+lean*.52,y,b+.30*h),(tx,ty,tz),.029*h,.012*h,'78593b',6)
            blob('Broadleaf crowns',tx,ty,tz,h*rng.uniform(.18,.25),h*.215,h*rng.uniform(.155,.205),p,5 if far else 7,3 if far else 4)
        # Outer leaf groups keep light moving through the edge of the canopy.
        for i in range(0 if far else 10):
            a=rng.random()*tau;r=h*rng.uniform(.33,.4)
            blob('Broadleaf crowns',x+lean+cos(a)*r,y+sin(a)*r,b+h*rng.uniform(.62,.82),h*.065,h*.069,h*.053,p,5,3)
    def fir(x,y,h):
        b=ground(x,y);a=rng.random()*tau;radius=h*rng.uniform(.15,.205)
        tube('Larch trunks',(x,y,b-.12),(x+.03*h,y,b+h*.87),h*.034,h*.010,'71574b',7)
        for j in range(5):
            y0=b+h*(.19+j*.139);rr=radius*(1-j*.155);m=7 if far else 11
            pts=[];mid=[]
            for i in range(m):
                t=tau*i/m+a+j*.32;r=rr*(1 if i%2==0 else .79)*rng.uniform(.9,1.08)
                pts.append((x+r*cos(t),y+r*sin(t),y0+h*rng.uniform(-.036,.014)))
                mid.append((x+r*.77*cos(t),y+r*.77*sin(t),y0+h*rng.uniform(.032,.074)))
            peak=(x+.013*h,y,y0+h*(.27 if j<4 else .254))
            for i in range(m):
                face('Alpine firs',[pts[i-1],pts[i],mid[i],mid[i-1]],rng.choice(['28574e','306352','36735e','428268']))
                face('Alpine firs',[mid[i-1],mid[i],peak],rng.choice(['497d68','588d78','76a38f']) if (i+j)%6 else 'aec6ba')
    def house(x,y,w,d,h,wall,roof,snow=False):
        z=ground(x,y)-.25;bottom=z-.4;eave=z+h;peak=eave+w*.36
        box('Architecture',x,y,bottom,w,d,h+.4,wall)
        for yy in [y-d/2,y+d/2]:
            face('Architecture',[(x-w/2,yy,eave),(x+w/2,yy,eave),(x,yy,peak)],wall)
        for side in [-1,1]:
            a=(x+side*(w/2+.35),y-d/2-.36,eave-.10);b=(a[0],y+d/2+.36,a[2])
            face('Slate and snow roofs',[a,b,(x,b[1],peak+.09),(x,a[1],peak+.09)],roof)
            if snow:
                face('Slate and snow roofs',[(x,a[1]-.01,peak+.13),(x,b[1],peak+.13),(x+side*w*.43,b[1],eave+.26),(x+side*w*.38,y,eave+.43),(x+side*w*.47,a[1],eave+.16)],'e6efed')
            box('Architecture',x+side*(w/2-.095),y-d/2-.035,z,.17,.14,h,'f0dfbe')
        front=y-d/2-.06
        box('Architecture',x-.13*w,front,z,w*.17,.16,h*.64,'625043')
        for off in [.29,-.33]:
            box('Architecture',x+off*w,front-.02,z+h*.46,w*.15,.19,h*.27,'f2e5c7')
            box('Architecture',x+off*w,front-.13,z+h*.48,w*.115,.04,h*.21,'42676e')
        box('Architecture',x+w*.23,y+d*.22,eave,.48,.54,w*.37,'965f4d')
        if snow:
            # Each exposed wall has a sill, pane divisions and overlapped timber boards.
            for side in [-1,1]:
                xx=x+side*(w/2+.025)
                for j in range(1,9):
                    box('Cladding',xx,y,z+j*.34,.055,d,.045,'983e35' if wall=='c44036' else '39606a')
                for off in [-.95,.95]:
                    yy=y+off
                    box('Windows',xx+side*.045,yy,z+1.13,.12,.99,1.17,'efe3c8')
                    box('Windows',xx+side*.115,yy,z+1.22,.07,.80,.97,'517782')
                    box('Windows',xx+side*.157,yy,z+1.23,.035,.056,.95,'eddfc7')
                    box('Windows',xx+side*.157,yy,z+1.68,.035,.81,.055,'eddfc7')
                    box('Windows',xx+side*.1,yy,z+1.06,.28,1.12,.12,'f2f4ed')
            for xx in [x-.95,x+.72]:
                box('Porch',xx,front-.95,z,.12,.12,2.29,'79573e')
            box('Porch',x-.12,front-.52,z-.08,1.98,1.26,.18,'8d7665')
            awning=[(x-1.14,front-.02,z+2.66),(x+.91,front-.02,z+2.66),(x+.91,front-1.21,z+2.28),(x-1.14,front-1.21,z+2.28)]
            face('Porch',awning,'eaf4f4')
            box('Porch',x-.12,front-1.18,z+2.18,2.05,.11,.12,'79573e')
            box('Chimney',x+w*.23,y+d*.22,eave+w*.37,.62,.68,.14,'d9e5e9')

    if name.startswith('Oak'):grove(0,0,1)
    elif name.startswith('AppleTree'):
        # A low open fork leaves a window beneath each bearing branch.
        bark='755139'
        tube('Trunk',(0,0,-.018),(.026,.01,.40),.052,.034,bark)
        leaves=['3e633d','527539','6f903e','88a44b','a3b65b']
        for x,y,z in [(-.24,-.06,.68),(.25,-.055,.74),(.055,.20,.78),(-.07,.045,.88)]:
            tube('Boughs',(.024,.008,.30),(x,y,z),.026,.013,bark,6)
            blob('Crown',x,y,z,.23,.19,.18,leaves,7,4)
        for x,y,z,r in [(-.285,-.245,.56,.043),(.265,-.24,.62,.040)]:
            tube('Fruit spurs',(x*.76,-.08,z+.13),(x+.012,y,z+.075),.013,.007,bark,5)
            tube('Stems',(x,y,z+.028),(x+.012,y,z+.075),.004,.003,'65492b',5)
            face('Fruit leaves',[(x+.007,y,z+.058),(x+.033,y-.013,z+.074),(x+.062,y,z+.072),(x+.029,y+.009,z+.056)],'79983b')
            rings=[]
            for height,width in [(-.82,.43),(-.44,.80),(.12,1),(.64,.91),(.85,.59),(.67,.10)]:
                rings.append([(x+r*width*cos(i*tau/8),y+r*width*sin(i*tau/8),z+r*height) for i in range(8)])
            for row,(lo,hi) in enumerate(zip(rings,rings[1:])):
                for i in range(8):
                    tint='ad342b' if row==0 else ('eb5938' if i in (4,5) else 'cb3c31') if row<3 else 'da4932'
                    face('Apples',[lo[i-1],lo[i],hi[i],hi[i-1]],tint)
            face('Apples',list(reversed(rings[0])),'923226')
            face('Apples',rings[-1],'a43a29')
    elif name in ('Pine','SnowFir'):
        fir(0,0,1)
        if name=='Pine':
            groups['Alpine firs'].colors=['537d60' if c=='aec6ba' else c for c in groups['Alpine firs'].colors]
    elif name in ('Barn','Farmhouse','Chalet','BlueChalet'):
        snow='Chalet' in name
        house(0,0,5.6,4,3.2,{'Barn':'c78357','Farmhouse':'ebd4a7','Chalet':'c44036','BlueChalet':'4a747c'}[name],'495962' if snow else '9e5441',snow)
    elif name=='Bale':
        tube('Bale',(-1,0,.86),(1,0,.86),.86,.86,'c99245',12)
        for o in [-.53,.53]:tube('Twine',(o-.035,0,.86),(o+.035,0,.86),.875,.875,'aa8549',12)
    elif name.startswith('Balloon'):
        x=y=z=0;r=1;p=['dc7353','f4cf87'] if name=='BalloonOchre' else ['508d88','f0ce8a']
        shape=[(-1.1,.19),(-.80,.46),(-.30,.86),(.24,1),(.62,.86),(.85,.50),(.94,.12)]
        for i in range(12):
            a=i*tau/12;b=(i+1)*tau/12
            def balloon(t,el):return(x+r*el[1]*cos(t),y+r*el[1]*sin(t),z+r*el[0])
            for low,high in zip(shape,shape[1:]):face('Sky balloons',[balloon(a,low),balloon(b,low),balloon(b,high),balloon(a,high)],p[i%2])
        box('Sky balloons',x,y,z-1.47*r,.32*r,.30*r,.22*r,'855b45')
    return groups
