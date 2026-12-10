const model=require('../models/snippet.model');
const {id,page,HttpError}=require('../utils/http');
const {program}=require('../utils/validation');
const absent=()=>new HttpError(404,'Snippet not found.');
async function list(req,res){res.json(await model.list(req.user.id,page(req.query)));}
async function create(req,res){res.status(201).json(await model.create(req.user.id,program(req.body)));}
async function update(req,res){const s=await model.update(req.user.id,id(req.params.id),program(req.body));if(!s)throw absent();res.json(s);}
async function remove(req,res){if(!await model.remove(req.user.id,id(req.params.id)))throw absent();res.sendStatus(204);}
async function share(req,res){const token=await model.share(req.user.id,id(req.params.id));if(!token)throw absent();res.json({token});}
async function shared(req,res){const token=req.params.token;if(!/^[0-9a-f]{64}$/.test(token))throw absent();const s=await model.shared(token);if(!s)throw absent();res.json(s);}
async function revoke(req,res){if(!await model.revoke(req.user.id,id(req.params.id)))throw absent();res.sendStatus(204);}
module.exports={list,create,update,remove,share,shared,revoke};
