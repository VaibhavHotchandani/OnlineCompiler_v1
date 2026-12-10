const users=require('../models/user.model');
const sessions=require('../models/session.model');
const {hashPassword,verifyPassword}=require('../utils/password');
const {credentials}=require('../utils/validation');
const {HttpError}=require('../utils/http');
const {COOKIE}=require('../middleware/auth.middleware');
const env=require('../config/env');
const options={httpOnly:true,sameSite:'lax',secure:env.secureCookie,path:'/'};
const dummy='00000000000000000000000000000000:'+ '0'.repeat(128);
async function signIn(req,res,user,status=200){await sessions.remove(req.cookies[COOKIE]);const token=await sessions.create(user.id);res.cookie(COOKIE,token,{...options,maxAge:env.sessionDays*86400000});res.status(status).json({user:users.publicUser(user)});}
async function register(req,res){const p=credentials(req.body,true);const passwordHash=await hashPassword(p.password);const user=await users.create({...p,passwordHash});await signIn(req,res,user,201);}
async function login(req,res){const p=credentials(req.body);const user=await users.byEmail(p.email);const ok=await verifyPassword(p.password,user?.password_hash||dummy);if(!user||!ok)throw new HttpError(401,'Incorrect email or password.');await signIn(req,res,user);}
async function logout(req,res){await sessions.remove(req.cookies[COOKIE]);res.clearCookie(COOKIE,options);res.json({success:true});}
function me(req,res){res.json({user:req.user});}
module.exports={register,login,logout,me};
