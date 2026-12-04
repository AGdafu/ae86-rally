import numpy as np

# Sowing boundaries also define the soil visible between stalks and at distance.
WHEAT_FIELDS=[(-16,8,46,40),(-85,46,32,36),(58,69,29,24),(69,-37,35,28),(-87,-64,34,24),(11,-91,45,25)]

def plant_wheat(glb,road,half,ground,plots,stacks):
    # Place compact field tiles on the landscape, resolving each stalk against its real triangle.
    from build import Shape,LIB
    rng=np.random.default_rng(12941)
    patches=[]
    for cx,cz,rx,rz in WHEAT_FIELDS:
        points=rng.uniform([-1,-1],[1,1],(int(rx*rz*3.1),2))
        patches.append(points[(points**2).sum(1)<1]*[rx,rz]+[cx,cz])
    # Break up the field edge into ribbons that follow the lane around bends.
    for side in [-1,1]:
        offsets=rng.uniform(2.0,10.5,(len(road),15))
        # Bring a few rows onto the field edge, just beyond the 1.5 m gravel shoulder.
        offsets[:,:4]=1.85+(offsets[:,:4]-2)/8.5*1.1
        along=rng.uniform(-.5,.5,offsets.shape)
        normals=road[:,None,2:4]
        tangents=np.stack([-normals[:,:,1],normals[:,:,0]],axis=2)
        points=road[:,None,:2]+normals*side*(half+offsets[:,:,None])+tangents*along[:,:,None]
        patches.append(points.reshape(-1,2))
    eligible=[]
    for points in patches:
        for batch in np.array_split(points,max(1,len(points)//400)):
            distances=((batch[:,None,:]-road[None,:,:2])**2).sum(2)
            d2=distances.min(1)
            free=(d2>(half+1.75)**2)
            nearest=distances.argmin(1)
            progress=nearest/len(road)
            side=((batch-road[nearest,:2])*road[nearest,2:4]).sum(1)
            left_wall=(progress>.05)&(progress<.29)
            right_wall=((progress>.44)&(progress<.55))|((progress>.73)&(progress<.92))
            near_wall=(left_wall&(side<0))|(right_wall&(side>0))
            free&=~(near_wall&(d2<(half+3.55)**2))
            for px,pz in plots:free&=((batch[:,0]-px)**2+(batch[:,1]-pz)**2>6.1**2)
            for px,pz,radius in stacks:free&=((batch[:,0]-px)**2+(batch[:,1]-pz)**2>radius**2)
            eligible.append(batch[free])
    # Sample after road, building and barrier clearances so the delivered
    # population is exact and the last fields receive the same density.
    stalk_count=64_000
    candidates=np.concatenate(eligible)
    picks=rng.choice(len(candidates),(stalk_count+2)//3,replace=False)
    xs,zs=candidates[picks].T
    with np.load(LIB/'Countryside_Assets'/'compact-wheat-A.npz') as plant:
        compact=Shape()
        compact.p=plant['positions'];compact.c=plant['colors'];compact.i=plant['indices']
    # Broaden the approved ear, culm and leaf silhouette without stretching its height.
    compact.p=compact.p*np.array([1.5,1.,1.5])
    # Scale the spike about its attachment, easing across the stem's top collar.
    attachment=np.array([.0187,.67,.021])
    collar=np.clip((compact.p[:,1]-.665)/.01,0,1)[:,None]
    compact.p+=(compact.p-attachment)*(.45*collar)
    mesh=glb.mesh('CompactWheatA',compact)
    turn=rng.uniform(0,2*np.pi,len(picks))
    angle=(turn[:,None]+np.arange(3)*2.1).ravel()[:stalk_count]
    x=np.repeat(xs,3)[:stalk_count]+.16*np.cos(angle)
    z=np.repeat(zs,3)[:stalk_count]+.16*np.sin(angle)
    positions=np.column_stack((x,ground(x,z)-.008,z))
    rotations=np.column_stack((np.zeros_like(x),np.sin(angle/2),np.zeros_like(x),np.cos(angle/2)))
    scales=np.repeat((rng.uniform(.735,1.045,stalk_count)/.88)[:,None],3,axis=1)
    # Keep a single shared mesh and spatially coherent batches for culling and LOD.
    tiles=np.floor(positions[:,[0,2]]/12).astype(int)
    coords,membership=np.unique(tiles,axis=0,return_inverse=True)
    order=np.argsort(membership,kind='stable')
    batches=np.split(order,np.cumsum(np.bincount(membership))[:-1])
    extension='EXT_mesh_gpu_instancing'
    glb.doc['extensionsUsed']=[extension]
    glb.doc['extensionsRequired']=[extension]
    for (i,j),ids in zip(coords,batches):
        name=f'WheatFieldA_{i}_{j}'
        glb.node(name,mesh)
        attributes={'TRANSLATION':glb.array(positions[ids]),'ROTATION':glb.array(rotations[ids],components=4),'SCALE':glb.array(scales[ids])}
        glb.doc['nodes'][-1]['extensions']={extension:{'attributes':attributes}}
