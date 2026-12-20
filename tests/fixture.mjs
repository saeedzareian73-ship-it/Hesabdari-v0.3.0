import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {assistant} from '../src/assistant.ts'
export function fixture(source){
 const sql=new DatabaseSync(':memory:')
 for(const f of ['0001_init','0002_assistant','0002_assistant'])sql.exec(readFileSync(new URL('../migrations/'+f+'.sql',import.meta.url),'utf8'))
 sql.exec("INSERT INTO users(uid,trial_started_at,created_at) VALUES('u',1,1),('other',1,1);INSERT INTO snapshots(uid,updated_at,part_count) VALUES('u',10,1)")
 sql.prepare('INSERT INTO snapshot_parts VALUES(?,?,?)').run('u',0,JSON.stringify(source))
 const DB={prepare(q){return {bind(...args){const st=sql.prepare(q);return {first:()=>st.get(...args),all:()=>({results:st.all(...args)}),run:()=>st.run(...args)}}}},
 batch(list){sql.exec('BEGIN');try{for(const s of list)s.run();sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}}}
 const read=async(_,uid)=>{const meta=sql.prepare('SELECT * FROM snapshots WHERE uid=?').get(uid);if(meta)return {updatedAt:meta.updated_at,data:JSON.parse(sql.prepare('SELECT content FROM snapshot_parts WHERE uid=? ORDER BY part_index').all(uid).map(x=>x.content).join(''))}}
 const call=async(body,user={})=>{const r=await assistant(Object.assign(new Request('https://localhost/api/assistant',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),{cf:{country:user.country||'US'}}),{DB,GEMINI_REGIONS:'US',GEMINI_FREE_ONLY:'verified',GEMINI_API_KEY:'fake'},{uid:'u',isAnonymous:false,approved:true,...user},read);return {...await r.json(),status:r.status}}
 return {sql,call,read,DB}
}
