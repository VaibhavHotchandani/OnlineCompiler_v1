const path = require('node:path');
require('dotenv').config({path: path.resolve(__dirname, '../../.env'), quiet: true});
const int = (key, fallback, min, max) => {
  const n = Number(process.env[key] || fallback);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`Invalid ${key}: expected integer ${min}-${max}`);
  return n;
};
const str = (key, fallback='') => process.env[key] ?? fallback;
const port = int('PORT',3000,1,65535);
const origin = new URL(str('APP_ORIGIN',`http://localhost:${port}`)).origin;
const dbName = str('DB_NAME','codeflow');
if (!/^[a-zA-Z0-9_]+$/.test(dbName)) throw new Error('DB_NAME must contain only letters, numbers and underscores');
const judgeUrl = str('JUDGE0_URL','https://api.onlinecompiler.io/api/judge0').replace(/\/+$/,'');
let onlineCompiler = false;
if (judgeUrl) {
  let url;
  try { url = new URL(judgeUrl); } catch { throw new Error('JUDGE0_URL must be an HTTP(S) base URL'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('JUDGE0_URL must be an HTTP(S) base URL without credentials, query or fragment');
  }
  onlineCompiler = url.hostname === 'api.onlinecompiler.io';
  if (onlineCompiler && url.protocol !== 'https:') throw new Error('OnlineCompiler requires HTTPS');
}

const languageIds = Object.freeze({
  cpp: int('JUDGE0_CPP_ID', 105, 1, 99999),
  c: int('JUDGE0_C_ID', 103, 1, 99999),
  python: int('JUDGE0_PYTHON_ID', 113, 1, 99999),
  java: int('JUDGE0_JAVA_ID', 91, 1, 99999),
  javascript: int('JUDGE0_JAVASCRIPT_ID', 102, 1, 99999)
});
module.exports = {
  port, origin, production: str('NODE_ENV')==='production', secureCookie: str('COOKIE_SECURE',origin.startsWith('https:')?'true':'false')==='true', trustProxy: int('TRUST_PROXY_HOPS',0,0,10), sessionDays:int('SESSION_DAYS',7,1,30),
  db:{host:str('DB_HOST','127.0.0.1'),port:int('DB_PORT',3306,1,65535),user:str('DB_USER','codeflow'),password:str('DB_PASSWORD'),database:dbName,connectionLimit:int('DB_POOL_SIZE',10,1,100)},
  redisUrl:str('REDIS_URL','redis://127.0.0.1:6379'), cacheRedisUrl:str('CACHE_REDIS_URL'), queueName:str('QUEUE_NAME','codeflow-execution'),
  concurrency:int('WORKER_CONCURRENCY',3,1,50), providerJobs:int('PROVIDER_JOBS_PER_MINUTE',10,1,10000), maxPending:int('MAX_PENDING_PER_USER',3,1,100), maxQueue:int('MAX_QUEUE_JOBS',200,1,100000), compileLimit:int('COMPILE_LIMIT_PER_MINUTE',10,1,10000), pollLimit:int('POLL_LIMIT_PER_MINUTE',180,1,10000), cacheTtl:int('CACHE_TTL_SECONDS',600,1,86400),
  judge:{url:judgeUrl,onlineCompiler,rapidHost:str('JUDGE0_RAPIDAPI_HOST'),rapidKey:str('JUDGE0_RAPIDAPI_KEY'),authToken:onlineCompiler?str('ONLINECOMPILER_API_KEY')||str('JUDGE0_AUTH_TOKEN'):str('JUDGE0_AUTH_TOKEN'),authUser:str('JUDGE0_AUTH_USER'),languageIds,cpu:int('JUDGE0_CPU_SECONDS',2,1,15),wall:int('JUDGE0_WALL_SECONDS',5,1,60),memory:int('JUDGE0_MEMORY_KB',128000,16000,1024000),file:int('JUDGE0_MAX_FILE_KB',128,1,4096),httpTimeout:int('JUDGE0_HTTP_TIMEOUT_MS',10000,1000,60000),pollInterval:int('JUDGE0_POLL_INTERVAL_MS',1500,500,30000),pollTimeout:int('JUDGE0_POLL_TIMEOUT_MS',45000,5000,600000)}
};
