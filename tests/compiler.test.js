const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const env=require('../src/config/env');
const provider=require('../src/services/judge0.service');

const rows=new Map();
const writes=[];
const fakeRedis={
  get:async key=>rows.get(key)??null,
  set:async(key,value,mode,ttl)=>{writes.push({key,mode,ttl});rows.set(key,value);}
};
const redis=require('../src/config/redis');
redis.makeRedis=()=>fakeRedis;
const model={create:async()=>1,fail:async()=>{}};
const queue={count:async()=>0,add:async()=>{}};
require.cache[require.resolve('../src/models/submission.model')]={exports:model};
require.cache[require.resolve('../src/queues/execution.queue')]={exports:queue};
const service=require('../src/services/compiler.service');
const controller=require('../src/controllers/compiler.controller');

test('server and worker resolve the same dotenv file even when started from the parent directory',()=>{
  const app=path.join(__dirname,'..');
  const configPath=path.join(app,'src','config','env.js');
  const code=`console.log(JSON.stringify(require(${JSON.stringify(configPath)}).judge.languageIds));`;
  const options={encoding:'utf8'};
  const appResult=spawnSync(process.execPath,['-e',code],{...options,cwd:app});
  const parentResult=spawnSync(process.execPath,['-e',code],{...options,cwd:path.dirname(app)});
  assert.equal(appResult.status,0);
  assert.equal(parentResult.status,0);
  assert.equal(appResult.stdout,parentResult.stdout);
});

test('language endpoint bypasses the legacy empty cache and caches only valid results',async t=>{
  const {url,languageIds}=env.judge;
  const oldKey='codeflow:cache:languages:'+createHash('sha256').update(url+JSON.stringify(languageIds)).digest('hex');
  rows.set(oldKey,'[]');
  const list=Object.entries(languageIds).map(([name,id])=>({name,id}));
  let reply=[{id:100000,name:'unmapped'}];
  const fetch=t.mock.method(provider,'getLanguages',async()=>reply);
  const get=()=>new Promise((resolve,reject)=>controller.languages({}, {json:resolve}).catch(reject));
  await assert.rejects(get(),{status:503});
  assert.equal(writes.length,0);
  reply=list;
  const first=await get();
  assert.deepEqual(first,list.map(({name,id})=>({key:name,id,name})));
  assert.equal(writes[0].mode,'EX');
  assert.equal(writes[0].ttl,env.cacheTtl);
  assert.notEqual(writes[0].key,oldKey);
  assert.deepEqual(await get(),first);
  assert.equal(fetch.mock.callCount(),2);
  rows.set(writes[0].key,'[]');
  fetch.mock.mockImplementationOnce(async()=>{throw new provider.ProviderError('unavailable');});
  await assert.rejects(get(),{status:503});
  assert.equal(writes.length,1);
  assert.deepEqual(await get(),first);
  assert.equal(writes.length,2);
});

test('a queue outage fails quickly and ambiguous admission preserves submissions already processing',async t=>{
  const program={language:'c',title:'Unit test',code:'int main(void) {}',input:''};
  env.judge.url='https://api.onlinecompiler.io/api/judge0';
  env.judge.authToken='mock-key';
  const count=t.mock.method(queue,'count',async()=>{throw new Error('unavailable');});
  const create=t.mock.method(model,'create');
  await assert.rejects(service.submit(1,program),{status:503,message:/queue unavailable/});
  assert.equal(create.mock.callCount(),0);
  count.mock.mockImplementation(async()=>0);
  t.mock.method(queue,'add',async()=>{throw new Error('unavailable');});
  const fail=t.mock.method(model,'fail');
  await assert.rejects(service.submit(1,program),{status:503,message:/Could not queue/});
  assert.deepEqual(fail.mock.calls[0].arguments,[1,'Could not confirm that the execution job was queued.',true]);
});
