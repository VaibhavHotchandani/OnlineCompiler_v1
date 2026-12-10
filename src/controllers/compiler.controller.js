const {createHash}=require('node:crypto');
const compiler=require('../services/compiler.service');
const judge0=require('../services/judge0.service');
const cache=require('../services/cache.service');
const env=require('../config/env');
const {program}=require('../utils/validation');
const {HttpError}=require('../utils/http');
const {languageIds,url}=env.judge;
const languageCacheKey='languages:v2:'+createHash('sha256').update(JSON.stringify([url,languageIds])).digest('hex');

async function compile(req,res){const p=program(req.body);res.status(202).json(await compiler.submit(req.user.id,p));}

function validLanguages(items){
  return Array.isArray(items) && items.length>0 && items.every(item=>
    typeof item?.key==='string' && Object.hasOwn(languageIds,item.key) && item.id===languageIds[item.key] &&
    typeof item.name==='string' && item.name.trim()
  ) && new Set(items.map(item=>item.key)).size===items.length;
}

async function languages(req,res){
  try {
    const available=await cache.readThrough(languageCacheKey,async()=>{
      const providerNames=new Map((await judge0.getLanguages()).map(({id,name})=>[id,name]));
      const items=Object.entries(languageIds).filter(([,id])=>providerNames.has(id))
        .map(([key,id])=>({key,id,name:providerNames.get(id)}));
      if(!validLanguages(items))throw new judge0.ProviderError('No configured languages matched the provider catalog. Check the mapping with npm run check.');
      return items;
    },{validate:validLanguages});
    res.json(available);
  } catch(error) {
    if(!(error instanceof judge0.ProviderError))throw error;
    if(!env.production)console.warn('Compiler catalog unavailable',error.message);
    throw new HttpError(503,'Compiler language list is temporarily unavailable.');
  }
}
module.exports={compile,languages};
