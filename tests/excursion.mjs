import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {landmarks} from '../engine/wjm/landmarks.js';

// Use exactly the interactive title, pause panel and keyboard. No camera,
// lighting, quality or clock setters in this test.
export async function run({api,ctx,config,win,doc,hud,shot,tap,down,up,wait,until,native}){
  const tag=config.tag||'trip';
  const places=(config.places||'canopy,ridge,reed,fen').split(',');
  const take=label=>shot(tag+'-'+label);
  const menu=async label=>{
    hud.sync(hud.screen());
    const target=hud.items.findIndex(([text])=>text===label);
    assert.ok(target>=0,label+' missing in '+hud.screen()+' '+hud.items.map(row=>row[0]));
    const count=(target+hud.items.length-hud.focus)%hud.items.length;
    for(let i=0;i<count;i++)tap(40);
    await wait(260);
    tap(13);
  };
  const file=config.slot?resolve('artifacts/slots',config.slot,'settings.json'):null;
  const get=()=>file?JSON.parse(readFileSync(file,'utf8')):{};
  const before=get();
  const checkSave=()=>{
    if(!file)return;
    ctx.save();const data=get();
    for(const name of Object.keys({...before,...data})){
      if(!name.startsWith('wjm.')&&name!=='deepspace.prefs.v1'&&name!=='deep-space.graphics.v1')
        assert.equal(data[name],before[name],name+' changed in excursion');
    }
  };
  tap(13);await until(()=>hud.screen()==='home','title');await wait(1150);await take('title');
  await menu('实景试飞');await wait(680);await take('destinations');
  for(const [index,id] of places.entries()){
    const place=landmarks[id];
    if(index){tap(27);await until(()=>hud.screen()==='pause','pause');await wait(500);await menu('切换试飞地点')}
    await until(()=>hud.screen()==='excursion','destinations');
    await menu(place.title);
    await until(()=>hud.screen()==='play'&&!api._internals.paused&&win.wjm.excursion.site===id,'arrival at '+id);
    const {universe,nav,ship,nodePipeline,celestialClock,spaceCtl,graphics,nearest}=api._internals;
    const p=universe.system.planets[0];
    await wait(2100);await take(id+'-loading');
    assert.equal(api.state,place.agl?'space':'walk');
    assert.ok(doc.pointerLockElement,'lost pointer lock at '+id);
    assert.equal(celestialClock.hours,place.hours);
    const start=performance.now();
    await wait(Number(config.settle)||(place.agl>1000?7400:place.agl?12000:17900));
    await until(()=>p.lod.debugStats().pending<6||performance.now()-start>29000,'mesh '+id);
    const local=p.worldPositionToLocal(nav.pos,new api._THREE.Vector3());
    const dir=new api._THREE.Vector3(...place.up).normalize();
    const dz=local.length()-p.R-p.height(dir)-place.agl;
    const dx=local.normalize().distanceTo(dir)*p.R;
    if(Math.abs(dz)>=12||dx>=10){
      const {walkCtl,nav}=api._internals;
      console.log('[departure from site]',id,JSON.stringify({dx,dz,velocity:nav.vel,hSpeed:walkCtl.hSpeed,walk:walkCtl.moveInput,grounded:walkCtl.grounded,swimming:walkCtl.swimming}));
      await take(id+'-unexpected');throw Error('drift at '+id+' '+dx+' '+dz);
    }
    const begin=native.screen(4),now=performance.now();
    await wait(2600);const end=native.screen(4),dt=(performance.now()-now)*.001;
    const cloud=nodePipeline.cloudPass;
    console.log('[trip]',id,JSON.stringify({dx,dz,clock:celestialClock.hours,sun:hud.solarTime(),fps:(end.frame-begin.frame)/dt,fg:(end.generated-begin.generated)/dt,
      enabled:spaceCtl.enabled,tier:graphics.tier,quality:end.quality,clouds:[cloud?.target?.width,cloud?.target?.height],mesh:p.lod.debugStats().visibleMaxLevel}));
    assert.ok(!end.failed && (!end.quality||end.evaluations>begin.evaluations));
    await take(id);
    const compare=async()=> (await import('./dlss-sweep.mjs')).sweep({api,native,hud,wait,until,config,take,id});
    if(config.compare&&!config.playHud)await compare();
    if(config.timing)await (await import('./gpu-time.mjs')).measure(hud.display,tag+'-'+id);
    tap(118);await wait(920);
    assert.equal(ship.debugHidden,false);
    assert.equal(doc.body.classList.contains('hide-hud'),false);
    await take(id+'-play');
    if(config.compare&&config.playHud)await compare();
    if(config.navigation)await (await import('./navigation-flight.mjs')).testCourse({api,wait,down,up});
    if(config.move){
      const old=nav.pos.clone();down(87);await wait(1630);up(87);await wait(950);
      console.log('[move]',id,nav.pos.distanceTo(old),nav.vel.length());
      assert.ok(nav.pos.distanceTo(old)>1,'motion '+id);
      await take(id+'-move');
    }
    checkSave();
  }
  tap(119);await wait(950);assert.ok(!api._internals.celestialClock.frozen);
  tap(27);await until(()=>hud.screen()==='pause','pause menu');
  await wait(450);await take('pause');
  if(config.time){
    await menu('星历快进');await wait(650);await take('ephemeris');
    await menu('等待日落');await until(()=>hud.screen()==='play','time warp');
    await wait(950);await take('warp');await wait(11000);await take('dusk');
    assert.ok(!hud.show('time-warp-indicator'),'skip still running');
    tap(27);await until(()=>hud.screen()==='pause','end');
  }
  await menu('返回标题');await wait(600);await take('done');
  assert.equal(hud.screen(),'restart');
  checkSave();
  console.log('[trip] voyage preserved',Object.keys(before).length);
}
