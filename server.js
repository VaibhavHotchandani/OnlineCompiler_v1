const env=require('./src/config/env');
const db=require('./src/config/db');
const execution=require('./src/queues/execution.queue');
const limiter=require('./src/middleware/rateLimit.middleware');
const cache=require('./src/services/cache.service');
let server,stopping=false;
async function main(){await db.query('SELECT 1 FROM users LIMIT 1');await execution.queue.waitUntilReady();await limiter.start();cache.start().catch(()=>console.warn('Cache unavailable; requests can still fetch uncached data.'));const app=require('./src/app');server=app.listen(env.port,()=>console.log(`Codeflow: ${env.origin} (port ${env.port})`));server.on('error',e=>{console.error(e.message);stop().then(()=>process.exit(1));});if(!env.judge.url)console.warn('Judge0 not configured; account and snippets work, execution returns 503.');}
async function stop(){if(stopping)return;stopping=true;if(server)await new Promise(r=>server.close(r));await Promise.allSettled([execution.close(),db.end(),cache.close()]);limiter.close();}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>stop().then(()=>process.exit(0)));
main().catch(async e=>{console.error('Startup failed:',e.message);await stop();process.exit(1);});
