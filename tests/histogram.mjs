import {globals} from '../runtime/dx12.mjs';

// CPU time in the JS/native boundary, grouped by pass or resource label.
// Does not insert GPU fences or change any camera, material or LOD.
export function capture(native){
  const first=native.screen(4).frame;
  const buckets=new Map(),restore=[];
  function watch(type,name,describe){
    const obj=globals[type].prototype,base=obj[name];
    if(!base)throw Error(type+'.'+name);
    restore.push(()=>{obj[name]=base});
    obj[name]=function(...args){
      const [label,count=0]=describe(this,args);
      const key=name+' '+(label||'(unnamed)');
      let b=buckets.get(key);
      if(!b)buckets.set(key,b={time:0,calls:0,count:0});
      const st=performance.now();
      const result=base.apply(this,args);
      b.time+=performance.now()-st;b.calls++;b.count+=count;
      return result;
    };
  }
  const pass=p=>[p.label],resource=(_,a)=>[a[0]?.label];
  watch('GPURenderPassEncoder','executeBundles',(p,[arr])=>[p.label,arr.length]);
  watch('GPURenderPassEncoder','flush',p=>[p.label,p.stream?.length||0]);
  for(const f of ['draw','drawIndexed','drawIndirect','drawIndexedIndirect'])watch('GPURenderPassEncoder',f,pass);
  for(const f of ['setPipeline','setBindGroup','dispatchWorkgroups','dispatchWorkgroupsIndirect'])watch('GPUComputePassEncoder',f,pass);
  watch('GPUCommandEncoder','beginRenderPass',resource);watch('GPUCommandEncoder','finish',pass);
  watch('GPUQueue','writeBuffer',(_,[b,off,d,start=0,n])=>[b.label,(n??d.byteLength/(d.BYTES_PER_ELEMENT||1)-start)*(d.BYTES_PER_ELEMENT||1)]);
  watch('GPUQueue','writeTexture',(_,[t,d])=>[t.texture?.label,d.byteLength]);
  watch('GPUBuffer','mapAsync',pass);
  watch('GPUDevice','createBuffer',(_,[d])=>[d.label,d.size]);
  watch('GPUDevice','createBindGroup',resource);
  return ()=>{
    restore.forEach(fn=>fn());
    const n=native.screen(4).frame-first;
    for(const [k,b] of [...buckets].sort((a,b)=>b[1].time-a[1].time)){
      if(b.time/n<.015&&b.calls/n<2&&b.count/n<10240)continue;
      console.log('[budget]',(b.time/n).toFixed(3)+'ms',(b.calls/n).toFixed(1)+' calls',Math.round(b.count/n),k);
    }
  };
}
