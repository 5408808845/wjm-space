import assert from 'node:assert/strict';
export async function run({api,keys,down,up,tap,wait,shot}){
  const {carrier:c,nav}=api._internals;
  assert.ok(c.active);
  assert.ok(c.target);
  const upAxis=new api._THREE.Vector3(0,1,0).applyQuaternion(nav.quat);
  keys.pointer('move',0,480,320,0,-130);
  assert.ok(c.mouse.y>0,'mouse up pitches toward dorsal axis');
  down(87);down(68);await wait(2700);up(87);up(68);tap(86);await wait(1400);
  assert.equal(c.view,1);
  console.log('[record]',c.view,c.target.id,nav.vel.length(),c.drive.omega.toArray());
  await shot('save');
}
