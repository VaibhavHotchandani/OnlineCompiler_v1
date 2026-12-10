const fs=require('node:fs/promises');
const path=require('node:path');
const db=require('../src/config/db');
async function main(){
  const sql=await fs.readFile(path.join(__dirname,'..','database','schema.sql'),'utf8');
  // This schema contains simple DDL statements only. No runtime multi-statement SQL.
  for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean))await db.query(statement);
  console.log('Codeflow tables are ready. Existing records were not deleted.');
}
main().catch(e=>{console.error('Database initialization failed:',e.message);process.exitCode=1;}).finally(()=>db.end());
