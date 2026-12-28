// Build one GUI executable with Node's official SEA workflow. The native
// renderer, NVIDIA components, simulation and content remain separate files.
import * as pe from 'resedit';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const node=resolve('runtime/node.exe');
const output=resolve('.build/wjm-host.exe');
const prep='.build/wjm-script.blob';
const desc={main:'runtime/sea.cjs',output:prep,disableExperimentalSEAWarning:true,useSnapshot:false,useCodeCache:false,
  execArgv:['--max-old-space-size=8192','--no-warnings'],execArgvExtension:'none'};
writeFileSync('.build/sea.json',JSON.stringify(desc));
execFileSync(node,['--experimental-sea-config','.build/sea.json'],{stdio:'inherit'});
const exe=pe.NtExecutable.from(readFileSync(node),{ignoreCert:true});
exe.newHeader.optionalHeader.subsystem=2;
const rc=pe.NtExecutableResource.from(exe);
const icon=pe.Data.IconFile.from(readFileSync('native/wjm.ico'));
pe.Resource.IconGroupEntry.replaceIconsForResource(rc.entries,1,1033,icon.icons.map(i=>i.data));
const version=pe.Resource.VersionInfo.fromEntries(rc.entries)[0];
version.setFileVersion(0,2,0,0,1033);
version.setProductVersion(0,2,0,0,1033);
version.setStringValues({lang:1033,codepage:1200},{
  FileDescription:'wjm-space | Direct3D 12',ProductName:'wjm-space',OriginalFilename:'wjm-space.exe',
  InternalName:'wjm-space',CompanyName:'wjm-space',LegalCopyright:'wjm-space | Deep Space by Eray114514 | Node.js contributors. See licenses.'
});
version.outputToResourceEntries(rc.entries);
// RCDATA is the resource type used by the official Windows SEA loader.
// Emit resources once so the PE section layout isn't rewritten twice.
rc.replaceResourceEntry({type:10,id:'NODE_SEA_BLOB',lang:1033,codepage:0,bin:Uint8Array.from(readFileSync(prep)).buffer});
rc.outputResource(exe);
const binary=Buffer.from(exe.generate());
const fuse=Buffer.from('NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:0');
const at=binary.indexOf(fuse);
if(at<0||at!==binary.lastIndexOf(fuse))throw Error('Unexpected Node SEA sentinel layout');
binary[at+fuse.length-1]=49;
writeFileSync(output,binary);
copyFileSync(output,'wjm-space.exe');
console.log('Built wjm-space.exe');
