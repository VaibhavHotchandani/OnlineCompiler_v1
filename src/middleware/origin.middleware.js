const env=require('../config/env');
const {HttpError}=require('../utils/http');
// Same-origin browser application: no CORS. Reject cross-origin and same-site cross-origin mutations.
function originGuard(req,res,next){if(['GET','HEAD','OPTIONS'].includes(req.method))return next();const origin=req.get('origin'),site=req.get('sec-fetch-site');if((origin&&origin!==env.origin)||(site&& !['same-origin','none'].includes(site)))throw new HttpError(403,'Cross-origin request blocked.');if(req.get('content-type')&&!req.is('application/json'))throw new HttpError(415,'Use application/json.');next();}
module.exports=originGuard;
