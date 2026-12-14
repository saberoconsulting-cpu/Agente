const cp=require('child_process');
const fs=require('fs');
const path=require('path');
const project=path.resolve(__dirname,'../..');
const bundle=path.join(__dirname,process.argv[2]||'audio.tgz');
const files=cp.execFileSync('tar.exe',['-tzf',bundle],{encoding:'utf8'}).trim().split(/\r?\n/);
const key=p=>path.resolve(p).toLowerCase();
const sources=new Map();
for(const file of files.filter(f=>/\.tsx?$/.test(f))){
  sources.set(key(path.join(project,file)),cp.execFileSync('tar.exe',['-xOf',bundle,file],{encoding:'utf8'}));
}
for(const file of ['backend/src/modules/sales-agent/sales-agent.service.ts','backend/src/modules/agent-settings/agent-settings.service.ts','frontend/src/features/agent-settings/agent-config.tsx']){
 sources.set(key(path.join(project,file)),cp.execFileSync('git',['-c','safe.directory='+project.replaceAll('\\','/'),'show','HEAD:'+file],{cwd:project,encoding:'utf8'}));
}
for(const part of ['backend','frontend']){
 const cwd=path.join(project,part);
 process.chdir(cwd);
 const ts=require(path.join(cwd,'node_modules/typescript'));
 const config=ts.getParsedCommandLineOfConfigFile(path.resolve(part==='frontend'?'tsconfig.json':'tsconfig.build.json'),{noEmit:true,incremental:false},{...ts.sys,onUnRecoverableConfigFileDiagnostic:d=>{throw Error(d.messageText)}});
 const host=ts.createCompilerHost(config.options);
 const read=host.readFile;
 host.readFile=p=>sources.get(key(p))??read(p);
 const program=ts.createProgram(config.fileNames,config.options,host);
 const errors=ts.getPreEmitDiagnostics(program);
 if(errors.length){ console.error(ts.formatDiagnostics(errors,host));process.exitCode=1; }
 else console.log(part+' OK');
}
