import {Vector3 as V,Quaternion as Q,MathUtils} from 'three';
import {BOOST} from './drive.js';

const valid=(a,n=3,max=1e19)=>Array.isArray(a)&&a.length===n&&a.every(v=>Number.isFinite(v)&&Math.abs(v)<=max);
const {clamp}=MathUtils;

// Store a rigid pose in its primary's frame, even if the primary is on the
// far side of its orbit on the next launch. Unbound poses are star-relative.
export function freezePose(origin,orientation,pos,quat,velocity){
  const inv=orientation?.clone().invert()||new Q();
  return {
    position:pos.clone().sub(origin||new V()).applyQuaternion(inv).toArray(),
    orientation:inv.clone().multiply(quat).normalize().toArray(),
    velocity:velocity.clone().applyQuaternion(inv).toArray()
  };
}
export function thawPose(origin,orientation,data){
  if(!data||!valid(data.position)||!valid(data.orientation,4,1.01)||!valid(data.velocity,3,1e9))return null;
  const frame=orientation||new Q();
  const quat=new Q().fromArray(data.orientation);
  if(Math.abs(quat.lengthSq()-1)>.005)return null;
  return {
    pos:new V().fromArray(data.position).applyQuaternion(frame).add(origin||new V()),
    rot:quat.premultiply(frame).normalize(),
    vel:new V().fromArray(data.velocity).applyQuaternion(frame).clampLength(0,BOOST)
  };
}
export function primaryFor(system,pos){
  let body=null,distance=Infinity;
  for(const p of system.planets){
    const d=pos.distanceToSquared(p.posUniv);
    if(d<distance&&d<Math.max(p.R*10,5*(p.atmoHeight||0))**2){body=p;distance=d}
  }
  return body;
}
export function snapshotFlagship(c){
  // Keep the selected ship at the top level for the existing save and
  // teleport paths. A parked companion never owns the player's pose.
  const parked=c.members?.find(other=>other!==c&&!other.anchored);
  const main=freezeShip(c);
  if(!main)return parked?freezeShip(parked):undefined;
  if(parked){
    const other=freezeShip(parked);
    if(other){delete other.shuttle;main.parked=other}
  }
  return main;
}
function freezeShip(c){
  if(c.anchored||!c.systemId||!c.hull)return;
  const {nav,active,drive}=c;
  const system=c.universe().system;
  const host=active?primaryFor(system,nav.pos):null;
  const origin=active?host?.posUniv:c.hostId?c.lastBodyPos:null;
  const orientation=active?host?.frameOrientation:c.hostId?c.lastFrame:null;
  const moving=active&&drive.mode==='cruise';
  const pose=active?freezePose(origin,orientation,nav.pos,nav.quat,moving?nav.vel:new V()):
    freezePose(origin,orientation,c.pos,c.rot,c.vel);
  // Also remember the launch position of HALCYON while it is alongside.
  const alongside=!active&&c.systemId===system.star.id&&c.state()==='space'&&nav.pos.distanceTo(c.pos)<200000;
  return {version:1,hull:c.id,active,systemId:c.systemId,primary:active?host?.bodyId:c.hostId,pose,
    shuttle:alongside?freezePose(origin,orientation,nav.pos,nav.quat,nav.vel):undefined,
    angular:moving?drive.omega.toArray():undefined,
    target:c.target?.id,destination:c.targetBody,view:c.view,side:c.side};
}
export function restoreFlagship(c,data){
  if(!data)return null;
  // Pre-TH saves only had a single playable ship, the Hel-Titanium.
  const ship=c.members?.find(v=>v.id===(data.hull||'titanium')&&v.hull)??c;
  const other=c.members?.find(v=>v!==ship&&v.id===data.parked?.hull&&v.hull);
  if(other)restoreShip(other,{...data.parked,active:false,shuttle:null});
  const restored=restoreShip(ship,data);
  if(restored)c.select?.(ship);
  return restored;
}
function restoreShip(c,data){
  if(!data||data.version!==1||typeof data.systemId!=='string'||typeof data.active!=='boolean')return null;
  const u=c.universe(),system=u.system,here=system.star.id===data.systemId;
  if(!here&&(data.active||!u.starById(data.systemId)))return null;
  const id=typeof data.primary==='string'?data.primary:null;
  const host=here&&id?(system.bodyById.get(id)||
    (system.spec.bodies.some(b=>b.bodyId===id)&&system.buildBody(id,{deferRoots:true}))):null;
  if(here&&id&&!host)return null;
  const pose=thawPose(host?.posUniv,host?.frameOrientation,data.pose);
  if(!pose)return null;
  const shuttle=here&&!data.active?thawPose(host?.posUniv,host?.frameOrientation,data.shuttle):null;
  if(shuttle&&shuttle.pos.distanceTo(pose.pos)>201000)return null;
  c.systemId=data.systemId;c.hostId=id;c.host=host||null;
  c.lastBodyPos.copy(host?.posUniv||new V());c.lastFrame.copy(host?.frameOrientation||new Q());
  c.offset.fromArray(data.pose.position).applyQuaternion(c.lastFrame);
  c.pos.copy(pose.pos);c.rot.copy(pose.rot);c.vel.copy(pose.vel);
  c.active=data.active;c.anchored=false;c.transported=false;c.same=here;
  c.side=data.side===-1?-1:1;c.guidance=null;c.clearKeys();c.cancelCourse();
  const pilot=c.active?pose:shuttle;
  if(pilot){
    c.nav.pos.copy(pilot.pos);c.nav.quat.copy(pilot.rot);c.nav.vel.copy(pilot.vel);
    c.ship.shipQuat?.copy(pilot.rot);c.shipView.closeRamp();c.shipView.forceChase();
    c.ship.group.visible=!c.active;c.ui.setCockpitView(false);
    c.spaceCtl.clearTransientInput();c.spaceCtl.focus=null;
  }
  c.present=here&&(c.active||c.nav.pos.distanceTo(c.pos)<4500000);
  c.gap=c.active?0:c.present?c.hullDistance(c.nav.pos):Infinity;
  if(c.active){
    c.preset(Number.isInteger(data.view)?clamp(data.view,0,2):0,true);
    c.drive.reset();c.checkBounds();
    if(valid(data.angular,3,.04))c.drive.omega.fromArray(data.angular);
    const star=typeof data.target==='string'?u.starById(data.target):null;
    if(star&&star.id!==system.star.id){
      c.target=star;c.targetBody=typeof data.destination==='string'?data.destination:null;
    }else c.nearestTarget();
  }
  c.invalidate();
  console.log('[voyage] restored',c.systemId,c.active?'flagship':shuttle?'alongside':'independent',id);
  return {pilot:!!pilot,host:host||null};
}
