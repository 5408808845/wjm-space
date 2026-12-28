// Keep the camera at one spot while the last terrain and vegetation jobs
// settle. Report base rendered frames and real generated frames separately.
export async function run(env){
  const {api,config,wait,shot,ctx,native,secs}=env;
  const {drainStats}=await import('../runtime/dx12.mjs');
  drainStats(1);
  const sample=()=>({t:performance.now(),gpu:ctx.gpu.stats(),s:native.screen(4),
    cpu:process.cpuUsage(),mem:process.memoryUsage()});
  const run=async(stage,count,delay=5000)=>{
    let a=sample();
    for(let i=0;i<count;i++){
      await wait(delay);
      const b=sample(),dt=(b.t-a.t)*.001,n=b.s.frame-a.s.frame;
      const {nearest}=api._internals;
      const t=nearest?.lod?.debugStats?.();
      const cores=(b.cpu.user-a.cpu.user+b.cpu.system-a.cpu.system)/1e6/dt;
      console.log('[bench '+secs()+']',stage,
        (n/dt).toFixed(1)+' fps',((n+b.s.generated-a.s.generated)/dt).toFixed(1)+' withFG',
        'calls',Math.round((b.gpu.calls-a.gpu.calls)/n),'submits',((b.gpu.submits-a.gpu.submits)/n).toFixed(1),
        'jobs',t?.pending,'LOD',t?.visibleMaxLevel,'cores',cores.toFixed(2),
        'rss',Math.round(b.mem.rss/1e6),'heap',Math.round(b.mem.heapUsed/1e6));
      if(config.metrics)console.log('[cost]',drainStats(n));
      if(stage==='ground'){
        const v=api._internals.shipView;
        console.log('[hydraulic]',v.rampTarget,v.rampT,v.rampMax,v.rampWalkable(true),v.ship.parkAmt,v.ship.hoverMode,v.t);
      }
      a=b;
    }
  };
  await run('orbit',2,3000);
  if(!config.ocean)api.land(0,160,'meadow');else api.coast(0,1200);
  const name=config.ocean?'sea':'ground';
  await run(name,4);await shot(name+'-early');
  const end=config.histogram?(await import('./histogram.mjs')).capture(native):null;
  const stop=config.trace?await (await import('./profile.mjs')).sample():null;
  await run(name,Number(config.samples||6));await stop?.(name);end?.();
  await shot(name+'-stable');
  if(config.more)await(await import('./'+config.more+'.mjs')).run(env);
}
