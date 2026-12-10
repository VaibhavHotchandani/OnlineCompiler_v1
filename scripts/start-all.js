const {spawn}=require('node:child_process');
const children=['server.js','src/workers/execution.worker.js'].map(file=>spawn(process.execPath,[file],{stdio:'inherit'}));
let stopping=false;
function stop(code){if(stopping)return;stopping=true;for(const child of children)child.kill('SIGTERM');const timer=setTimeout(()=>{for(const child of children)child.kill('SIGKILL');process.exit(code);},25000);timer.unref();Promise.all(children.map(child=>child.exitCode!==null||child.signalCode!==null?Promise.resolve():new Promise(resolve=>child.once('exit',resolve)))).then(()=>process.exit(code));}
for(const child of children){child.on('exit',()=>stop(1));child.on('error',()=>stop(1));}
process.on('SIGTERM',()=>stop(0));process.on('SIGINT',()=>stop(0));
