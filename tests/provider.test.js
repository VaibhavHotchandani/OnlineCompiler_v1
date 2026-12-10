const {test}=require('node:test');
const assert=require('node:assert/strict');
process.env.JUDGE0_URL='https://api.onlinecompiler.io/api/judge0';
process.env.NODE_ENV='production';
process.env.ONLINECOMPILER_API_KEY='mock-key';
process.env.JUDGE0_RAPIDAPI_HOST='legacy-host.example.test';
process.env.JUDGE0_RAPIDAPI_KEY='legacy-key';
const provider=require('../src/services/judge0.service');
test('compatible submission and compilation error response',async()=>{
 const original=global.fetch;let calls=0;
 global.fetch=async(url,opts)=>{calls++;assert.equal(opts.headers['X-Auth-Token'],'mock-key');if(calls===1){assert.match(url,/submissions\?/);const body=JSON.parse(opts.body);assert.equal(body.enable_network,undefined);assert.equal(Buffer.from(body.source_code,'base64').toString(),'bad code');return Response.json({token:'test-token'});}return Response.json({status:{id:6,description:'Compilation Error'},compile_output:Buffer.from('syntax error').toString('base64')});};
 try{const token=await provider.submitCode({language:'c',source_code:'bad code',stdin:''});const result=await provider.getResult(token);assert.equal(result.status,'error');assert.equal(result.compile_output,'syntax error');assert.equal(calls,2);}finally{global.fetch=original;}
});

const encode=value=>Buffer.from(value,'utf8').toString('base64');
const languages={cpp:105,c:103,python:113,java:91,javascript:102};

function mockFetch(t, handler){
  const original=global.fetch;
  global.fetch=handler;
  t.after(()=>{global.fetch=original;});
}

test('public catalog uses an unauthenticated GET and rejects invalid or empty data',async t=>{
  let items=[];
  mockFetch(t,async(url,options)=>{
    assert.match(url,/\/api\/judge0\/languages$/);
    assert.equal(options.headers['X-Auth-Token'],undefined);
    assert.equal(options.headers['X-RapidAPI-Key'],undefined);
    return Response.json(items);
  });
  for(const invalid of [[],{languages:[]},[null],[{id:103,name:''}],[{id:103,name:'C'},{id:103,name:'C'}]]){
    items=invalid;
    await assert.rejects(provider.getLanguages(),/invalid language list/);
  }
  items=[{id:103,name:'C (GCC 15)'}];
  assert.deepEqual(await provider.getLanguages(),items);
});

for(const [language,languageId] of Object.entries(languages)){
  test(`${language} maps to ${languageId} and preserves stdin, metrics and verdicts`,async t=>{
    const result={status:{id:3,description:'Accepted'},stdout:encode('30\n'),time:'0.021',memory:4096};
    const compiled=['c','cpp','java'].includes(language);
    const cases=[
      ['success',result,{status:'success',stdout:'30\n',time:0.021,memory:4096}],
      ['syntax error',compiled
        ? {status:{id:6,description:'Compilation Error'},compile_output:encode('syntax error')}
        : {status:{id:11,description:'Runtime Error (NZEC)'},stderr:encode('SyntaxError')},
      compiled?{status:'error',verdict:'Compilation Error',compile_output:'syntax error'}:{status:'error',verdict:'Runtime Error (NZEC)',stderr:'SyntaxError'}],
      ['runtime error',{status:{id:11,description:'Runtime Error (NZEC)'},stderr:encode('program failed')},{status:'error',stderr:'program failed'}],
      ['infinite loop',{status:{id:5,description:'Time Limit Exceeded'}},{status:'error',verdict:'Time Limit Exceeded'}]
    ];
    let nextResult;
    let source;
    let posts=0;
    let reads=0;
    mockFetch(t,async(url,options)=>{
      assert.equal(options.headers['X-Auth-Token'],'mock-key');
      assert.equal(options.headers['X-RapidAPI-Host'],undefined);
      if(options.method==='POST'){
        posts++;
        assert.match(url,/base64_encoded=true&wait=false$/);
        const payload=JSON.parse(options.body);
        assert.equal(payload.language_id,languageId);
        assert.equal(payload.source_code,encode(source));
        assert.equal(payload.stdin,encode('10 20\n'));
        return Response.json({token:'codeflow-smoke'},{status:201});
      }
      reads++;
      assert.match(url,/\/submissions\/codeflow-smoke\?base64_encoded=true&fields=.*exit_signal/);
      return Response.json(nextResult);
    });

    for(const [scenario,reply,expected] of cases){
      source=scenario==='infinite loop'?(language==='python'?'while True: pass':'while (true) {}'):scenario;
      nextResult=reply;
      const token=await provider.submitCode({language,source_code:source,stdin:'10 20\n'});
      const actual=await provider.getResult(token);
      for(const [field,value] of Object.entries(expected))assert.equal(actual[field],value,scenario);
    }
    assert.equal(posts,cases.length);
    assert.equal(reads,cases.length);
  });
}

test('memory diagnostics distinguish a confirmed memory limit from a generic kill',()=>{
  const result={status:{id:12,description:'Runtime Error (Other)'},exit_signal:9,memory:524288};
  assert.match(provider.normalize(result).verdict,/SIGKILL/);
  assert.equal(provider.normalize({...result,message:encode('Memory limit exceeded')}).verdict,'Memory Limit Exceeded');
  assert.equal(provider.normalize({...result,exit_signal:15}).verdict,'Runtime Error (Other)');
});

test('provider POST failures never cause an automatic resubmission',async t=>{
  let calls=0;
  let reply;
  mockFetch(t,async()=>{calls++;return reply();});
  const data={language:'python',source_code:'print(1)',stdin:''};
  for(const [status,match,unknown] of [[429,/rate limit/,false],[503,/unavailable/,true],[401,/authentication/,false],[422,/configured language/,false]]){
    reply=()=>Response.json({},{status});
    await assert.rejects(provider.submitCode(data),error=>match.test(error.message)&&error.acceptanceUnknown===unknown);
  }
  reply=()=>{throw new TypeError('fetch failed');};
  await assert.rejects(provider.submitCode(data),{acceptanceUnknown:true});
  reply=()=>Response.json(null,{status:201});
  await assert.rejects(provider.submitCode(data),{acceptanceUnknown:true});
  assert.equal(calls,6);
});

test('token polling respects a rate-limit delay longer than its budget',async t=>{
  let calls=0;
  mockFetch(t,async()=>{
    calls++;
    return Response.json({},{status:429,headers:{'Retry-After':'3600'}});
  });
  await assert.rejects(provider.getResult('existing-token'),{retryable:false,message:/rate limit/});
  assert.equal(calls,1);
});

test('temporary provider failure can recover by polling the same token',async t=>{
  let calls=0;
  mockFetch(t,async(url,options)=>{
    calls++;
    assert.equal(options.method,'GET');
    assert.match(url,/\/submissions\/saved-token\?/);
    if(calls===1)return Response.json({},{status:503});
    return Response.json({status:{id:3,description:'Accepted'}});
  });
  assert.equal((await provider.getResult('saved-token')).status,'success');
  assert.equal(calls,2);
});
