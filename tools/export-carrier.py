"""Run with Blender -b --factory-startup --disable-autoexec Hel-Titanium.blend -P ... 
Only reads the blend. Normalise the tip-to-tip length and bake its actual colour
ramps/metal/roughness ranges, which an ordinary glTF export would lose.
"""
import bpy
import numpy as np
import struct, pathlib, json

root = pathlib.Path(__file__).resolve().parents[1]
output = root/'data'
output.mkdir(exist_ok=True)
objects = sorted([o for o in bpy.context.scene.objects if o.type == 'MESH'], key=lambda o:o.active_material.name)
assert len(objects)==3
assert all(o.matrix_world.is_identity for o in objects), "Apply transforms before exporting"
bounds = np.array([p for o in objects for p in o.bound_box])
mins, maxs = bounds.min(axis=0), bounds.max(axis=0)
mid = (maxs+mins)/2
scale = 10000/(maxs[1]-mins[1])
dims = (maxs-mins)*scale
print("Dimensions, metres:", dims)
out = open(output/'titanium.wjm.tmp','wb')
out.write(b'WJMSHIP2')
out.write(struct.pack('<3fI', dims[0], dims[2], dims[1], len(objects)))
layers = []
report = {'length':10000,'beam':dims[0],'height':dims[2],'source':pathlib.Path(bpy.data.filepath).name,'materials':[]}
def read(img):
    assert tuple(img.size)==(2048,2048)
    data = np.empty(2048*2048*4,dtype=np.float32)
    img.pixels.foreach_get(data)
    return data.reshape(2048,2048,4)
def compress(x):
    return (x.clip(0,1)*255+.5).astype('uint8')
def srgb(x):
    return np.where(x<=.0031308,12.92*x,1.055*np.power(np.maximum(x,0),1/2.4)-.055)
def swap(v): return -v[0],v[2],-v[1]
# Aft is +Y in the supplied Blender file. Turn 180 degrees about up so
# the forked end points down the ship's +Z flight axis. Discover the
# centres and radii of the thirteen existing ten-sided exit rings.
points = np.array([swap((np.array(v.co)-mid)*scale) for o in objects for v in o.data.vertices])
seeds = [(0,-206,-4443.6)]
for sign in (-1,1):
    seeds.extend((sign*x,y,z) for x,y,z in [
        (420,-237,-4275.8),(467,-431,-3758.5),(596,-349,-3758.5),
        (890,-654,-3538.3),(977,-697,-3538.3),(1059,-738,-3538.3)])
anchors = []
for x,y,z in seeds:
    selection=(np.abs(points[:,2]-z)<.10)&(np.hypot(points[:,0]-x,points[:,1]-y)<38)
    loop=np.unique(points[selection].round(2),axis=0)
    assert len(loop)==10, (x,y,z,len(loop))
    centre=loop.mean(axis=0)
    radii=np.linalg.norm(loop-centre,axis=1)
    assert radii.max()-radii.min()<2 and 16<radii.mean()<27
    anchors.append([*centre,radii.mean()])
report.update(bow="Blender -Y / local +Z",stern="Blender +Y / local -Z",exhausts_meters=anchors)
out.write(struct.pack('<I',len(anchors)))
out.write(np.asarray(anchors,dtype='<f4').tobytes())
print("Detected 13 exhaust rings on the original mesh")
for layer,o in enumerate(objects):
    m = o.active_material
    mesh = o.data
    mesh.calc_loop_triangles()
    mesh.calc_tangents()
    uv = mesh.uv_layers.active.data
    v = bytearray()
    unique = {}
    indices = []
    for tri in mesh.loop_triangles:
        for li in tri.loops:
            l = mesh.loops[li]
            xyz = (np.array(mesh.vertices[l.vertex_index].co)-mid)*scale
            # Native, metres left-handed Y up +Z bow. UV v=0 samples first
            # (bottom) row, as stored by Blender. Handedness flips bitangent.
            vertex = struct.pack('<3f3f4f2f',*swap(xyz),*swap(l.normal),*swap(l.tangent),-l.bitangent_sign,*uv[li].uv)
            if vertex not in unique:
                unique[vertex] = len(unique)
                v.extend(vertex)
            indices.append(unique[vertex])
    print(layer,m.name, len(unique),len(indices)//3)
    out.write(struct.pack('<II',len(unique),len(indices)))
    out.write(v)
    out.write(np.array(indices,dtype='<u4').tobytes())
    report['materials'].append(dict(name=m.name,vertices=len(unique),triangles=len(indices)//3))
    mesh.free_tangents()
    nodes = m.node_tree.nodes
    bs = next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    ramp = bs.inputs['Base Color'].links[0].from_node.color_ramp
    assert ramp.interpolation=='LINEAR'
    source = nodes['Image Texture'].image
    pixels = read(source)
    if not source.is_float and source.colorspace_settings.name == 'sRGB':
        rgb = pixels[:,:,:3]
        rgb[:] = np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
    # Cycles RGB-to-value conversion uses scene-linear luminance.
    gray = pixels[:,:,:3] @ np.array([.2126,.7152,.0722],dtype='f')
    for c in range(3):
        pixels[:,:,c] = np.interp(gray,[e.position for e in ramp.elements],[e.color[c] for e in ramp.elements])
    pixels[:,:,3]=1
    maps = read(nodes['Image Texture.001'].image)
    params = read(nodes['Image Texture.002'].image) if 'Image Texture.002' in nodes else np.full_like(maps,.5)
    for key,chan in [('Roughness',2),('Metallic',3)]:
        n = bs.inputs[key].links[0].from_node
        src = ['Red','Green','Blue'].index(n.inputs[0].links[0].from_socket.name)
        lo,hi = [n.inputs[i].default_value for i in (3,4)]
        params[:,:,chan] = lo+(hi-lo)*maps[:,:,src]
    layers.append((pixels,params))
out.close()
(output/'titanium.wjm.tmp').replace(output/'titanium.wjm')

# Separate mip chains keep startup independent of Blender, Python and codecs.
# Binary format: two RGBA8 Texture2DArray resources, 3 slices, 12 mips each.
with (output/'titanium.maps').open('wb') as out:
    for idx in range(2):
        for values in layers:
            a = values[idx]
            while True:
                h = a.shape[0]
                pixels = compress(srgb(a) if idx==0 else a)
                out.write(pixels.tobytes())
                if h==1: break
                a = .25*(a[::2,::2]+a[1::2,::2]+a[::2,1::2]+a[1::2,1::2])
(output/'titanium.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print("Exported", output)
