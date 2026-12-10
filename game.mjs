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
const compact=m=>({id:m.id,title:m.title,original_title:m.original_title,vote_count:m.vote_count,release_date:m.release_date,genre_ids:m.genre_ids,original_language:m.original_language,credits:m.credits,production_companies:m.production_companies});
export async function generateDaily(api,date,previous=[],seed=date){
 const rand=randomFor(seed),year=Number(date.slice(0,4));
 const shuffle=items=>{const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
 const blocked=new Set(previous.map(q=>q.prompt)),used=new Set(),questions=[];
 const discover=filters=>api('/discover/movie',{include_adult:false,include_video:false,sort_by:'vote_count.desc',...filters,'primary_release_date.lte':[date,filters['primary_release_date.lte']||date].sort()[0]});
 const decades=[1970,1980,1990,2000,2010,2020].filter(y=>y<=year);
 const pools={
  period:decades.map(y=>({category:'Release decade',prompt:`Name a movie released in the ${y}s.`,rule:{kind:'period',y},filters:range(y,y+9)})),
  genre:genres.map(([g,name])=>({category:'Genres',prompt:`Name ${name==='animation'?'an animated':/^[aeiou]/.test(name)?'an '+name:'a '+name} movie.`,rule:{kind:'genre',g},filters:{with_genres:g}})),
  language:langs.map(([code,name])=>({category:'World cinema',prompt:`Name a movie originally in the ${name} language.`,rule:{kind:'language',code},filters:{with_original_language:code}})),
  decade:decades.flatMap(y=>genres.map(([g,name])=>({category:'Genre & decade',prompt:`Name a movie in the ${name} genre released in the ${y}s.`,rule:{kind:'decade',g,y},filters:{...range(y,y+9),with_genres:g}})))
 };
 async function select(candidates,minResults=100){
  for(const c of shuffle(candidates)){
   if(used.has(c.prompt)||blocked.has(c.prompt))continue;
   const r=await discover(c.filters);
   // total_results is TMDB's reported catalog size, not just the 20 cached examples.
   if(!Number.isFinite(r.total_results)||r.total_results<minResults)continue;
   const creditRule=['actor','studio'].includes(c.rule.kind);
   const movies=(r.results||[]).filter(m=>creditRule?released(m,date):matchesRule(m,c.rule,date));
   if(movies.length<10)continue;
   const q={id:String(questions.length+1),category:c.category,prompt:c.prompt,rule:c.rule,answers:movies.map(compact)};
   used.add(q.prompt);questions.push(q);return true;
  }
  return false;
 }
 const broad=[...pools.period,...pools.genre,...pools.language];
 // Six broadly answerable rounds: no individual years or obscure directors.
 for(const kind of ['period','genre','period','genre','language','decade']){
  if(!await select(pools[kind])&&!await select(broad))throw new Error('Could not find enough broad TMDB questions. Please retry.');
 }
 // A single optional actor/studio round. Use popular seed films, and reject small filmographies.
 // If nothing qualifies, use another broad question instead.
 const seedPage=await discover({page:1+Math.floor(rand()*5),'vote_count.gte':1000});
 const seeds=shuffle((seedPage.results||[]).filter(m=>released(m,date))).slice(0,3);
 const sources=await Promise.all(seeds.map(m=>api(`/movie/${m.id}`,{append_to_response:'credits'})));
 const cast=sources.flatMap(m=>(m.credits?.cast||[]).slice(0,4));
 const studios=sources.flatMap(m=>m.production_companies||[]);
 const people=[...new Map(cast.map(p=>[p.id,p])).values()].filter(p=>p.id&&p.name);
 const companies=[...new Map(studios.map(p=>[p.id,p])).values()].filter(p=>p.id&&p.name);
 const themed=[...people.map(p=>({category:'Actors',prompt:`Name a movie featuring ${p.name}.`,rule:{kind:'actor',id:p.id},filters:{with_cast:p.id}})),...companies.map(p=>({category:'Production companies',prompt:`Name a movie produced by ${p.name}.`,rule:{kind:'studio',id:p.id},filters:{with_companies:p.id}}))];
 if(!await select(themed,50)&&!await select(broad))throw new Error('Could not find a seventh broad TMDB question. Please retry.');
 return {date,questions:shuffle(questions)};
}
export function matchesRule(m,r,date){if(!released(m,date))return false;const y=Number(m.release_date.slice(0,4)),gs=m.genres?.map(g=>g.id)||m.genre_ids||[];switch(r.kind){case 'year':return y===r.y;case 'releaseDecade':case 'period':return y>=r.y&&y<r.y+10;case 'genre':return gs.includes(r.g);case 'decade':return y>=r.y&&y<r.y+10&&gs.includes(r.g);case 'language':return m.original_language===r.code;case 'genres':return gs.includes(r.g)&&gs.includes(r.h);case 'actor':return !!m.credits?.cast?.some(c=>c.id===r.id);case 'director':return !!m.credits?.crew?.some(c=>c.id===r.id&&c.job==='Director');case 'studio':return !!m.production_companies?.some(c=>c.id===r.id);default:return false;}}
const norm=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/&/g,'and').replace(/[^\p{L}\p{N}]/gu,'');
const keys=s=>[...new Set([norm(s),norm(String(s||'').trim().replace(/^(the|a|an)\s+/i,''))].filter(Boolean))];
function editDistance(a,b){const d=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=0;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]!==b[j-1]?1:0));if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);}return d[a.length][b.length];}
const aliases=m=>[m.title,m.original_title,...(m.alternative_titles?.titles||[]).map(t=>t.title)].filter(Boolean);
function distance(raw,m){let best=Infinity;for(const a of keys(raw))for(const title of aliases(m))for(const b of keys(title)){if((a.match(/\d+/g)||[]).join()!==(b.match(/\d+/g)||[]).join())continue;const len=Math.min(a.length,b.length),d=editDistance(a,b);if(d<=(len<5?0:len<10?1:2)&&d/Math.max(a.length,b.length)<=.2)best=Math.min(best,d);}return best;}
const accepted=(raw,m)=>({accepted:true,canonical:m.title,corrected:raw!==m.title,points:points(m)});
export async function validate(api,q,date,raw){
 const rank=(a,b)=>a.d-b.d||Number(b.m.vote_count||0)-Number(a.m.vote_count||0)||Number(a.m.id)-Number(b.m.id);
 const cached=q.answers.map(m=>({m,d:distance(raw,m)})).filter(x=>Number.isFinite(x.d));
 const cachedEligible=cached.filter(x=>matchesRule(x.m,q.rule,date));
 // Cached duplicates are ranked with the same comparator used for live results.
 // A proven cached match can avoid a redundant search without favouring its
 // insertion order.
 if(cachedEligible.length)return accepted(raw,cachedEligible.sort(rank)[0].m);
 // Live search is not restricted to the preloaded examples.
 const search=await api('/search/movie',{query:raw,include_adult:false});
 const found=(search.results||[]).filter(m=>released(m,date));
 const all=[...new Map([...q.answers,...found].map(m=>[m.id,m])).values()];
 const candidates=all.map(m=>({m,d:distance(raw,m)})).filter(x=>Number.isFinite(x.d));
 const checked=await Promise.all(candidates.map(async ({m,d})=>{
  let candidate=m;
  // Older caches and search results may not contain the fields needed to prove
  // actor, studio, genre, or language eligibility. Hydrate those candidates.
  if(!matchesRule(candidate,q.rule,date)){
   candidate=await api(`/movie/${m.id}`,{append_to_response:'credits,alternative_titles'});
  }
  if(!candidate)return null;
  const finalDistance=distance(raw,candidate);
  if(Number.isFinite(finalDistance)&&matchesRule(candidate,q.rule,date))return {m:compact(candidate),d:finalDistance};
  return null;
 }));
 const valid=checked.filter(Boolean).sort(rank);
 if(valid.length){const best=valid[0].m;const existing=q.answers.find(m=>m.id===best.id);if(!existing)q.answers.push(best);return accepted(raw,existing||best);}
 return {accepted:false,message:'Not recognised for this question — try again!'};
}
