import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {singaporeDate,createTMDB} from './game.mjs';
import {createLocalStore,selectStorage} from './storage.mjs';
import {createDailyService,yesterday} from './daily-service.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const VERSION='0.8.0', QUESTION_VERSION='broad-v1';
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
async function body(req){let s='';for await(const chunk of req){s+=chunk;if(s.length>4096)throw Error('Request too large');}return JSON.parse(s);}
export function createServer({store,service,htmlPath=path.join(root,'public','index.html'),today=singaporeDate,commit=null}) {
  return http.createServer(async(req,res)=>{try {
    const url=new URL(req.url,'http://localhost');
    if(req.method==='GET'&&url.pathname==='/api/version')return send(res,200,{version:VERSION,questionVersion:QUESTION_VERSION,date:today(),commit,storage:store.mode});
    if(req.method==='GET'&&url.pathname==='/'){const html=await fs.readFile(htmlPath,'utf8');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(html.replace(/DEMO SCREENING/i,`DAILY SCREENING · v${VERSION}`));return;}
    if(req.method==='GET'&&url.pathname==='/api/daily'){const d=await service.daily(today());return send(res,200,{version:VERSION,questionVersion:QUESTION_VERSION,date:d.date,questions:d.questions.map(({id,category,prompt})=>({id,category,prompt}))});}
    if(req.method==='POST'&&url.pathname==='/api/answer'){
      let b;try{b=await body(req);}catch{return send(res,400,{error:'Invalid request'});}
      const date=today();if(!b||![date,yesterday(date)].includes(b.date)||typeof b.id!=='string'||typeof b.answer!=='string'||!b.answer.trim()||b.answer.length>100)return send(res,400,{error:'Invalid answer or screening date.'});
      const result=await service.answer(b.date,b.id,b.answer.trim());if(!result)return send(res,404,{error:'Screening not found. Restart the game.'});return send(res,200,result);
    }
    return send(res,404,{error:'Not found'});
  }catch(e){console.error('FlickBit request failed');if(!res.headersSent)send(res,503,{error:'Screening service unavailable. Please retry shortly.'});else res.end();}});
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const directory=path.join(root,'data');
  const store=selectStorage(process.env,{directory,version:QUESTION_VERSION});
  const api=createTMDB(process.env.TMDB_API_KEY?.trim()||process.env.TMDB_READ_TOKEN);
  const service=createDailyService({store,api,version:QUESTION_VERSION,legacyStore:store.mode==='supabase'?createLocalStore({directory,version:QUESTION_VERSION}):null});
  const server=createServer({store,service,commit:process.env.RENDER_GIT_COMMIT||null});
  server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log(`FlickBit v${VERSION} listening on port ${process.env.PORT||3000} (${store.mode} storage)`));
}
