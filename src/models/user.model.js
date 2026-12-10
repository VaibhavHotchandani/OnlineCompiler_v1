const db=require('../config/db');
async function byEmail(email){const [rows]=await db.execute('SELECT id, username, email, password_hash FROM users WHERE email=?',[email]);return rows[0];}
async function create({username,email,passwordHash}){const [r]=await db.execute('INSERT INTO users (username,email,password_hash) VALUES (?,?,?)',[username,email,passwordHash]);return {id:r.insertId,username,email};}
function publicUser({id,username,email}){return {id,username,email};}
module.exports={byEmail,create,publicUser};
