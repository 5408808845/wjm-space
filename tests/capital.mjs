import assert from 'node:assert/strict';
import '../runtime/common.mjs';
const T=await import('three');
import {readFileSync} from 'node:fs';
const {CapitalDrive,TICK,CRUISE,LIGHT,ahead}=await import('../engine/wjm/drive.js');
const {decodeHull}=await import('../engine/wjm/titanium.js');
const hull=decodeHull(new Uint8Array(readFileSync(new URL('../engine/wjm/titanium.wjm',import.meta.url))).buffer);
const box=new T.Box3();
let signed=0;
for(const g of hull.geometry){
  box.union(g.boundingBox);
  const a=g.attributes.position,n=g.attributes.normal,b=g.index.array;
  for(let i=0;i<b.length;i+=3){
    const points=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(a,b[i+j]));
    const cross=points[1].sub(points[0]).cross(points[2].sub(points[0]));
    signed+=cross.dot(new T.Vector3().fromBufferAttribute(n,b[i]));
  }
}
const sockets=JSON.parse(readFileSync(new URL('../engine/wjm/titanium.json',import.meta.url))).exhausts_meters;
assert.ok(signed>0&&hull.ports.length===13&&hull.ports.every(([x,y,z,r],i)=>z>0&&
  [x,y,-z,r].every((a,j)=>Math.abs(a-sockets[i][j])<.001)),'outward normals and outlets at stern');
assert.ok(Math.abs(box.max.z-box.min.z-10000)<.01,'10 km');
const nav={pos:new T.Vector3(),vel:new T.Vector3(),quat:new T.Quaternion()};
let jumps=0;
const drive=new CapitalDrive(nav,{jump:()=>jumps++});
function run(seconds,controls={}){
  for(let frame=0;frame<Math.round(seconds*60);++frame)drive.advance(1/60,controls);
}
const curve=[];
for(const seconds of [1,9,28]){run(seconds,{thrust:true});curve.push(nav.vel.length())}
console.log('Hull',hull.beam,hull.height,hull.length,'ports',hull.ports.length,'acceleration at 1,10,38s',curve);
assert.ok(curve[0]<8&&curve[1]>450&&curve[2]>3170&&curve[2]<3300);
drive.reset();nav.vel.set(0,0,-CRUISE);
console.log('Turn radius',drive.radius*.001,'km');assert.ok(drive.radius>2200000);
run(15,{yaw:1,pitch:.1});assert.ok(drive.forward.x>0&&drive.forward.y>0);
const omega=drive.omega.length();run(4);
console.log('Residual angular rate',drive.omega.length()/omega);
assert.ok(drive.omega.length()/omega>.589&&drive.omega.length()/omega<.593);
assert.ok(drive.engage());run(6.4);assert.equal(drive.mode,'spool');
run(.1);assert.equal(drive.mode,'warp');run(11.5);
assert.ok(Math.abs(nav.vel.length()/LIGHT-1.35)<.00001);
assert.ok(drive.engage());run(5);assert.equal(drive.mode,'cruise');
assert.ok(drive.charge());run(7.95);assert.equal(jumps,0);run(.05);assert.equal(jumps,1);
assert.equal(ahead(new T.Vector3(),new T.Vector3(0,0,-1),new T.Vector3(0,0,-1700000),100000),1600000);
const outcomes=[];
for(const fps of [24,30,60,120,144,240]){
  nav.pos.set(0,0,0);nav.quat.identity();nav.vel.setScalar(0);drive.reset();
  for(let i=0;i<50*fps;i++)drive.advance(1/fps,{thrust:true,yaw:1});
  outcomes.push(nav.pos.clone());
}
assert.ok(outcomes.every(p=>p.distanceTo(outcomes[0])<.00001));
console.log('Flight checks OK at 24–240 Hz, tick',TICK);
