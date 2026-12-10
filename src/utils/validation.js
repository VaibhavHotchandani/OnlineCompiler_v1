const {HttpError}=require('./http');
const {judge:{languageIds}}=require('../config/env');
function program(body){
  const {language,code,input='',title='Untitled program'}=body||{};
  if(typeof language!=='string'||!Object.hasOwn(languageIds,language))throw new HttpError(400,'Unsupported language.');
  if(typeof code!=='string'||!code.trim()||Buffer.byteLength(code)>100000)throw new HttpError(400,'Source code must be 1–100,000 UTF-8 bytes.');
  if(typeof input!=='string'||Buffer.byteLength(input)>50000)throw new HttpError(400,'Input must be at most 50,000 UTF-8 bytes.');
  if(typeof title!=='string'||title.trim().length>120)throw new HttpError(400,'Title must be at most 120 characters.');
  return {language,code,input,title:title.trim()||'Untitled program'};
}
function credentials(body,register=false){
  const {username,email,password}=body||{};
  if(typeof email!=='string'||email.trim().length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email.trim()))throw new HttpError(400,'Enter a valid email.');
  if(typeof password!=='string'||!password||Buffer.byteLength(password)>256||(register&&password.length<8))throw new HttpError(400,'Password must be 8 or more characters and at most 256 UTF-8 bytes.');
  if(register&&(typeof username!=='string'||!username.trim()||username.trim().length>80))throw new HttpError(400,'Enter a username (1–80 characters).');
  return {email:email.trim().toLowerCase(),password,username:register?username.trim():undefined};
}
module.exports={program,credentials};
