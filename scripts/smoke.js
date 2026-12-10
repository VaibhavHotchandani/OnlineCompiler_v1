const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const base=process.env.SMOKE_URL||'http://localhost:3000';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function session(){let cookie='';return async function call(path,method='GET',body,expect=200){const r=await fetch(base+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0];const raw=await r.text();const data=raw?JSON.parse(raw):null;assert.equal(r.status,expect,`${method} ${path}: ${raw}`);return data;};}

async function checkCatalog(call){
  const browser={window:{CODEFLOW_CONFIG:{endpoints:{}}}};
  vm.runInNewContext(readFileSync(path.join(__dirname,'../public/js/api.js'),'utf8'),browser);
  const templates=Object.entries(browser.window.Codeflow.langs);
  await call('/api/health');
  const catalog=await call('/api/languages');
  assert.deepEqual(catalog.map(item=>item.key).sort(),templates.map(([key])=>key).sort());
  console.log(`PASS live language catalog (${catalog.length} entries)`);
  return templates;
}

async function readOnlySmoke(){
  const call=session();
  await checkCatalog(call);
  await call('/api/submissions','GET',undefined,401);
  console.log('PASS health and guest history access');
}

async function runCompilerSmoke(){
  const call=session();
  const templates=await checkCatalog(call);
  const attempt=randomBytes(6).toString('hex');
  await call('/api/auth/register','POST',{username:'Compiler smoke test',email:`compiler-smoke-${attempt}@example.test`,password:randomBytes(16).toString('hex')},201);
  await call('/api/compile','POST',{language:'invalid',code:'print(1)'},400);
  console.log('PASS invalid language returns HTTP 400');

  async function execute(title,language,code,input=''){
    const {submissionId}=await call('/api/compile','POST',{title,language,code,input},202);
    const deadline=Date.now()+240000;
    let result;
    do {
      result=await call(`/api/submissions/${submissionId}`);
      if(!['queued','processing'].includes(result.status))return result;
      await pause(1500);
    } while (Date.now()<deadline);
    throw new Error(`${title} still processing (submission ${submissionId})`);
  }

  for(const [key,example] of templates){
    const result=await execute(`Smoke ${example.label} stdin`,key,example.code,example.input);
    assert.equal(result.status,'success',`${example.label}: ${result.detail} ${result.stderr||result.compile_output||''}`);
    assert.equal(result.stdout.trim(),'30');
    for(const metric of [result.executionTime,result.memoryUsed]){
      if(metric!=null)assert.ok(Number.isFinite(Number(metric))&&Number(metric)>=0);
    }
    console.log(`PASS ${example.label} stdin → 30 (time ${result.executionTime??'unavailable'} s, memory ${result.memoryUsed??'unavailable'} KB)`);
  }

  if(process.argv.includes('--provider-errors')){
    const cases=[
      ['C compilation error','c','int main(void) { missing; }',/Compilation Error/i,'compile_output'],
      ['Python runtime error','python','raise ValueError("smoke test")',/Runtime Error/i,'stderr'],
      ['JavaScript infinite loop','javascript','while (true) {}',/Time Limit Exceeded/i,'stderr']
    ];
    for(const [name,language,code,verdict,stream] of cases){
      const result=await execute(`Smoke ${name}`,language,code);
      assert.equal(result.status,'error',result.detail);
      assert.match(result.detail,verdict);
      assert.ok(result[stream]);
      console.log(`PASS ${name}: ${result.detail}`);
    }
  }
  console.log('Compiler smoke test account and execution history remain in MySQL.');
}
async function main(){const a=session(),b=session(),guest=session();const id=randomBytes(6).toString('hex');const login={username:'Smoke',email:`smoke-${id}@example.test`,password:randomBytes(16).toString('hex')};const p={title:'Smoke',language:'python',code:'print(sum(map(int, input().split())))',input:'10 20'};
await guest('/api/health');await guest('/api/submissions','GET',undefined,401);
await a('/api/auth/register','POST',login,201);await a('/api/auth/me');await b('/api/auth/register','POST',{...login,email:`smoke2-${id}@example.test`},201);
assert.deepEqual(await a('/api/submissions?limit=1'),[]);
const snip=await a('/api/snippets','POST',p,201);assert.equal(snip.code,p.code);assert.equal((await a('/api/snippets?limit=1'))[0].id,snip.id);assert.deepEqual(await a(`/api/snippets?limit=1&before=${snip.id}`),[]);await b(`/api/snippets/${snip.id}`,'PUT',p,404);const shared=await a(`/api/snippets/${snip.id}/share`,'POST');assert.equal((await guest(`/api/share/${shared.token}`)).code,p.code);await a(`/api/snippets/${snip.id}/share`,'DELETE',undefined,204);await guest(`/api/share/${shared.token}`,'GET',undefined,404);await a(`/api/snippets/${snip.id}`,'DELETE',undefined,204);console.log('PASS auth, ownership, snippet pagination, share/revoke');
if(process.argv.includes('--execute')){const s=await a('/api/compile','POST',p,202);await b(`/api/submissions/${s.submissionId}`,'GET',undefined,404);let result;for(let i=0;i<100;i++){result=await a(`/api/submissions/${s.submissionId}`);if(!['queued','processing'].includes(result.status))break;await pause(2000);}assert.equal(result.status,'success',result.stderr||result.compile_output);assert.equal(result.stdout.trim(),'30');assert.equal((await a('/api/submissions?limit=1'))[0].id,s.submissionId);assert.deepEqual(await a(`/api/submissions?limit=1&before=${s.submissionId}`),[]);console.log('PASS live execution and submission history pagination');}
await a('/api/auth/logout','POST');await a('/api/auth/me','GET',undefined,401);await a('/api/auth/login','POST',{email:login.email,password:login.password});await a('/api/auth/me');console.log('PASS logout and login. Two test users remain in MySQL.');}
const smoke=process.argv.includes('--read-only')?readOnlySmoke:process.argv.includes('--compiler')?runCompilerSmoke:main;
smoke().catch(e=>{console.error(e.message);process.exitCode=1;});
