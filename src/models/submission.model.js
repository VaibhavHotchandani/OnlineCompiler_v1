const db=require('../config/db');
const env=require('../config/env');
const {HttpError}=require('../utils/http');
const fields='id,title,language,source_code AS code,stdin AS input,stdout,stderr,compile_output,status,verdict,execution_time AS executionTime,memory_used AS memoryUsed,created_at AS createdAt';
async function create(userId,p){
  const c=await db.getConnection();
  try{await c.beginTransaction();
    // Serialize admissions for this user across concurrent Express processes.
    await c.execute('SELECT id FROM users WHERE id=? FOR UPDATE',[userId]);
    const [[r]]=await c.execute("SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status IN ('queued','processing')",[userId]);
    if(Number(r.n)>=env.maxPending)throw new HttpError(429,'Too many pending executions. Wait for a result.');
    const [insert]=await c.execute('INSERT INTO submissions (user_id,title,language,source_code,stdin) VALUES (?,?,?,?,?)',[userId,p.title,p.language,p.code,p.input]);
    await c.commit();return insert.insertId;
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}
// The text protocol sends the validated LIMIT as an integer literal for TiDB.
async function list(userId,{limit,before}){const [rows]=await db.query(`SELECT ${fields} FROM submissions WHERE user_id=? ${before?'AND id < ?':''} ORDER BY id DESC LIMIT ?`,before?[userId,before,limit]:[userId,limit]);return rows;}
async function get(userId,id){const [rows]=await db.execute(`SELECT ${fields} FROM submissions WHERE id=? AND user_id=?`,[id,userId]);return rows[0];}
async function internal(id){const [rows]=await db.execute('SELECT * FROM submissions WHERE id=?',[id]);return rows[0];}
async function markProcessing(id){await db.execute("UPDATE submissions SET status='processing' WHERE id=? AND status='queued'",[id]);}
// Claim the right to POST to Judge0 at most once; a lost POST response is ambiguous.
async function claimProvider(id){const [r]=await db.execute("UPDATE submissions SET provider_started=TRUE WHERE id=? AND provider_started=FALSE AND status='processing'",[id]);return r.affectedRows===1;}
async function storeToken(id,token){await db.execute("UPDATE submissions SET judge0_token=? WHERE id=? AND status='processing'",[token,id]);}
async function saveResult(id,r){await db.execute("UPDATE submissions SET status=?,verdict=?,stdout=?,stderr=?,compile_output=?,execution_time=?,memory_used=? WHERE id=? AND status IN ('queued','processing')",[r.status,r.verdict,r.stdout,r.stderr,r.compile_output,r.time,r.memory,id]);}
async function fail(id,message,onlyQueued=false){await db.execute(`UPDATE submissions SET status='error',verdict='Infrastructure error',stderr=? WHERE id=? AND ${onlyQueued?"status='queued'":"status IN ('queued','processing')"}`,[message,id]);}
module.exports={create,list,get,internal,markProcessing,claimProvider,storeToken,saveResult,fail};
