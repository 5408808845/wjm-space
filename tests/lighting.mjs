import assert from 'node:assert/strict';
export async function run(env){
  const {api,config,wait,shot,doc}=env;
  const T=api._THREE,{carrier:c,nav,universe,scene,sceneRadiance:sr,celestialClock,camera}=api._internals;
  assert.ok(c.active);
  const p=universe.system.planets[0],sun=p.sunDirWorld.clone().normalize(),V=T.Vector3;
  const report=label=>{
    const lighting=[];
    scene.traverseVisible(l=>{if(l.isDirectionalLight||l.isHemisphereLight||l.isAmbientLight||l.isPointLight&&l.intensity>0&&l.layers.test(camera.layers))lighting.push({kind:l.type,i:l.intensity,c:l.color.toArray(),ground:l.groundColor?.clone().multiplyScalar(l.intensity).toArray(),dir:l.position.clone().sub(l.target?.position||new V()).normalize().toArray(),shadow:l.castShadow})});
    const mesh=c.hull.group.children[0];
    console.log('[lighting]',label,JSON.stringify({shipSun:sun.clone().applyQuaternion(nav.quat.clone().invert()),planet:p.sunDirWorld,local:p.sunDirLocal,exposure:sr.exposure,lights:lighting,env:mesh.material.envMap?.isPMREMTexture,ibl:mesh.material.envMapIntensity,hullSun:c.hull.shade?.fields.hullSun,casts:mesh.castShadow,receives:mesh.receiveShadow,shadow:c.hull.shade?.last}));
  };
  celestialClock.frozen=true;
  const hull=c.hull.shade;
  if(config.probe&&hull){
    for(const m of hull.materials)m.envMapIntensity=+config.probe;
  }
  const tag=config.tag||'light';
  const pose=nav.quat.clone();
  const settle=async label=>{
    c.clearKeys();c.drive.reset();nav.vel.setScalar(0);
    await wait(2400);report(label);await shot(tag+'-'+label);
  };
  await settle('normal');
  if(!config.desk)doc.body.classList.add('hide-hud');
  c.preset(2,true);
  await settle('beam');
  c.wantRange=c.range=6800;
  const base=new V(0,1,0).applyQuaternion(pose).normalize();
  const right=new V().crossVectors(base,sun).normalize();
  const vertical=new V().crossVectors(sun,right).normalize();
  for(const [label,attitude] of [['light',[-.8,.44,.41]],['side',[-.12,.4,-.91]],['dark',[.88,-.45,.08]],['rake',[-.26,-.08,.96]]]){
    const ref=new V(...attitude).normalize(),r=new V(1,0,0).projectOnPlane(ref).normalize();
    const a=new T.Matrix4().makeBasis(r,new V().crossVectors(ref,r),ref);
    const b=new T.Matrix4().makeBasis(right,vertical,sun);
    nav.quat.setFromRotationMatrix(b.multiply(a.transpose())).normalize();
    await settle(label);
    if(config.diagnose&&label==='dark'){
      for(const m of hull.materials)m.envMapIntensity=0;
      await settle('noEnv');
      const mesh=c.hull.group.children[0];
      for(const m of hull.materials)m.userData.wgslWorld.uniforms.hullFlux={value:new T.Vector4(0,0,0,1)};
      await settle('direct');
      for(const m of hull.materials){
        m.userData.wgslWorld.uniforms.hullFlux={value:hull.fields.hullFlux};
        m.envMapIntensity=Number(config.probe||.32);
      }
    }
  }
  nav.quat.copy(pose);c.preset(0,true);
  if(!config.desk)doc.body.classList.remove('hide-hud');
  await wait(1600);
}
