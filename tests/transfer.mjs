import assert from 'node:assert/strict';
export async function run(args){
  const {api,keys,hud,shot,wait,until,down,up,tap,config}=args;
  const {nav,carrier:c,ship,shipView,camera,universe}=api._internals;
  if(!c?.hull)throw Error('No carrier '+c?.error?.stack);
  const diag=()=>console.log('[carrier]',JSON.stringify({mode:c.drive.mode,gap:c.gap,same:c.same,active:c.active,
    pos:c.pos,visible:c.hull.group.visible,rel:c.hull.group.position,vel:nav.vel,cam:camera.position,system:universe.system.star.id}));
  diag();assert.ok(c.present&&c.hull.group.visible);
  await wait(2100);await shot('outbound');tap(84);
  await until(()=>c.approaching,'approach');
  await wait(4300);await shot('approach');
  await until(()=>c.inRange&&!c.approaching,'rendezvous');
  await wait(1050);await shot('rendezvous');diag();
  tap(66);await until(()=>c.active,'on board');
  await wait(2400);await shot('carrier');diag();
  assert.ok(!ship.group.visible&&!shipView.isCockpit(),'only carrier in external view');
  tap(86);await wait(1600);await shot('stern');
  tap(86);await wait(1700);await shot('beam');
  tap(86);await wait(1300);tap(66);await until(()=>!c.active,'HALCYON VII');
  await wait(1100);await shot('return');diag();
  assert.ok(ship.group.visible&&c.inRange);
  tap(66);await until(()=>c.active,'on board again');diag();
  if(config.flight)await(await import('./'+config.flight+'.mjs')).run(args);
}
