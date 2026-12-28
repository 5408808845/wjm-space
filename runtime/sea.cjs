// Main program embedded in wjm-space.exe by Node's single-executable API.
const path = require('node:path');
const fs = require('node:fs');
const {createRequire} = require('node:module');
const dir=path.dirname(process.execPath);
const load=createRequire(path.join(dir,'runtime','start.cjs'));
process.chdir(dir);
process.env.RAYON_NUM_THREADS='2';
process.env.UV_THREADPOOL_SIZE='8';
const profile=path.join(process.env.LOCALAPPDATA||dir,'wjm-space');
const logs=path.join(profile,'logs');
fs.mkdirSync(logs,{recursive:true});
const file=path.join(logs,'engine.log');
const diagnostic=process.argv.includes('--verify-host');
const write=(...args)=>fs.appendFileSync(file,require('node:util').format(...args)+'\n','utf8');
fs.writeFileSync(file,'wjm-space • Windows x64 / D3D12  '+new Date().toISOString()+'\n');
console.info=console.log=console.warn=console.error=write;
const fatal=error=>{
  write('Fatal error',error?.stack||error,error?.cause);
  if(!process.argv.includes('--verify')&&!diagnostic)try{
    load('./wjm.node').desktop(7,'运行出错\n'+String(error?.message||error).slice(0,350)+'\n\n日志文件\n'+file);
  }catch{}
  process.exit(1);
};
process.on('uncaughtException',fatal);
process.on('unhandledRejection',fatal);
if(diagnostic){
  const {gpu}=load('./wjm.node');
  const result=gpu(0,profile);
  const sk=load('@napi-rs/canvas');
  write('Native executable',require('node:sea').isSea(),process.execPath,result.info,sk.createCanvas(3,3).width);
  gpu(1,{requiredFeatures:result.features});
  write('Device',gpu(2),gpu(3));gpu(4);
  process.exit(0);
}
load('./start.cjs').start(profile).catch(fatal);
