const submissions=require('../models/submission.model');
const execution=require('../queues/execution.queue');
const env=require('../config/env');
const {submissionConfigError}=require('./judge0.service');
const {HttpError}=require('../utils/http');
async function submit(userId,p){
  const configError=submissionConfigError();
  if(configError)throw new HttpError(503,configError);
  // Soft global capacity check; the per-user cap in MySQL is transactional.
  let n;try{n=await execution.count();}catch{throw new HttpError(503,'Execution queue unavailable. Try again later.');}
  if(n>=env.maxQueue)throw new HttpError(503,'Execution queue is full. Try again later.');
  const id=await submissions.create(userId,p);
  try{await execution.add(id);}catch(e){
    // Do not claim accepted if enqueue fails. A worker already processing an ambiguous add may still finish.
    try{await submissions.fail(id,'Could not confirm that the execution job was queued.',true);}
    catch{console.error('Could not persist queue admission failure',id);}
    throw new HttpError(503,'Could not queue the program. Check Activity before submitting again.');
  }
  return {submissionId:id,status:'queued'};
}
module.exports={submit};
