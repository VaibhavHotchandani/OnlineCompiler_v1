const db=require('../config/db');
const {randomBytes,createHash}=require('node:crypto');
const env=require('../config/env');
const hash=token=>createHash('sha256').update(token).digest('hex');
async function create(userId){const token=randomBytes(32).toString('hex');await db.execute('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL ? DAY))',[hash(token),userId,env.sessionDays]);return token;}
async function get(token){if(typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token))return null;const [rows]=await db.execute('SELECT u.id,u.username,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP(3)',[hash(token)]);return rows[0]||null;}
async function remove(token){if(typeof token==='string'&&/^[0-9a-f]{64}$/.test(token))await db.execute('DELETE FROM sessions WHERE token_hash=?',[hash(token)]);}
module.exports={create,get,remove};
