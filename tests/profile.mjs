import {Session} from 'node:inspector/promises';
import {writeFileSync} from 'node:fs';

export async function sample(){
  const dev=new Session();dev.connect();
  await dev.post('Profiler.enable');
  await dev.post('Profiler.setSamplingInterval',{interval:1250});
  await dev.post('Profiler.start');
  return async(name)=>{
    const {profile}=await dev.post('Profiler.stop');
    await dev.post('Profiler.disable');dev.disconnect();
    writeFileSync('artifacts/'+name+'.cpuprofile',JSON.stringify(profile));
  };
}
