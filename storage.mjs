import {createSessionRepository,createMemorySessions} from './session-store.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

// Each store exposes immutable challenge creation and idempotent movie insertion.
export function createSupabaseStore({url,key,version,fetcher=fetch}) {
  const base=new URL(url);
  if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw Error('Invalid SUPABASE_URL. Use the HTTPS project URL.');
  if(!key || !(key.startsWith('sb_secret_') || key.split('.').length===3))throw Error('Use a server-side Supabase secret key or legacy service_role key.');
  const headers={apikey:key,accept:'application/json','Content-Type':'application/json'};
  if(!key.startsWith('sb_secret_'))headers.Authorization=`Bearer ${key}`;
  async function call(table,query={},options={}) {
    const endpoint=new URL('/rest/v1/'+table,base);
    for(const [k,v] of Object.entries(query))endpoint.searchParams.set(k,v);
    let response;
    try {response=await fetcher(endpoint,{...options,headers:{...headers,...options.headers},signal:AbortSignal.timeout(10000)});} catch {throw Error('Unable to connect to Supabase. Try again shortly.');}
    if(!response.ok){const error=Error(`Supabase storage unavailable (HTTP ${response.status}). Check server configuration.`);error.status=response.status;throw error;}
    if(response.status===204||options.headers?.Prefer?.includes('return=minimal'))return [];
    try{return await response.json();}catch{throw Error('Supabase returned an invalid storage response.');}
  }
  const filter=date=>({challenge_date:`eq.${date}`,question_version:`eq.${version}`});
  async function read(date){const rows=await call('daily_challenges',{...filter(date),select:'challenge_date,question_version,questions'});if(!rows.length)return null;const row=rows[0];return {date:row.challenge_date,questionVersion:row.question_version,questions:row.questions};}
  async function create(challenge){await call('daily_challenges',{on_conflict:'challenge_date,question_version'},{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({challenge_date:challenge.date,question_version:version,questions:challenge.questions})});const saved=await read(challenge.date);if(!saved)throw Error('Could not read the saved daily screening.');return saved;}
  async function answers(date,id){const rows=await call('validated_answers',{...filter(date),question_id:`eq.${id}`,select:'movie',order:'movie_id.asc'});return rows.map(r=>r.movie);}
  async function addAnswers(date,id,movies){if(!movies.length)return;await call('validated_answers',{on_conflict:'challenge_date,question_version,question_id,movie_id'},{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify(movies.map(movie=>({challenge_date:date,question_version:version,question_id:id,movie_id:movie.id,movie})))});}
  return {mode:'supabase',read,create,answers,addAnswers,sessions:createSessionRepository(call)};
}

// Local-only store retains the old cache format. Separate answer writes are serialized.
export function createLocalStore({directory,version}) {
  const locks=new Map();
  const file=(date,suffix='')=>path.join(directory,`${date}-${version}${suffix}.json`);
  async function readJson(name){try{return JSON.parse(await fs.readFile(name,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
  async function write(name,data){await fs.mkdir(directory,{recursive:true});const tmp=name+'.'+randomUUID()+'.tmp';try{await fs.writeFile(tmp,JSON.stringify(data));await fs.rename(tmp,name);}finally{await fs.rm(tmp,{force:true});}}
  function serial(name,fn){const last=locks.get(name)||Promise.resolve();const next=last.catch(()=>{}).then(fn);locks.set(name,next);return next.finally(()=>{if(locks.get(name)===next)locks.delete(name);});}
  const read=date=>readJson(file(date));
  const create=challenge=>serial(file(challenge.date),async()=>{const old=await read(challenge.date);if(old)return old;const saved={...challenge,questionVersion:version};await write(file(challenge.date),saved);return saved;});
  const answers=async(date,id)=>(await readJson(file(date,'-answers'))||{})[id]||[];
  const addAnswers=(date,id,movies)=>serial(file(date,'-answers'),async()=>{if(!movies.length)return;const name=file(date,'-answers'),data=await readJson(name)||{};data[id]=[...new Map([...(data[id]||[]),...movies].map(m=>[m.id,m])).values()];await write(name,data);});
  return {mode:'local',read,create,answers,addAnswers,sessions:createMemorySessions()};
}
export function selectStorage(env,{directory,version,fetcher=fetch}) {
  const url=env.SUPABASE_URL?.trim(),key=(env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY||'').trim();
  const mode=env.FLICKBIT_STORAGE?.trim()||((url||key||env.RENDER||env.NODE_ENV==='production')?'supabase':'local');
  if(mode==='local'){if(env.RENDER||env.NODE_ENV==='production')throw Error('Local storage is not allowed in production. Configure Supabase.');return createLocalStore({directory,version});}
  if(mode!=='supabase'||!url||!key)throw Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY for Supabase storage.');
  return createSupabaseStore({url,key,version,fetcher});
}
