// The public build uses a geometric flight-test vehicle. No mesh, material
// samples, socket coordinates or baked maps are required from an art pack.
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export function prototypeHull(){
  const parts=[[],[],[]],ports=[];
  function block(layer,x,y,z,w,h,d){
    parts[layer].push(new T.BoxGeometry(w,h,d).translate(x,y,z));
  }
  block(0,0,0,0,800,650,10000);
  block(1,0,350,1600,960,110,6100);
  block(1,0,535,2400,540,320,1420);
  block(2,0,710,2700,780,70,480);
  for(const side of [-1,1]){
    block(0,side*615,0,550,440,430,8030);
    block(1,side*910,0,930,425,590,7540);
    for(let i=0;i<14;i++){
      block(i%4===0?2:1,side*735,265,4200-i*515,630,128,425);
      block(1,side*823,-325,4250-i*506,540,185,380);
    }
    for(let i=0;i<6;i++)block(2,side*320,345,-1780-510*i,55,36,360);
  }
  for(let i=-2;i<=2;i++){
    const x=i*424;
    const tube=new T.CylinderGeometry(161,205,460,16).rotateX(Math.PI/2).translate(x,0,4770);
    parts[0].push(tube);ports.push([x,0,5000,146]);
  }
  const geometry=parts.map(pieces=>{
    const geom=mergeGeometries(pieces);
    geom.setAttribute('color',new T.BufferAttribute(new Float32Array(geom.attributes.position.count*3).fill(1),3));
    geom.computeBoundingBox();geom.computeBoundingSphere();
    return geom;
  });
  const packed=Uint8Array.of(57,65,77,255,172,179,182,255,215,117,34,255,
    128,128,140,185,128,128,105,175,128,128,125,85);
  return {model:{length:10000,beam:2245,height:1265,geometry,ports},packed};
}
