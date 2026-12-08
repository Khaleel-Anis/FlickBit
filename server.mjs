import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {singaporeDate,createTMDB,generateDaily,validate} from './game.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const VERSION='0.7.2';
const QUESTION_VERSION='broad-v1';
const data=path.join(root,'data'); await fs.mkdir(data,{recursive:true});
const api=createTMDB(process.env.TMDB_API_KEY?.trim() || process.env.TMDB_READ_TOKEN);const cache=new Map(),pending=new Map();
const filename=date=>path.join(data,`${date}-${QUESTION_VERSION}.json`);
async function read(date){if(cache.has(date))return cache.get(date);try{const d=JSON.parse(await fs.readFile(filename(date),'utf8'));cache.set(date,d);return d;}catch(e){if(e.code==='ENOENT')return null;throw e;}}
async function save(d){const target=filename(d.date),temp=target+'.'+crypto.randomUUID()+'.tmp';await fs.writeFile(temp,JSON.stringify(d));await fs.rename(temp,target);}
async function daily(date){if(pending.has(date))return pending.get(date);const task=(async()=>{const existing=await read(date);if(existing)return existing;const yesterday=new Date(Date.parse(date+'T00:00:00Z')-86400000).toISOString().slice(0,10);const previous=await read(yesterday);const d=await generateDaily(api,date,previous?.questions||[]);d.questionVersion=QUESTION_VERSION;await save(d);cache.set(date,d);return d;})();pending.set(date,task);try{return await task;}finally{pending.delete(date);}}
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
async function body(req){let s='';for await(const chunk of req){s+=chunk;if(s.length>4096)throw new Error('Request too large');}return JSON.parse(s);}
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(req.method==='GET'&&url.pathname==='/api/version')return send(res,200,{version:VERSION,questionVersion:QUESTION_VERSION,date:singaporeDate(),commit:process.env.RENDER_GIT_COMMIT||null});if(req.method==='GET'&&url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});const html=await fs.readFile(path.join(root,'public','index.html'),'utf8');res.end(html.replace(/DEMO SCREENING/i,`DAILY SCREENING · v${VERSION}`));return;}
 if(req.method==='GET'&&url.pathname==='/api/daily'){const d=await daily(singaporeDate());return send(res,200,{version:VERSION,questionVersion:QUESTION_VERSION,date:d.date,questions:d.questions.map(({id,category,prompt})=>({id,category,prompt}))});}
 if(req.method==='POST'&&url.pathname==='/api/answer'){let b;try{b=await body(req);}catch{return send(res,400,{error:'Invalid request'});}const today=singaporeDate(),yesterday=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10);if(![today,yesterday].includes(b.date)||typeof b.answer!=='string'||!b.answer.trim()||b.answer.length>100)return send(res,400,{error:'Invalid answer or screening date.'});const d=await read(b.date);const q=d?.questions.find(q=>q.id===b.id);if(!q)return send(res,404,{error:'Screening not found. Restart the game.'});const before=q.answers.length;const result=await validate(api,q,d.date,b.answer.trim());if(q.answers.length!==before)await save(d);return send(res,200,result);}
 return send(res,404,{error:'Not found'});
 }catch(e){console.error(e.message);if(!res.headersSent)send(res,503,{error:e.message||'Service unavailable'});else res.end();}});
server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
    console.log(`FlickBit v${VERSION} server is running on port ${process.env.PORT || 3000}`);
});
