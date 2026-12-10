const model=require('../models/submission.model');
const {id,page,HttpError}=require('../utils/http');
// API status is normalized for the existing frontend. Preserve verdict details in error text.
function present(row){const {verdict,...r}=row;return {...r,detail:verdict, ...(r.status==='error'&&!r.stderr&&!r.compile_output?{stderr:verdict||'Execution failed.'}:{})};}
async function list(req,res){res.json((await model.list(req.user.id,page(req.query))).map(present));}
async function get(req,res){const r=await model.get(req.user.id,id(req.params.id));if(!r)throw new HttpError(404,'Submission not found.');res.json(present(r));}
module.exports={list,get};
