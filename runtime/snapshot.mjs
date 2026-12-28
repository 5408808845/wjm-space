import {createCanvas} from './common.mjs';
import {mkdirSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {basename,join} from 'node:path';

// Read the graded scene without the desktop overlay. Row pitch must be
// aligned to the copy engine even for arbitrary user-resized windows.
export async function snapshot(canvas){
  const {device,texture}=canvas.__dx12;
  const {width:w,height:h}=texture;
  const stride=Math.ceil(w*4/256)*256;
  const buffer=device.createBuffer({label:'Photograph',size:h*stride,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
  try{
    const cmd=device.createCommandEncoder();
    cmd.copyTextureToBuffer({texture},{buffer,bytesPerRow:stride},[w,h]);
    device.queue.submit([cmd.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const src=new Uint8Array(buffer.getMappedRange());
    const out=createCanvas(w,h);const draw=out.getContext('2d');
    const image=draw.createImageData(w,h),pixels=image.data;
    for(let i=0;i<h;i++)pixels.set(src.subarray(i*stride,i*stride+4*w),i*w*4);
    buffer.unmap();
    const swap=texture.format.startsWith('bgra');
    for(let i=0;i<pixels.length;i+=4){
      if(swap){const t=pixels[i];pixels[i]=pixels[i+2];pixels[i+2]=t}
      pixels[i+3]=255;
    }
    draw.putImageData(image,0,0);
    return out;
  }finally{buffer.destroy()}
}
export async function writePhoto(folder,blob,name){
  mkdirSync(folder,{recursive:true});
  const bytes=new Uint8Array(await blob.arrayBuffer());
  const base=basename(name,'.png').replace(/[<>:"/\\|?*\x00-\x1f]/g,'-');
  const file=join(folder,base+'-'+Date.now().toString().slice(-4)+'.png');
  await writeFile(file,bytes,{flag:'wx'});console.log('[Photograph]',file,bytes.length);
  return file;
}
