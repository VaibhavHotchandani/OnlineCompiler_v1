const {HttpError}=require('../utils/http');
function notFound(req,res){res.status(404).json({message:'API endpoint not found.'});}
function errorHandler(err,req,res,next){if(res.headersSent)return next(err);let status=err instanceof HttpError?err.status:err.type==='entity.too.large'?413:err.type==='entity.parse.failed'?400:500;let message=status===413?'Request too large.':status===400&&!(err instanceof HttpError)?'Invalid JSON.':err instanceof HttpError?err.message:'Service temporarily unavailable.';
 if(err.code==='ER_DUP_ENTRY'){status=409;message='This record already exists.';}
 if(status>=500)console.error('Request failure',req.method,req.path,err.code||err.name);
 res.status(status).json({message});}
module.exports={notFound,errorHandler};
