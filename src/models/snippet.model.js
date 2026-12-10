const db=require('../config/db');
const {randomBytes}=require('node:crypto');
const fields='id,title,language,source_code AS code,stdin AS input,updated_at AS updatedAt';
// The text protocol sends the validated LIMIT as an integer literal for TiDB.
async function list(userId,{limit,before}){const [rows]=await db.query(`SELECT ${fields} FROM snippets WHERE user_id=? ${before?'AND id < ?':''} ORDER BY id DESC LIMIT ?`,before?[userId,before,limit]:[userId,limit]);return rows;}
async function get(userId,id){const [rows]=await db.execute(`SELECT ${fields} FROM snippets WHERE id=? AND user_id=?`,[id,userId]);return rows[0];}
async function create(userId,p){const [r]=await db.execute('INSERT INTO snippets (user_id,title,language,source_code,stdin) VALUES (?,?,?,?,?)',[userId,p.title,p.language,p.code,p.input]);return get(userId,r.insertId);}
async function update(userId,id,p){await db.execute('UPDATE snippets SET title=?,language=?,source_code=?,stdin=? WHERE id=? AND user_id=?',[p.title,p.language,p.code,p.input,id,userId]);return get(userId,id);}
async function remove(userId,id){const [r]=await db.execute('DELETE FROM snippets WHERE id=? AND user_id=?',[id,userId]);return r.affectedRows>0;}
async function share(userId,id){const token=randomBytes(32).toString('hex');await db.execute('UPDATE snippets SET share_token=COALESCE(share_token,?) WHERE id=? AND user_id=?',[token,id,userId]);const [rows]=await db.execute('SELECT share_token FROM snippets WHERE id=? AND user_id=?',[id,userId]);return rows[0]?.share_token;}
async function shared(token){const [rows]=await db.execute('SELECT title,language,source_code AS code,stdin AS input,updated_at AS updatedAt FROM snippets WHERE share_token=?',[token]);return rows[0];}
async function revoke(userId,id){const s=await get(userId,id);if(!s)return false;await db.execute('UPDATE snippets SET share_token=NULL WHERE id=? AND user_id=?',[id,userId]);return true;}
module.exports={list,get,create,update,remove,share,shared,revoke};
