const env=require('../src/config/env');
const db=require('../src/config/db');
const {makeRedis}=require('../src/config/redis');
const judge0=require('../src/services/judge0.service');
const patterns={cpp:/C\+\+/i,c:/^C(?:\s|\()/i,python:/Python/i,java:/^Java(?:\s|\()/i,javascript:/JavaScript|Node\.js/i};
async function main(){
  let failed=false;
  try{await db.query('SELECT 1 FROM users LIMIT 1');await db.query('SELECT 1 FROM submissions LIMIT 1');console.log('OK MySQL and schema');}catch(e){failed=true;console.error('FAIL MySQL:',e.code||e.message);}
  const redis=makeRedis();try{await redis.connect();console.log('OK Redis:',await redis.ping());try{const cfg=await redis.config('GET','maxmemory-policy');console.log('Redis eviction:',cfg[1]);if(cfg[1]!=='noeviction'){failed=true;console.error('Set maxmemory-policy to noeviction for BullMQ.');}}catch{console.log('Redis CONFIG unavailable; verify noeviction and persistence in provider settings.');}}catch(e){failed=true;console.error('FAIL Redis:',e.code||e.name);}finally{redis.disconnect();}
  const configError=judge0.submissionConfigError();
  if(configError){failed=true;console.error('FAIL Execution configuration:',configError);}
  if(env.judge.url)try{
    const list=await judge0.getLanguages();console.log('OK Compiler /languages');
    for(const [key,id] of Object.entries(env.judge.languageIds)){const item=list.find(x=>x.id===id);const ok=item&&patterns[key].test(item.name);console.log(`${ok?'OK':'FAIL'} ${key}: ${id} — ${item?.name||'not available'}`);if(!ok)failed=true;}
    if(failed)console.log('Available language IDs:',list.map(x=>`${x.id}: ${x.name}`).join('\n'));
  }catch(e){failed=true;console.error('FAIL Compiler:',e.message);}
  if(failed)process.exitCode=1;
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>db.end());
