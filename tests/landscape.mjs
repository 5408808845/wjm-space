import assert from 'node:assert/strict';
const places={
  // local unit vector, heading from east, altitude above ground, pitch, light elevation
  forest:[[-.1282315258,-.4798307692,.8679395766],205,930,-11,23],
  canopy:[[.7994851307,-.0279846154,.6000336549],150,450,-12,18],
  jungle:[[.9553622896,.2734615385,-.1118109234],232,490,-10,21],
  glen:[[.4203524345,.0086615385,.9073195736],292,990,-13,23],
  vale:[[-.0293152712,.0917076923,.9953543661],340,1220,-13,20],
  marsh:[[.569671318,.281096517,-.7723078],null,0,-4,5],
  fen:[[.5694072408,.281530117,-.772344604],null,0,-6,4],
  pool:[[.5698639305,.2813673013,-.7720670583],null,0,-6,4],
  inlet:[[.5691962198,.2815350015,-.7724983536],null,0,-5.5,4],
  lake:[[.5699283166,.2812155214,-.7720748309],null,0,-5,5],
  reed:[[.5694755149,.28177128,-.772206309],null,0,-4.5,3.2],
  ice:[[.8289888767,.2862615385,.4804495539],42,2650,-20,31],
  crest:[[.0208826317,.4003538462,-.916122652],337,2300,-18,27],
  edge:[[.023815664,.3699846154,-.9287325764],290,2930,-19,30],
  ridge:[[.2097140248,.0799846154,-.9744857562],277,2510,-19,28],
  fell:[[.0276861207,-.5873692308,.8088453903],221,2210,-17,30],
  fold:[[-.0845312635,.1276769231,-.9882069969],69,2200,-22,31]
};
const RAD=Math.PI/180;
export async function run(env){
  const {api,config,shot,wait,native,doc,win}=env;
  const {universe,nodePipeline,shipView,nav,ship,walkCtl,celestialClock,graphics,camera}=api._internals;
  const V=api._THREE.Vector3,p=universe.system.planets[0];
  celestialClock.frozen=true;
  assert.equal(p.type,'lush');
  console.log('[landscape]',graphics.tier,p.R,p.seed,JSON.stringify(graphics.settings));
  const desk=!!config.desk;
  if(!desk)doc.body.classList.add('hide-hud');
  const extras=config.coords?JSON.parse(decodeURIComponent(config.coords)):{};
  for(const name of (config.places||'forest,marsh,ridge').split(',')){
    const [dir,heading,agl,tilt,alt]=extras[name]||places[name];
    const up=new V(...dir).normalize(),e=new V(up.z,0,-up.x).normalize(),n=new V().crossVectors(up,e);
    const local=(a)=>e.clone().multiplyScalar(Math.cos(a*RAD)).addScaledVector(n,Math.sin(a*RAD));
    const horizontal=v=>Math.atan2(v.dot(n),v.dot(e))/RAD;
    const ground=p.height(up),period=p.spec?.rotationPeriodHours||24;
    const wantLight=Number(config.sun??alt),wantHead=Number(config.heading??heading);
    let best=Infinity,hours=0;
    if(config.hour)hours=Number(config.hour);
    else for(let i=0;i<480;i++){
      const t=period*i/480;
      universe.system.updateCelestial(t);
      const sun=p.sunDirLocal,angle=Math.asin(Math.min(1,Math.max(-1,up.dot(sun))))/RAD;
      const aim=Math.cos((horizontal(sun)-wantHead)*RAD);
      const desired=heading===null?0:(agl>2000?.03:.5);
      const error=Math.abs(angle-wantLight)+(heading===null?0:Math.abs(aim-desired)*4);
      if(error<best){best=error;hours=t}
    }
    api.setTime(hours);
    // The physics step consumes the previous body's rotation once. Advance
    // it here before setting the survey pose on the new sidereal meridian.
    await wait(440);
    const forward=heading===null&&!config.heading?local(horizontal(p.sunDirLocal)+Number(config.turn||0)):local(wantHead+Number(config.turn||0));
    const clearance=Number(config.agl??agl),pitch=Number(config.pitch??tilt)*RAD;
    if(clearance){
      assert.ok(api.teleport(0,(ground+clearance)/p.R,{dir:up.toArray(),forward:forward.toArray(),pitch,horizon:true}));
      nav.vel.setScalar(0);shipView.forceChase();shipView.closeRamp();
    }else{
      assert.ok(api.landAt(0,up.toArray(),forward.toArray()));
      walkCtl.pitch=pitch;walkCtl.update(.001);
    }
    ship.debugHidden=!desk;
    console.log('[visit]',name,JSON.stringify({dir:up,h:ground,agl:clearance,heading:horizontal(forward),pitch,hours,rotation:period,sun:horizontal(p.sunDirLocal),alt:Math.asin(up.dot(p.sunDirLocal))/RAD}));
    const begin=performance.now();
    const hold=+config.settle||(clearance>1800?9500:clearance?16000:26000);
    await wait(hold);
    for(let k=0;k<36;k++){
      if(p.lod.debugStats()?.pending<5||performance.now()-begin>hold+12000)break;
      await wait(360);
    }
    const here=p.worldPositionToLocal(nav.pos,new V()),dist=here.length();
    console.log('[camera]',name,dist-p.R-ground,here.normalize().distanceTo(up)*p.R);
    assert.ok(Math.abs(dist-p.R-ground-clearance)<100,'camera left surface at '+name);
    const start=native.screen(4),at=performance.now();
    await wait(2350);
    const end=native.screen(4),dt=(performance.now()-at)*.001,cl=nodePipeline.cloudPass;
    console.log('[scenery]',name,JSON.stringify({fov:camera.fov,sun:horizontal(p.sunDirLocal),alt:Math.asin(up.dot(p.sunDirLocal))/RAD,frame:(end.frame-start.frame)/dt,fg:(end.generated-start.generated)/dt,
      agl:api._internals.nearestAlt,jobs:p.lod.debugStats().pending,mesh:p.lod.debugStats().visibleMaxLevel,
      volumetric:!!cl?.volume,cloud:[cl?.target?.width,cl?.target?.height],time:performance.now()-begin}));
    await shot((config.tag||'land')+'-'+name);
    if(config.rotations){
      for(const angle of config.rotations.split(',').map(Number)){
        const aim=local(horizontal(forward)+angle);
        if(clearance){
          api.teleport(0,(ground+clearance)/p.R,{dir:up.toArray(),forward:aim.toArray(),pitch,horizon:true});
          shipView.forceChase();
        }else{
          walkCtl.yaw=Math.atan2(aim.dot(e),aim.dot(n));
          walkCtl.update(.001);
        }
        await wait(3400);await shot((config.tag||'land')+'-'+name+'-'+angle);
      }
    }
    if(config.linger)await wait(1000*Number(config.linger));
  }
  doc.body.classList.remove('hide-hud');
  ship.debugHidden=false;
}
