const {Queue}=require('bullmq');
const env=require('../config/env');
const {makeRedis}=require('../config/redis');
const connection=makeRedis();
// Producer should fail quickly if Redis is down instead of holding HTTP requests indefinitely.
const queue=new Queue(env.queueName,{connection,defaultJobOptions:{attempts:3,backoff:{type:'exponential',delay:2000},removeOnComplete:{age:86400,count:1000},removeOnFail:{age:604800,count:1000}}});
queue.on('error',e=>console.error('Queue:',e.name));
const jobId=id=>`submission-${id}`;
async function add(id){return queue.add('compile',{submissionId:id},{jobId:jobId(id)});}
async function count(){const c=await queue.getJobCounts('waiting','active','delayed','prioritized','paused');return Object.values(c).reduce((a,b)=>a+b,0);}
async function close(){await queue.close();connection.disconnect();}
module.exports={queue,add,count,jobId,close};
