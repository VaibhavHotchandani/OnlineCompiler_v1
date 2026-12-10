const Redis = require('ioredis');
const env = require('./env');
function makeRedis(url=env.redisUrl, worker=false) {
  const client = new Redis(url,{maxRetriesPerRequest:worker?null:1,connectTimeout:5000,enableOfflineQueue:worker,lazyConnect:true,retryStrategy:times=>Math.min(200*times,3000)});
  client.on('error',e=>console.error('Redis connection:',e.code||e.name));
  return client;
}
// BullMQ creates its own additional blocking connection for the worker.
module.exports = {makeRedis};
