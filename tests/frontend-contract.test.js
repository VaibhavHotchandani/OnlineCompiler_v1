const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..','public','js');
function load(replies){
 const calls=[];const context={window:{},AbortController,setTimeout,clearTimeout,fetch:async(url,opts)=>{calls.push({url,method:opts.method,body:opts.body});const r=replies.shift();assert.ok(r,'Unexpected API request');return {ok:r.status<400,status:r.status,text:async()=>JSON.stringify(r.data)};}};
 vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(root,'config.js'),'utf8'),context);context.window.CODEFLOW_CONFIG.pollIntervalMs=0;context.window.CODEFLOW_CONFIG.pollTimeoutMs=1000;
 vm.runInContext(fs.readFileSync(path.join(root,'api.js'),'utf8'),context);return {api:context.window.Codeflow.api,calls};
}
test('frontend sends queued compile and polls persistent submission ID to success',async()=>{const p={language:'cpp',title:'Sum',code:'code',input:'10 20'};const {api,calls}=load([{status:202,data:{submissionId:42,status:'queued'}},{status:200,data:{id:42,status:'processing'}},{status:200,data:{id:42,status:'success',stdout:'30',executionTime:0.01,memoryUsed:100,detail:'Accepted'}}]);const r=await api.run(p);assert.equal(r.id,42);assert.equal(r.stdout,'30');assert.equal(r.detail,'Accepted');assert.equal(r.status,'success');assert.equal(calls[0].method,'POST');assert.equal(calls[1].url,'/api/submissions/42');});
test('frontend maps compiler errors and respects rate-limit response',async()=>{const p={language:'cpp',title:'Sum',code:'code',input:''};const a=load([{status:202,data:{submissionId:43,status:'queued'}},{status:200,data:{id:43,status:'error',compile_output:'missing semicolon',detail:'Compilation Error'}}]);const r=await a.api.run(p);assert.equal(r.status,'error');assert.match(r.stderr,/missing semicolon/);const b=load([{status:429,data:{message:'Too many requests'}}]);await assert.rejects(b.api.run(p),e=>e.status===429);});

test('unavailable catalog does not prevent execution or saving a snippet',async()=>{
 const {api,calls}=load([
  {status:503,data:{message:'Compiler language list is temporarily unavailable.'}},
  {status:202,data:{submissionId:12,status:'queued'}},
  {status:200,data:{id:12,status:'success',stdout:'30',compile_output:'optional warning',executionTime:'0.020300',memoryUsed:4296}},
  {status:201,data:{id:14}}
 ]);
 const payload={language:'c',code:'int main(void) {}',input:'10 20'};
 await assert.rejects(api.languages(),{status:503});
 const result=await api.run(payload);
 assert.equal(result.status,'success');
 assert.equal(result.stdout,'30');
 assert.equal(result.time,'0.020300');
 assert.equal(result.memory,4296);
 assert.equal(JSON.parse(calls[1].body).language,'c');
 assert.equal((await api.saveSnippet(payload)).id,14);
});
