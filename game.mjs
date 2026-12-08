import { createHash } from 'node:crypto';
export const singaporeDate = (now = new Date()) => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
function randomFor(date) { let state=createHash('sha256').update(date).digest().readUInt32LE(0); return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;}; }
const genres=[[28,'action'],[12,'adventure'],[16,'animation'],[35,'comedy'],[80,'crime'],[18,'drama'],[14,'fantasy'],[27,'horror'],[9648,'mystery'],[10749,'romance'],[878,'science fiction'],[53,'thriller'],[10752,'war']];
const langs=[['ko','Korean'],['ja','Japanese'],['fr','French'],['es','Spanish'],['hi','Hindi'],['it','Italian'],['de','German'],['zh','Chinese'],['th','Thai'],['id','Indonesian']];
export function createTMDB(credential,fetcher=fetch){
 const token=String(credential||'').trim();
 return async(path,params={})=>{
  if(!token||token.startsWith('PASTE_'))throw new Error('Set TMDB_API_KEY or TMDB_READ_TOKEN in your .env file, then restart the server.');
  const url=new URL('https://api.themoviedb.org/3'+path);
  for(const [k,v] of Object.entries({language:'en-US',...params}))url.searchParams.set(k,String(v));
  const headers={accept:'application/json'};
  if(/^[a-f0-9]{32}$/i.test(token))url.searchParams.set('api_key',token);
  else headers.Authorization=`Bearer ${token}`;
  let r;
  try{r=await fetcher(url,{headers,signal:AbortSignal.timeout(8000)});}catch{throw new Error('Unable to connect to TMDB. Check your internet connection and try again.');}
  if(!r.ok)throw new Error(r.status===401?'TMDB rejected the API key or access token. Check your .env file.':`TMDB returned HTTP ${r.status}. Try again shortly.`);
  return r.json();
 };
}
const released=(m,date)=>!m.adult&&!m.video&&!!m.release_date&&m.release_date<=date&&!!m.title;
const range=(y,end=y)=>({'primary_release_date.gte':`${y}-01-01`,'primary_release_date.lte':`${end}-12-31`});
export function points(m){const n=m.vote_count||0;return n>=10000?20:n>=3000?40:n>=700?60:n>=100?80:100;}
const compact=m=>({id:m.id,title:m.title,original_title:m.original_title,vote_count:m.vote_count,release_date:m.release_date});
export async function generateDaily(api,date,previous=[]){
 const rand=randomFor(date),pick=a=>a[Math.floor(rand()*a.length)];
 const blocked=new Set(previous.map(q=>q.prompt)),used=new Set(),questions=[];
 const details=async id=>api(`/movie/${id}`,{append_to_response:'credits'});
 const discover=async filters=>api('/discover/movie',{include_adult:false,include_video:false,sort_by:'vote_count.desc','primary_release_date.lte':date,...filters});
 const seedPage=await discover({page:1+Math.floor(rand()*20),'vote_count.gte':500});
 const seeds=(seedPage.results||[]).filter(m=>released(m,date));
 if(!seeds.length)throw new Error('TMDB did not return any seed movies.');
 const source=await Promise.all(Array.from({length:5},()=>details(pick(seeds).id)));
 const people={actor:source.flatMap(m=>(m.credits?.cast||[]).slice(0,5)),director:source.flatMap(m=>(m.credits?.crew||[]).filter(c=>c.job==='Director')),studio:source.flatMap(m=>m.production_companies||[])};
 function candidate(kind){
  if(kind==='releaseDecade'){const y=pick([1970,1980,1990,2000,2010,2020]);return {category:'Release decade',prompt:`Name a movie released in the ${y}s.`,rule:{kind,y},filters:range(y,y+9)};}
  if(kind==='decade'){const [g,name]=pick(genres),y=pick([1970,1980,1990,2000,2010,2020]);return {category:'Genre & decade',prompt:`Name a movie in the ${name} genre released in the ${y}s.`,rule:{kind,g,y},filters:{...range(y,y+9),with_genres:g}};}
  if(kind==='language'){const [code,name]=pick(langs);return {category:'World cinema',prompt:`Name a movie originally in the ${name} language.`,rule:{kind,code},filters:{with_original_language:code}};}
  if(kind==='genres'){const [g,a]=pick(genres),[h,b]=pick(genres.filter(x=>x[0]!==g));return {category:'Mixed genres',prompt:`Name a movie classified as both ${a} and ${b}.`,rule:{kind,g,h},filters:{with_genres:`${g},${h}`}};}
  const p=pick(people[kind]);if(!p)return null;const id=p.id,name=p.name;
  return {category:{actor:'Actors',director:'Directors',studio:'Production companies'}[kind],prompt:`Name a movie ${kind==='actor'?'featuring':kind==='director'?'directed by':'produced by'} ${name}.`,rule:{kind,id},filters:{[{actor:'with_cast',director:'with_crew',studio:'with_companies'}[kind]]:id}};
 }
 for(const kind of ['actor','director','studio','releaseDecade','decade','language','genres']){
  let q=null;
  for(let attempt=0;attempt<12&&!q;attempt++){
   const c=candidate(attempt<6?kind:pick(['releaseDecade','decade','language','genres']));if(!c||used.has(c.prompt)||blocked.has(c.prompt))continue;
   c.filters['primary_release_date.lte']=[date,c.filters['primary_release_date.lte']||date].sort()[0];
   const r=await discover(c.filters);let movies=(r.results||[]).filter(m=>released(m,date));if(c.rule.kind==='director'){
    // with_crew includes jobs other than director. Verify each candidate's credits.
    const checked=await Promise.all(movies.slice(0,12).map(m=>details(m.id)));movies=checked.filter(m=>matchesRule(m,c.rule,date));
   }
   if(movies.length<5)continue;
   q={id:String(questions.length+1),category:c.category,prompt:c.prompt,rule:c.rule,answers:movies.map(compact)};
  }
  if(!q)throw new Error('Could not generate seven sufficiently broad questions. Please retry.');used.add(q.prompt);questions.push(q);
 }
 for(let i=questions.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[questions[i],questions[j]]=[questions[j],questions[i]];}
 return {date,questions};
}
export function matchesRule(m,r,date){if(!released(m,date))return false;const y=Number(m.release_date.slice(0,4)),gs=m.genres?.map(g=>g.id)||m.genre_ids||[];switch(r.kind){case 'releaseDecade':return y>=r.y&&y<r.y+10;case 'decade':return y>=r.y&&y<r.y+10&&gs.includes(r.g);case 'language':return m.original_language===r.code;case 'genres':return gs.includes(r.g)&&gs.includes(r.h);case 'actor':return !!m.credits?.cast?.some(c=>c.id===r.id);case 'director':return !!m.credits?.crew?.some(c=>c.id===r.id&&c.job==='Director');case 'studio':return !!m.production_companies?.some(c=>c.id===r.id);default:return false;}}
const norm=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/&/g,'and').replace(/[^\p{L}\p{N}]/gu,'');
const keys=s=>[...new Set([norm(s),norm(String(s||'').trim().replace(/^(the|a|an)\s+/i,''))].filter(Boolean))];
function editDistance(a,b){const d=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=0;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]!==b[j-1]?1:0));if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);}return d[a.length][b.length];}
const aliases=m=>[m.title,m.original_title,...(m.alternative_titles?.titles||[]).map(t=>t.title)].filter(Boolean);
function distance(raw,m){let best=Infinity;for(const a of keys(raw))for(const title of aliases(m))for(const b of keys(title)){if((a.match(/\d+/g)||[]).join()!==(b.match(/\d+/g)||[]).join())continue;const len=Math.min(a.length,b.length),d=editDistance(a,b);if(d<=(len<5?0:len<10?1:2)&&d/Math.max(a.length,b.length)<=.2)best=Math.min(best,d);}return best;}
const accepted=(raw,m)=>({accepted:true,canonical:m.title,corrected:raw!==m.title,points:points(m)});
export async function validate(api,q,date,raw){
 const exact=q.answers.filter(m=>distance(raw,m)===0);if(exact.length===1)return accepted(raw,exact[0]);
 // Live search is not restricted to the preloaded examples.
 const search=await api('/search/movie',{query:raw,include_adult:false});
 const found=(search.results||[]).filter(m=>released(m,date));
 const exactGlobal=found.filter(m=>distance(raw,m)===0);
 const all=[...new Map([...q.answers,...found].map(m=>[m.id,m])).values()];
 const ranked=all.map(m=>({m,d:distance(raw,m)})).filter(x=>Number.isFinite(x.d)).sort((a,b)=>a.d-b.d);
 const pool=exactGlobal.length?exactGlobal:ranked.filter(x=>x.d===ranked[0]?.d).map(x=>x.m);
 // If search found an alternative title, verify a few candidates' official aliases.
 const candidates=pool.length?pool:found.slice(0,4);
 const checked=await Promise.all(candidates.slice(0,8).map(async m=>{
  const cached=q.answers.find(x=>x.id===m.id);if(cached&&Number.isFinite(distance(raw,cached))){return cached;}
  const detail=await api(`/movie/${m.id}`,{append_to_response:'credits,alternative_titles'});
  if(Number.isFinite(distance(raw,detail))&&matchesRule(detail,q.rule,date))return compact(detail);
 return null;
 }));const valid=checked.filter(Boolean);
 if(valid.length===1){const existing=q.answers.find(m=>m.id===valid[0].id);if(!existing)q.answers.push(valid[0]);return accepted(raw,existing||valid[0]);}
 return {accepted:false,message:valid.length>1?'Ambiguous title — try another movie.':'Not recognised for this question — try again!'};
}
