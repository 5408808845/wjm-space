import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {measure} from './gpu-time.mjs';

// Exercise the settings menu's actual async resize path. Exclude shader warmup,
// screenshots, GPU queries and the first few generated frames from wall time.
export async function sweep({api,native,hud,wait,until,config,take,id}){
  const sample=()=>({t:performance.now(),...native.screen(4)});
  const initial=sample(), rows=[], {nodePipeline}=api._internals;
  assert.ok(initial.srSupported);
  async function select(q){
    if(sample().quality!==q)hud.change('quality',q);
    await until(()=>sample().quality===q,'mode '+q);
    await wait(Number(config.warm)||3200);
  }
  try{
    for(const q of (config.order||'1,2,3,1').split(',').map(Number)){
      await select(q);
      const {drainStats}=await import('../runtime/dx12.mjs');
      const stop=config.cpu&&await (await import('./profile.mjs')).sample();
      drainStats(1);
      const start=sample();
      await wait(Number(config.interval)||5500);
      const end=sample(),dt=(end.t-start.t)/1000, n=end.frame-start.frame;
      if(config.metrics)console.log('[cost]',q,drainStats(n));
      if(stop)await stop(config.tag+'-'+id+'-'+q);
      const cloud=nodePipeline.cloudPass?.target;
      const row={q,input:[end.sceneWidth,end.sceneHeight],output:[end.width,end.height],
        clouds:[cloud?.width,cloud?.height],frames:n,sr:end.evaluations-start.evaluations,
        base:n/dt,display:(end.presents-start.presents)/dt,extra:(end.generated-start.generated)/dt,
        status:end.status,bad:end.badFrames};
      console.log('[sweep]',id,JSON.stringify(row));rows.push(row);
      writeFileSync('artifacts/'+config.tag+'-'+id+'.json',JSON.stringify(rows,null,2));
      assert.equal(end.failed,false);assert.equal(end.quality,q);assert.ok(n>0);
      if(q)assert.ok(row.sr>=n-2,'SR is not evaluating');
      if(initial.fg)assert.ok(row.extra>0,'lost frame generation');
      if(config.gpu)await measure(hud.display,config.tag+'-'+id+'-'+q);
      await take(id+'-mode'+q);
    }
    const widths=[1,2,3].map(q=>rows.find(r=>r.q===q)?.input[0]);
    if(widths.every(Boolean))assert.ok(widths[0]>widths[1]&&widths[1]>widths[2]);
  }finally{
    if(sample().quality!==initial.quality)await select(initial.quality);
  }
}
