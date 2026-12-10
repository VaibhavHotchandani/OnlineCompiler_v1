(() => {
'use strict';
const config=window.CODEFLOW_CONFIG, ep=config.endpoints;
const langs={
 cpp:{label:'C++',file:'main.cpp',badge:'C++',code:'#include <iostream>\nusing namespace std;\n\nint main() {\n    int a, b;\n    cin >> a >> b;\n    cout << a + b << endl;\n    return 0;\n}',input:'10 20'},
 c:{label:'C',file:'main.c',badge:'C',code:'#include <stdio.h>\n\nint main(void) {\n    int a, b;\n    scanf("%d %d", &a, &b);\n    printf("%d\\n", a + b);\n    return 0;\n}',input:'10 20'},
 python:{label:'Python',file:'main.py',badge:'PY',code:'a, b = map(int, input().split())\nprint(a + b)',input:'10 20'},
 java:{label:'Java',file:'Main.java',badge:'JV',code:'import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        int a = sc.nextInt();\n        int b = sc.nextInt();\n        System.out.println(a + b);\n    }\n}',input:'10 20'},
 javascript:{label:'JavaScript',file:'main.js',badge:'JS',code:'const fs = require("fs");\nconst [a, b] = fs.readFileSync(0, "utf8")\n    .trim().split(/\\s+/).map(Number);\nconsole.log(a + b);',input:'10 20'}
};
const read=(key,fallback)=>{try{const raw=localStorage.getItem('codeflow:v1:'+key);return raw===null?fallback:JSON.parse(raw);}catch{return fallback;}};
const write=(key,value)=>localStorage.setItem('codeflow:v1:'+key,JSON.stringify(value));
const uid=()=>globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const idOf=o=>o?.id??o?.submissionId??o?.submission_id??o?.snippetId??o?.snippet_id??o?.jobId??o?.job_id;
const unwrap=p=>p?.data??p;
function normalizeStatus(status){if(status&&typeof status==='object')status=status.description??status.id;const s=String(status??'').toLowerCase().replace(/[_-]/g,' ').trim();if(['1','2','queued','pending','processing','running','in queue','in progress','active','waiting',''].includes(s))return 'pending';if(['3','success','accepted','completed','done','finished','ok'].includes(s))return 'success';return 'error';}
function normalizeRun(raw,fallback={}){const x=unwrap(raw)||{},r=x.result&&typeof x.result==='object'?{...x,...x.result}:x;const err=[r.compile_output,r.stderr,r.error,r.message&&normalizeStatus(r.status)==='error'?r.message:null].filter(Boolean).map(String).join('\n');let status=normalizeStatus(r.status??r.state??r.verdict);if(status==='pending'&&!(r.status??r.verdict??r.state)&&(r.stdout!==undefined||r.output!==undefined||r.stderr!==undefined))status=err?'error':'success';if(status==='success'&&r.error)status='error';return {id:idOf(r)??fallback.id??uid(),title:r.title??fallback.title??'Untitled program',language:r.language??fallback.language??'cpp',code:r.code??r.source_code??fallback.code??'',input:r.input??r.stdin??fallback.input??'',stdout:String(r.stdout??r.output??''),stderr:err,status,detail:r.detail??(typeof r.status==='object'?r.status.description??'':String(r.verdict??r.status??'')),time:r.executionTime??r.execution_time??r.time??null,memory:r.memoryUsed??r.memory_used??r.memory??null,createdAt:r.createdAt??r.created_at??fallback.createdAt??new Date().toISOString(),demo:!!(r.demo??fallback.demo)};}
function normalizeSnippet(raw){const s=unwrap(raw)||{};return {id:idOf(s),title:s.title??'Untitled program',language:s.language??'cpp',code:s.code??s.source_code??'',input:s.input??s.stdin??'',updatedAt:s.updatedAt??s.updated_at??s.created_at??new Date().toISOString()};}
async function request(path,options={}){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeoutMs??config.requestTimeoutMs);try{const resp=await fetch(config.apiBase.replace(/\/$/,'')+path,{method:options.method||'GET',credentials:config.credentials,signal:controller.signal,headers:{Accept:'application/json',...(options.body!==undefined?{'Content-Type':'application/json'}:{})},...(options.body!==undefined?{body:JSON.stringify(options.body)}:{})});const text=await resp.text();let data=null;try{data=text?JSON.parse(text):null;}catch{if(resp.ok)throw new Error('Expected a JSON response from the backend.');}if(!resp.ok){const e=new Error(data?.message||data?.error?.message||(typeof data?.error==='string'?data.error:null)||(resp.status===429?'Too many requests. Please try again later.':`Request failed (HTTP ${resp.status}).`));e.status=resp.status;const retryAfter=resp.headers?.get('retry-after');e.retryAfterMs=retryAfter&&/^\d+$/.test(retryAfter)?Number(retryAfter)*1000:Math.max(0,Date.parse(retryAfter)-Date.now())||0;throw e;}return data;}catch(e){if(e.name==='AbortError')throw new Error('The server took too long to respond.');throw e;}finally{clearTimeout(timer);}}
const userKey=()=> 'demo:'+(read('profile',null)?.email?.toLowerCase()||'guest')+':';
const listLocal=key=>read(userKey()+key,[]),saveLocal=(key,items)=>write(userKey()+key,items);
function listFrom(raw,key){const x=unwrap(raw);if(Array.isArray(x))return x;if(Array.isArray(x?.[key]))return x[key];if(Array.isArray(x?.items))return x.items;throw new Error(`Expected a ${key} array from the backend.`);}
const api={
 async languages(){return config.demoMode?Object.entries(langs).map(([key,v])=>({key,name:v.label})):listFrom(await request(ep.languages),'languages');},
 async run(payload,onStatus){if(config.demoMode){const scope=userKey(),run={...payload,id:uid(),createdAt:new Date().toISOString(),demo:true};onStatus?.('Queued');await sleep(350);onStatus?.('Running');await sleep(450);const template=langs[payload.language],nums=payload.input.trim().split(/\s+/);if(template&&payload.code.trim()===template.code.trim()&&nums.length===2&&nums.every(n=>/^-?\d+$/.test(n)&&Number.isSafeInteger(Number(n)))&&Number.isSafeInteger(Number(nums[0])+Number(nums[1]))){Object.assign(run,{status:'success',stdout:String(Number(nums[0])+Number(nums[1]))+'\n',stderr:'',detail:'Simulated success',time:null,memory:null});}else Object.assign(run,{status:'error',stdout:'',stderr:'Demo mode only simulates the supplied addition examples with two integer inputs. Switch demoMode off and connect your compiler API to execute arbitrary code.',detail:'Demo limitation',time:null,memory:null});write(scope+'history',[run,...read(scope+'history',[])].slice(0,100));return run;}
 onStatus?.('Submitting');
 let raw;
 try {raw=unwrap(await request(ep.compile,{method:'POST',body:payload}));}
 catch(error){
   if(!error.status)throw new Error('Submission could not be confirmed. Check Activity before submitting again.');
   throw error;
 }
 let result=normalizeRun(raw,payload);
 if(result.status!=='pending')return result;
 const id=idOf(raw);
 if(id==null)throw new Error('The backend returned a queued job without a submission ID. Check Activity before submitting again.');
 const deadline=Date.now()+config.pollTimeoutMs;
 let delay=config.pollIntervalMs;
 onStatus?.('Queued / running');
 while(Date.now()+delay<deadline){
   await sleep(delay);
   const remaining=deadline-Date.now();
   if(remaining<=0)break;
   try {
     result=normalizeRun(await request(ep.submission(id),{timeoutMs:Math.min(config.requestTimeoutMs,remaining)}),{...payload,id});
   } catch(error) {
     if(error.status&&error.status<500&&error.status!==429)throw error;
     delay=Math.max(config.pollIntervalMs,1000,Math.min(delay*2,8000),error.retryAfterMs||0);
     onStatus?.(error.status===429?'Rate limit reached. Waiting to check again.':'Connection interrupted. Checking again.');
     continue;
   }
   if(result.status!=='pending')return result;
   delay=config.pollIntervalMs;
   onStatus?.('Queued / running');
 }
 const error=new Error('Still processing. Check Activity later for the result.');
 error.pending=true;
 throw error;
 },
 async history(){return config.demoMode?listLocal('history'):listFrom(await request(ep.submissions),'submissions').map(x=>normalizeRun(x));},
 async snippets(){return config.demoMode?listLocal('snippets'):listFrom(await request(ep.snippets),'snippets').map(normalizeSnippet);},
 async saveSnippet(payload){if(config.demoMode){const items=listLocal('snippets'),s={...payload,id:payload.id??uid(),updatedAt:new Date().toISOString()};saveLocal('snippets',[s,...items.filter(x=>x.id!==s.id)]);return s;}const {id,...body}=payload;const raw=await request(id==null?ep.snippets:ep.snippet(id),{method:id==null?'POST':'PUT',body});return normalizeSnippet({...payload,...unwrap(raw)});},
 async deleteSnippet(id){if(config.demoMode){saveLocal('snippets',listLocal('snippets').filter(x=>x.id!==id));return;}await request(ep.snippet(id),{method:'DELETE'});},
 async share(s){if(config.demoMode){const token=uid();write('share:'+token,s);return {url:location.href.split('#')[0]+'#share/'+encodeURIComponent(token),local:true};}const x=unwrap(await request(ep.share(s.id),{method:'POST'}));const token=x?.token??x?.shareToken??x?.share_token;if(token)return {url:location.href.split('#')[0]+'#share/'+encodeURIComponent(token),local:false};if(x?.url||x?.shareUrl){const url=new URL(x.url||x.shareUrl,location.href);if(!['http:','https:'].includes(url.protocol))throw new Error('Invalid share URL');return {url:url.href,local:false};}throw new Error('Share endpoint did not return a token or URL.');},
 async shared(token){if(config.demoMode){const s=read('share:'+token,null);if(!s)throw new Error('Demo links only work in the browser that created them.');return s;}return normalizeSnippet(await request(ep.shared(token)));},
 async me(){if(config.demoMode)return read('profile',null);try{const x=unwrap(await request(ep.me));return x?.user??(x?.email||x?.id?x:null);}catch(e){if([401,403,404].includes(e.status))return null;throw e;}},
 async login(body,signup=false){if(config.demoMode){const p={username:body.username||body.email.split('@')[0],email:body.email};write('profile',p);return p;}const x=unwrap(await request(signup?ep.register:ep.login,{method:'POST',body}));if(x?.user)return x.user;if(signup)return null;return api.me();},
 async logout(){if(config.demoMode){write('profile',null);return;}await request(ep.logout,{method:'POST'});}
};window.Codeflow={config,langs,read,write,api};
})();
