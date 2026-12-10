const {test}=require('node:test');
const assert=require('node:assert/strict');
const {program,credentials}=require('../src/utils/validation');
const {page,id}=require('../src/utils/http');
const {hashPassword,verifyPassword}=require('../src/utils/password');
const {createProcessor}=require('../src/services/execution.service');
const payload={title:'Sum',language:'cpp',code:'int main(){}',input:'10 20'};
test('valid program passes and unknown language, empty source or oversized UTF8 fail',()=>{
  assert.deepEqual(program(payload),payload);
  for(const p of [{language:'invalid'},{language:105},{language:'constructor'},{code:' '},{code:'é'.repeat(50001)},{input:1}])assert.throws(()=>program({...payload,...p}),{status:400});
});
test('credentials normalized and invalid passwords rejected',()=>{assert.equal(credentials({username:'User',email:' A@B.com ',password:'abc12345'},true).email,'a@b.com');assert.throws(()=>credentials({email:'bad',password:'123'},true),{status:400});});
test('pagination validates limits and IDs',()=>{assert.deepEqual(page({limit:'20',before:'42'}),{limit:20,before:42});assert.throws(()=>page({limit:'1000'}));assert.throws(()=>id('-1'));});
test('password hashes salted and verified',async()=>{const a=await hashPassword('test12345'),b=await hashPassword('test12345');assert.notEqual(a,b);assert.equal(await verifyPassword('test12345',a),true);assert.equal(await verifyPassword('wrong',a),false);});
function fake(overrides={}){let row={id:1,status:'queued',provider_started:false,judge0_token:null,...overrides};let calls=[];let model={internal:async()=>({...row}),markProcessing:async()=>{if(row.status==='queued')row.status='processing';},claimProvider:async()=>{if(row.provider_started)return false;row.provider_started=true;return true;},storeToken:async(id,token)=>{calls.push('store');row.judge0_token=token;},saveResult:async(id,r)=>{calls.push('save');row={...row,...r};},fail:async(id,stderr)=>{calls.push('fail');row.status='error';row.stderr=stderr;}};let judge={submitCode:async()=>{calls.push('submit');return 'token-1';},getResult:async(token)=>{assert.equal(token,'token-1');calls.push('poll');return {status:'success',stdout:'30'};}};return {model,judge,calls,row:()=>row};}
const job={data:{submissionId:1}};
test('worker claims, submits, saves token, polls and saves result in order',async()=>{const f=fake();await createProcessor(f.model,f.judge)(job);assert.deepEqual(f.calls,['submit','store','poll','save']);assert.equal(f.row().stdout,'30');});
test('retry uses existing provider token and does not submit twice',async()=>{const f=fake({status:'processing',provider_started:true,judge0_token:'token-1'});await createProcessor(f.model,f.judge)(job);assert.deepEqual(f.calls,['poll','save']);});
test('completed jobs are no-ops',async()=>{const f=fake({status:'success'});await createProcessor(f.model,f.judge)(job);assert.deepEqual(f.calls,[]);});
test('ambiguous previous POST is never repeated',async()=>{const f=fake({status:'processing',provider_started:true});await createProcessor(f.model,f.judge)(job);assert.deepEqual(f.calls,['fail']);assert.equal(f.row().status,'error');});
test('provider POST failure is saved instead of unsafe automatic retry',async()=>{const f=fake();f.judge.submitCode=async()=>{throw new Error('Timeout');};await createProcessor(f.model,f.judge)(job);assert.equal(f.row().status,'error');assert.deepEqual(f.calls,['fail']);});
test('poll failures propagate for BullMQ retry; token remains stored',async()=>{const f=fake();f.judge.getResult=async()=>{throw new Error('temporary');};await assert.rejects(createProcessor(f.model,f.judge)(job));assert.equal(f.row().judge0_token,'token-1');assert.equal(f.row().status,'processing');});
