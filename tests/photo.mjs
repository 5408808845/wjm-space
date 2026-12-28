import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
export async function run(env){
  const {api,shot,wait,until,tap,hud}=env;
  const pm=api._internals.photoMode;
  tap(80);await until(()=>pm.active,'photo mode',4000);
  const fov=pm.rig.fov,grid=pm.settings.grid;
  tap(71);tap(37);await wait(800);
  console.log('[lens]',pm.activeTab,fov,pm.rig.fov,pm.settings.grid);
  assert.ok(pm.rig.fov<fov);assert.notEqual(grid,pm.settings.grid);
  await shot('photo');
  tap(51);tap(39);await wait(600);await shot('grade');
  tap(52);await wait(420);tap(53);await wait(400);
  tap(72);await until(()=>pm.uiHidden,'clean viewport',2500);await wait(900);
  const result=await pm.requestCapture({clean:true,download:true});
  const bytes=readFileSync(result.file);
  assert.ok(bytes.length>42000);assert.equal(bytes.readUint32BE(16),result.width);
  assert.equal(bytes.readUint32BE(20),result.height);await wait(1000);
  tap(72);tap(49);await wait(400);tap(13);
  await until(()=>!pm._pendingCapture&&!pm._captureBusy,'shutter',12000);
  await wait(900);tap(27);await until(()=>!pm.active,'resume flight',4000);
  await wait(700);assert.equal(hud.screen(),'play');
  tap(123);await wait(1000);await shot('resume-photo');
}
