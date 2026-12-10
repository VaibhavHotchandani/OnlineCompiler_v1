const session=require('../models/session.model');
const {HttpError}=require('../utils/http');
const COOKIE='codeflow_session';
async function requireAuth(req,res,next){const user=await session.get(req.cookies[COOKIE]);if(!user)throw new HttpError(401,'Please log in to continue.');req.user=user;next();}
module.exports={requireAuth,COOKIE};
