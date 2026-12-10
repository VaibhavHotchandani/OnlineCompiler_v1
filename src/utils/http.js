class HttpError extends Error {
  constructor(status,message){super(message);this.status=status;}
}
function id(value){if(!/^\d+$/.test(String(value))||Number(value)<1||Number(value)>4294967295)throw new HttpError(400,'Invalid ID.');return Number(value);}
function page(query){const limit=query.limit===undefined?100:Number(query.limit);const before=query.before===undefined?null:id(query.before);if(!Number.isInteger(limit)||limit<1||limit>100)throw new HttpError(400,'limit must be 1–100.');return {limit,before};}
module.exports={HttpError,id,page};
