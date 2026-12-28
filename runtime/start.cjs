exports.start=async profile=>{
  const mod=require('node:module'),path=require('node:path');
  mod.enableCompileCache(path.join(profile,'scripts'));
  const {run}=await import('./main.mjs');
  return run(profile);
};
