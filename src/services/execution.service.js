// Dependency injection keeps the orchestration testable without real infrastructure.
function createProcessor(submission,judge0){return async function process(job){
  const id=job.data.submissionId;
  let row=await submission.internal(id);
  if(!row||['success','error'].includes(row.status))return;
  await submission.markProcessing(id);
  row=await submission.internal(id);
  if(!row||['success','error'].includes(row.status))return;
  let token=row.judge0_token;
  if(!token){
    // Never blindly repeat a provider POST after a timeout or a worker crash.
    const claimed=await submission.claimProvider(id);
    if(!claimed){await submission.fail(id,'Execution submission could not be confirmed. Submit again manually if needed.');return;}
    try{token=await judge0.submitCode(row);}catch(e){
      const knownError=typeof judge0.ProviderError==='function' && e instanceof judge0.ProviderError;
      const message=knownError?e.message:'Compiler submission failed.';
      const note=!knownError||e.acceptanceUnknown?' The provider may have accepted the request. Check Activity before submitting again.':'';
      await submission.fail(id,message+note);
      return 'error';
    }
    await submission.storeToken(id,token);
  }
  // Safe retries: the saved token lets a retried worker resume GET polling.
  const result=await judge0.getResult(token);
  await submission.saveResult(id,result);
  return result.verdict||result.status;
};}
module.exports={createProcessor};
