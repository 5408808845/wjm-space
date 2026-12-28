import {globals} from '../runtime/dx12.mjs';
import {writeFileSync} from 'node:fs';
// GPU timestamps inside the actual render/compute passes. Resolve once every
// few frames, without synchronising per draw. Native presentation and DLSS
// run outside this recorder and are not included in the pass sum.
export async function measure(display,label,n=8){
  const {device}=display;
  if(!device.features.has('timestamp-query'))return;
  const limit=2048;
  const query=device.createQuerySet({type:'timestamp',count:limit});
  const B=globals.GPUBufferUsage;
  const resolved=device.createBuffer({size:limit*8,usage:B.QUERY_RESOLVE|B.COPY_SRC});
  const staging=device.createBuffer({size:limit*8,usage:B.COPY_DST|B.MAP_READ});
  const CE=globals.GPUCommandEncoder.prototype;
  const restore=[],span=[],frames=[];
  let complete,active=false,start=0,stop=0;
  const result=new Promise(done=>complete=done);
  const timer=setTimeout(()=>complete(),6000);
  try{
    for(const method of ['beginRenderPass','beginComputePass']){
      const old=CE[method];
      restore.push(()=>CE[method]=old);
      CE[method]=function(d={}){
        if(!active||d.timestampWrites||span.length*2>=limit)return old.call(this,d);
        const ix=span.length*2;
        const row={label:d.label||this.label||d.colorAttachments?.[0]?.view?.label||'',pipelines:[]};
        span.push(row);
        const pass=old.call(this,{...d,timestampWrites:{querySet:query,beginningOfPassWriteIndex:ix,endOfPassWriteIndex:ix+1}});
        const set=pass.setPipeline;
        pass.setPipeline=function(p){if(!row.label&&p.label&&row.pipelines.length<2&&!row.pipelines.includes(p.label))row.pipelines.push(p.label);return set.call(this,p)};
        return pass;
      };
    }
    const before=display.beforeFrame,after=display.afterFrame;
    restore.push(()=>{display.beforeFrame=before;display.afterFrame=after});
    display.beforeFrame=function(...args){start=performance.now();active=true;return before.apply(this,args)};
    display.afterFrame=function(...args){
      const submitted=this.resolved;
      const res=after.apply(this,args);
      if(submitted&&active){
        frames.push({end:span.length,wall:performance.now()-start});
        if(frames.length>=n||span.length>limit*.32){stop=span.length;complete()}
      }
      active=false;return res;
    };
    await result;
    if(!stop||!frames.length){console.warn('No GPU timestamps',label);return}
    const cmd=device.createCommandEncoder({label:'profile.resolve'});
    cmd.resolveQuerySet(query,0,stop*2,resolved,0);
    cmd.copyBufferToBuffer(resolved,0,staging,0,stop*16);
    device.queue.submit([cmd.finish()]);
    for(const fn of restore.splice(0))fn();
    await staging.mapAsync(globals.GPUMapMode.READ);
    const time=new BigUint64Array(staging.getMappedRange()),rows=new Map();
    let total=0;
    for(let i=0;i<stop;i++){
      const ms=Number(time[i*2+1]-time[i*2])/1e6;
      if(!Number.isFinite(ms)||ms<0||ms>2000)continue;
      const key=span[i].label||span[i].pipelines.join('/')||'unknown';
      const row=rows.get(key)||{label:key,ms:0,passes:0};
      row.ms+=ms/frames.length;row.passes++;rows.set(key,row);total+=ms/frames.length;
    }
    staging.unmap();
    const stages=Array.from(rows.values()).sort((a,b)=>b.ms-a.ms);
    console.log('[gpu]',label,frames.length,total.toFixed(2),JSON.stringify(stages.slice(0,10).map(r=>[r.label,+r.ms.toFixed(2)])));
    writeFileSync('artifacts/gpu-'+label+'.json',JSON.stringify({total,frames,stages},null,2));
  } finally {
    clearTimeout(timer);
    for(const fn of restore)fn();
    query.destroy();staging.destroy();resolved.destroy();
  }
}
