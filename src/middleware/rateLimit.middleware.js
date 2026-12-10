const {rateLimit}=require('express-rate-limit');
const {RedisStore}=require('rate-limit-redis');
const {makeRedis}=require('../config/redis');
const env=require('../config/env');
const redis=makeRedis();
let limits;
function build(){if(limits)return limits;
  const make=(name,max,byUser=false)=>rateLimit({windowMs:60000,limit:max,standardHeaders:'draft-7',legacyHeaders:false,store:new RedisStore({prefix:`codeflow:rl:${name}:`,sendCommand:(...args)=>redis.call(...args)}),...(byUser?{keyGenerator:req=>`user-${req.user.id}`}:{ }),message:{message:'Too many requests. Please wait and try again.'}});
  limits={auth:make('auth',12),compile:make('compile',env.compileLimit,true),poll:make('poll',env.pollLimit,true),general:make('general',300),share:make('share',60)};return limits;
}
async function start(){if(redis.status==='wait')await redis.connect();build();}
function use(name){return (req,res,next)=>build()[name](req,res,next);}
function close(){redis.disconnect();}
module.exports={start,use,close};
