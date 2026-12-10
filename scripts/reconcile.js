// Manual recovery after service outages. Inspect/report only unless --apply is supplied.
// Never re-submit an ambiguous provider request. Stop API and workers first.
const db=require('../src/config/db');
const execution=require('../src/queues/execution.queue');
const submissions=require('../src/models/submission.model');
async function main(){
  await execution.queue.waitUntilReady();
  const [rows]=await db.query("SELECT id,status,provider_started,judge0_token FROM submissions WHERE status IN ('queued','processing') AND updated_at < UTC_TIMESTAMP() - INTERVAL 10 MINUTE LIMIT 500");
  const apply=process.argv.includes('--apply');
  for(const row of rows){
    const job=await execution.queue.getJob(execution.jobId(row.id));const state=job?await job.getState():'missing';
    if(!['missing','completed','failed','unknown'].includes(state))continue;
    console.log(`Submission ${row.id}: ${row.status}, queue job ${state}`);
    if(apply)await submissions.fail(row.id,'Execution interrupted or queue state missing. Please submit again manually if needed.');
  }
  console.log(apply?'Reconciliation applied.':'Report only. Stop server and workers, then use npm run reconcile -- --apply to mark stale orphaned records failed.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(async()=>{await Promise.allSettled([db.end(),execution.close()]);});
