const env=require('../config/env');
const {makeRedis}=require('../config/redis');
let cache;
const inFlight = new Map();
function client(){if(!cache)cache=makeRedis(env.cacheRedisUrl||env.redisUrl);return cache;}
async function start(){const c=client();if(c.status==='wait')await c.connect();}
async function readThrough(key,fetcher,{validate=()=>true,ttl=env.cacheTtl}={}){
  const c=client();
  const cacheKey='codeflow:cache:'+key;
  try {
    const raw=await c.get(cacheKey);
    if(raw!==null){
      const data=JSON.parse(raw);
      if(validate(data))return data;
    }
  } catch {/* Redis failures or malformed entries can be treated as misses. */}
  if(!inFlight.has(key)){
    const refresh=(async()=>{
      const data=await fetcher();
      if(validate(data)){
        try {await c.set(cacheKey,JSON.stringify(data),'EX',ttl);} catch {/* The fresh response is still usable. */}
      }
      return data;
    })();
    inFlight.set(key,refresh);
  }
  const refresh=inFlight.get(key);
  try {return await refresh;} finally {if(inFlight.get(key)===refresh)inFlight.delete(key);}
}
async function invalidate(key){try{await client().del('codeflow:cache:'+key);}catch{}}
async function close(){if(cache)cache.disconnect();}
module.exports={start,readThrough,invalidate,close};
