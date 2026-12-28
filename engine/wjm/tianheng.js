// Blender 5 master and binary format are in tools/tianheng.py and shipyard.py.
// Coordinates are ship-local metres. Positions and signed index deltas are
// little-endian. The block table stores cumulative element counts per LOD.
import * as T from 'three';
import {webgpuPort} from '../src/webgpu/registry.js';

function check(ok){
  if(!ok)throw Error('Damaged or incompatible Tianheng ship archive');
}
export function decodeTianheng(buffer){
  const view=new DataView(buffer),read=new TextDecoder();
  check(buffer.byteLength>=12&&read.decode(new Uint8Array(buffer,0,8))==='WJMTH001');
  const n=view.getUint32(8,true);
  check(n>0&&n%4===0&&n<65536&&12+n<buffer.byteLength);
  const {batches,ports,scale,size,pitch,rays}=JSON.parse(read.decode(new Uint8Array(buffer,12,n)));
  check(size===2048&&pitch>0&&scale?.length===3&&scale.every(k=>k>0)&&batches?.length===23);
  check(ports?.length===16&&ports.every(v=>v.length===4&&v.every(Number.isFinite)&&v[2]>4000&&v[3]>0));
  const geometry=[],bounds=new T.Box3();
  const bytes=new Uint8Array(buffer),signed=new Int8Array(buffer);
  let offset=12+n;
  for(const {count,levels} of batches){
    const total=levels[2],end=offset+count*12+total*2;
    check(Number.isSafeInteger(count)&&count>0&&end<=buffer.byteLength&&levels.length===3&&
      levels.every((l,i)=>Number.isSafeInteger(l)&&l%3===0&&l>=(levels[i-1]??0)));
    const p=new Float32Array(3*count),normal=new Float32Array(p.length),color=new Float32Array(p.length);
    const uv=new Float32Array(count*2);
    for(let i=0;i<count;++i,offset+=12){
      const j=i*3,axis=bytes[offset+9];
      const x=p[j]=view.getInt16(offset,true)/scale[0];
      const y=p[j+1]=view.getInt16(offset+2,true)/scale[1];
      const z=p[j+2]=view.getInt16(offset+4,true)/scale[2];
      normal[j]=signed[offset+6]/127;normal[j+1]=signed[offset+7]/127;normal[j+2]=signed[offset+8]/127;
      color[j]=bytes[offset+10]/255;color[j+1]=bytes[offset+11]/255;color[j+2]=1;
      // Same dominant-axis UV projection as the .blend, including the
      // longitudinal shift from the bow to the centre of mass.
      uv[i*2]=(axis===0?x:z+5000)/pitch+.137*axis;
      uv[i*2+1]=(axis===2?x:y)/pitch+.375*axis;
    }
    const index=new Uint32Array(total);
    let last=0;
    for(let i=0;i<total;i++,offset+=2){
      last+=view.getInt16(offset,true);
      check(last>=0&&last<count);
      index[i]=last;
    }
    const g=new T.BufferGeometry();
    for(const [k,array] of Object.entries({position:p,normal,color,uv})){
      g.setAttribute(k,new T.BufferAttribute(array,k==='uv'?2:3));
    }
    g.setIndex(new T.BufferAttribute(index,1));
    g.userData.levels=levels;g.computeBoundingBox();g.computeBoundingSphere();
    bounds.union(g.boundingBox);geometry.push(g);
  }
  check(offset+4*size*size===buffer.byteLength&&bounds.min.z===-5000&&bounds.max.z===5000);
  const {x:beam,y:height,z:length}=bounds.getSize(new T.Vector3());
  return {beam,height,length,geometry,ports,batches,rays,size,plating:bytes.subarray(offset)};
}

export function finish(model,texture){
  const {plating,size,batches}=model;
  const pigment=new Uint8Array(plating.length),normal=new Uint8Array(plating.length);
  const finish=new Uint8Array(plating.length);
  for(let j=0;j<plating.length;j+=4){
    const x=plating[j]/127.5-1,y=plating[j+1]/127.5-1;
    normal[j]=plating[j];normal[j+1]=plating[j+1];
    normal[j+2]=Math.round(127.5*(1+Math.sqrt(Math.max(0,1-x*x-y*y))));
    pigment[j]=pigment[j+1]=pigment[j+2]=plating[j+2];
    finish[j+1]=plating[j+3];finish[j]=finish[j+2]=255;
    pigment[j+3]=normal[j+3]=finish[j+3]=255;
  }
  delete model.plating;
  const maps={map:texture(pigment,false,size),normalMap:texture(normal,false,size),roughnessMap:texture(finish,false,size)};
  const white={map:texture(Uint8Array.of(255,255,255,255),false,1)};
  return (i,shade)=>{
    const b=batches[i],tint=new T.Color('#'+b.base);
    const mat=new T.MeshStandardMaterial({
      name:'天衡级 / '+b.name,...(b.texture?maps:white),vertexColors:true,
      color:b.emission?tint.clone().multiplyScalar(.1):tint,metalness:b.metal,
      roughness:b.roughness*(b.texture?1.16:1),envMapIntensity:.25,
      emissive:b.emission?tint:0,emissiveIntensity:b.emission
    });
    webgpuPort('standard-material')?.(mat,true);
    shade.attach(mat);
    return mat;
  };
}
