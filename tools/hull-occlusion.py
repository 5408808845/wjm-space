"""Bake two local visibility distances on the actual exported carrier.
Blender -b --factory-startup --disable-autoexec -P tools/hull-occlusion.py
The bake only reads the metre mesh, with no scene or .blend changes.
"""
from pathlib import Path
from math import sqrt, pi, cos, sin
import struct
from mathutils import Vector
from mathutils.bvhtree import BVHTree

root=Path(__file__).resolve().parents[1]/'engine'/'wjm'
coords=[]
normals=[]
faces=[]
with (root/'titanium.wjm').open('rb') as mesh:
    assert mesh.read(8)==b'WJMSHIP2'
    beam,height,length,layers,sockets=struct.unpack('<3f2I',mesh.read(20))
    assert length==10000 and layers==3 and sockets==13
    mesh.seek(16*sockets,1)
    for i in range(layers):
        nv,ni=struct.unpack('<II',mesh.read(8))
        start=len(coords)
        for v in struct.iter_unpack('<12f',mesh.read(48*nv)):
            coords.append(Vector((v[0],v[1],-v[2])))
            normals.append(Vector((v[3],v[4],-v[5])).normalized())
        for a,b,c in struct.iter_unpack('<3I',mesh.read(4*ni)):
            faces.append((a+start,b+start,c+start))
    assert not mesh.read()

tree=BVHTree.FromPolygons(coords,faces,all_triangles=True)
# Cosine-weighted hemisphere with a low discrepancy spiral. Stable across
# duplicated UV seams, since the sample sequence depends only on the normal.
rays=[]
samples=192
for i in range(samples):
    r=sqrt((i+.5)/samples)
    phi=pi*(3-sqrt(5))*i
    rays.append((r*cos(phi),r*sin(phi),sqrt(1-r*r)))
out=bytearray(struct.pack('<8s2I',b'WJMOCC01',len(coords),len(faces)))
cache={}
for p,n in zip(coords,normals):
    key=tuple(p)+tuple(n)
    if key not in cache:
        x=n.orthogonal().normalized()
        y=n.cross(x)
        origin=p+n*1.25
        near=far=0.
        for a,b,c in rays:
            dist=tree.ray_cast(origin, x*a+y*b+n*c,880)[3]
            if dist is None:
                continue
            near+=max(0.,1.-dist/86.)**2
            far+=1.-dist/880.
        cache[key]=bytes(round(255*max(0.,1.-t/samples)) for t in (near,far))
    out.extend(cache[key])
assert len(out)==16+len(coords)*2
(root/'titanium.ao.tmp').write_bytes(out)
(root/'titanium.ao.tmp').replace(root/'titanium.ao')
print('Titanium visibility:',len(coords),'vertices,',len(faces),'triangles,',len(cache),'unique sites,',samples,'rays per site')
