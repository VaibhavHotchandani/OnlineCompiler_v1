const {Worker,UnrecoverableError}=require('bullmq');
const env=require('../config/env');
const {makeRedis}=require('../config/redis');
const db=require('../config/db');
const submissions=require('../models/submission.model');
const judge0=require('../services/judge0.service');
const {createProcessor}=require('../services/execution.service');
const connection=makeRedis(env.redisUrl,true);
const processJob=createProcessor(submissions,judge0);
let worker;let stopping=false;
async function main(){
  const configError=judge0.submissionConfigError();
  if(configError)throw new Error(configError);
  await db.query('SELECT 1');await connection.connect();
  worker=new Worker(env.queueName,async job=>{
    try{return await processJob(job);}catch(e){
      const providerError=e instanceof judge0.ProviderError;
      const permanent=providerError&&!e.retryable;
      const last=job.attemptsMade+1>=(job.opts.attempts||1);
      if(last||permanent)await submissions.fail(job.data.submissionId,providerError?e.message:'Execution could not be completed. Try again later.');
      if(permanent)throw new UnrecoverableError(e.message);
      throw e;
    }
  },{connection,concurrency:env.concurrency,limiter:{max:env.providerJobs,duration:60000}});
  worker.on('completed',(job,status)=>{
    if(!env.production)console.info('Execution handled',{
      jobId:job.id,queueMs:job.processedOn-job.timestamp,processingMs:job.finishedOn-job.processedOn,status:status??'already finished'
    });
  });
  worker.on('failed',(job,e)=>{
    console.error('Job failed:',job?.id,e.name);
    if(job&&job.attemptsMade>=(job.opts.attempts||1))submissions.fail(job.data.submissionId,'Execution failed after retry attempts.').catch(()=>console.error('Could not persist failure; run reconciliation.'));
  });
  worker.on('error',e=>console.error('Worker error:',e.name));
  await worker.waitUntilReady();console.log(`Worker ready: ${env.queueName}, concurrency ${env.concurrency}, starts/min ${env.providerJobs}`);
}
async function stop(){if(stopping)return;stopping=true;try{if(worker)await worker.close();await db.end();}finally{connection.disconnect();}}
process.on('SIGINT',()=>stop().then(()=>process.exit(0)).catch(()=>process.exit(1)));
process.on('SIGTERM',()=>stop().then(()=>process.exit(0)).catch(()=>process.exit(1)));
main().catch(async e=>{console.error('Worker startup failed:',e.code||e.message);await stop();process.exit(1);});
