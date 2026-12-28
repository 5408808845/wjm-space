// Headless D3D12 bring-up and regression runner. Runs the same simulation and
// render graph as the interactive build. No OS keyboard or mouse events.
process.env.RAYON_NUM_THREADS='2';
const start=performance.now();
const secs=()=>((performance.now()-start)*.001).toFixed(2)+'s';
const args=process.argv.slice(2);
const config=Object.fromEntries(args.map(v=>v.replace(/^--/,'').split('=')));
function fatal(error){
  console.error('[fatal '+secs()+']',error?.stack||error,error?.cause?.stack||'');
  process.exit(1);
}
process.on('uncaughtException',fatal);
process.on('unhandledRejection',fatal);
const {platform}=await import('./platform.mjs');
const {native}=await import('./dx12.mjs');
let display;
if(config.display)native.desktop(0,+config.width||1280,+config.height||720,!config.visible);
if(config.visible){
  const timer=setInterval(()=>{
    if(!win.NMS?.booted){
      const t=(performance.now()-start)*.001;
      native.desktop(4,Math.min(97,Math.floor(t*2.1)),t>18?'正在生成瑞亚星地形和体积云':'正在准备天阙港与飞船');
      if(native.desktop(1).quit)process.exit(0);
    }else clearInterval(timer);
  },350);
}
const {createCanvas}=await import('./common.mjs');
const {writeFileSync}=await import('node:fs');
const ctx=platform({width:+config.width||1280,height:+config.height||720,
  params:config.query?decodeURIComponent(config.query):'',onError:fatal});
const {win,doc,contexts}=ctx;
if(config.display){
  const {Presentation}=await import('./presentation.mjs');
  display=await new Presentation(ctx,{quality:Number(config.quality??1),frames:Number(config.frames??1),root:'artifacts'}).init();
}
console.log('[initialised '+secs()+']',win.innerWidth,win.innerHeight,doc.querySelectorAll('*').length);
let errors=0;
const fail=console.error;
console.error=(...args)=>{
  fail(...args);++errors;
  if(String(args[0]).startsWith('The game cannot')||errors>50)process.exit(1);
};
let screenshot=false;
async function capture(filename) {
  const context=contexts.find(c=>c.texture);
  if(!context)throw new Error('No DX12 presentation texture');
  const {device,texture}=context;
  const {width:w,height:h}=texture;
  const stride=Math.ceil(w*4/256)*256;
  const buffer=device.createBuffer({label:'Regression capture',size:h*stride,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
  const cmd=device.createCommandEncoder();
  cmd.copyTextureToBuffer({texture},{buffer,bytesPerRow:stride},[w,h]);
  device.queue.submit([cmd.finish()]);
  await buffer.mapAsync(GPUMapMode.READ);
  const src=new Uint8Array(buffer.getMappedRange());
  const bitmap=createCanvas(w,h);const draw=bitmap.getContext('2d');
  const image=draw.createImageData(w,h);
  const pixels=image.data;
  for(let i=0;i<h;i++)pixels.set(src.subarray(i*stride,i*stride+4*w),i*w*4);
  buffer.unmap();buffer.destroy();
  if(texture.format.startsWith('bgra'))for(let i=0;i<pixels.length;i+=4){
    const t=pixels[i];pixels[i]=pixels[i+2];pixels[i+2]=t;
  }
  for(let i=3;i<pixels.length;i+=4)pixels[i]=255;
  draw.putImageData(image,0,0);
  writeFileSync(filename,bitmap.toBuffer('image/png'));
  console.log('[capture '+secs()+']',texture.format,w,h,filename);
}
let last=-5000,bootFrame=0;
const timer=setInterval(()=>{
  const api=win.NMS;
  if(performance.now()-last>5000){
    last=performance.now();
    console.log('[gpu]',JSON.stringify(ctx.gpu.stats()));
    console.log('[status '+secs()+']',Math.round(process.memoryUsage().rss/1048576)+'MB',
      api?JSON.stringify(api.startupGates()):'preparing',doc.getElementById('loading')?.textContent.trim().slice(-100));
  }
  if(performance.now()-start>(+config.timeout||180)*1000)fatal(Error('Startup time limit'));
  if(!api?.booted||screenshot)return;
  const frame=api.startupGates().frameNo;
  if(!bootFrame){bootFrame=frame;console.log('[booted '+secs()+']',api.state,JSON.stringify(api.ports().find(p=>p.opening)),doc.body.className)}
  if(frame-bootFrame<(+config.settle||6))return;
  screenshot=true;
  clearInterval(timer);
  (async()=>{
    await capture('artifacts/'+(config.name||'native-opening')+'.png');
    if(display)await display.capture('artifacts/'+(config.name||'native-opening')+'-dx12.png');
    if(config.script)await(await import('../tests/'+config.script+'.mjs')).run({api,win,doc,ctx,capture,config,secs,display});
    if(display){display.close();native.desktop(5)}
    console.log('[complete '+secs()+']',frame,'errors',errors,JSON.stringify(ctx.gpu.stats()));
    process.exit(errors?2:0);
  })().catch(fatal);
},300);
await import('../engine/src/i18n/boot.js');
await import('../engine/src/main.js');
console.log('[main '+secs()+']',contexts.length,contexts[0]?.config?.format);
