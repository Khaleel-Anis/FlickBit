import {randomUUID} from 'node:crypto';
import {generateDaily,validate} from './game.mjs';
export const ROUND_MS=25000;
export class ScreeningError extends Error {constructor(status,message){super(message);this.status=status;}}
const titleKey=s=>s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]/gu,'');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUUID=v=>typeof v==='string'&&uuid.test(v);
const publicQuestion=({id,category,prompt})=>({id,category,prompt});
export function createScreeningService({repo,dailyService,api,today,now=Date.now,generate=generateDaily,validateMovie=validate}){
 const starts=new Map();
 function view(row,message='') {const s=row.state;return {id:row.id,mode:row.mode,date:row.screening_date,revision:row.revision,phase:s.phase,index:s.index,questions:s.questions.map(publicQuestion),results:s.results,score:s.results.reduce((a,r)=>a+r.points,0),remainingMs:s.phase==='round'?Math.max(0,s.deadline-now()):0,suggestion:s.suggestion?{raw:s.suggestion.raw,canonical:s.suggestion.match.canonical}:null,message};}
 async function save(row,state,message=''){const saved=await repo.update(row,state);if(saved)return view(saved,message);const current=await repo.get(row.player_hash,row.id);if(!current)throw new ScreeningError(404,'Screening not found.');return view(current,'Screening updated.');}
 function finish(s,raw,reason,match={}){const q=s.questions[s.index];s.results.push({category:q.category,raw,reason,points:match.points||0,canonical:match.canonical||'',corrected:!!match.corrected});s.phase=s.results.length===7?'complete':'between';s.deadline=null;s.suggestion=null;return s;}
 async function start(player,mode,requestId){if(!['daily','free'].includes(mode)||!isUUID(requestId))throw new ScreeningError(400,'Invalid screening request.');const date=today();const prior=mode==='daily'?await repo.daily(player,date):await repo.byRequest(player,requestId);if(prior){if(prior.mode!==mode)throw new ScreeningError(409,'Request already used.');return view(prior);}
  if(starts.has(player))throw new ScreeningError(429,'A screening is already being prepared. Try again.');starts.set(player,true);
  try{let challenge;if(mode==='daily')challenge=await dailyService.daily(date);else{const previous=await repo.latestFree(player);if(previous&&now()-Date.parse(previous.created_at)<3000)throw new ScreeningError(429,'Please wait a moment before starting another screening.');const seed=randomUUID();challenge=await generate(api,date,previous?.state.questions||[],seed);
    const signature=q=>q.map(x=>x.prompt).sort().join('\n');if(previous&&signature(challenge.questions)===signature(previous.state.questions))throw new ScreeningError(503,'Could not prepare a fresh screening. Please retry.');}
   if(challenge.questions?.length!==7||new Set(challenge.questions.map(q=>q.prompt)).size!==7)throw Error('Invalid screening');
   const questions=mode==='daily'?challenge.questions.map(publicQuestion):challenge.questions;
   const row={id:randomUUID(),player_hash:player,mode,screening_date:date,request_id:requestId,revision:0,created_at:new Date(now()).toISOString(),state:{questions,index:0,results:[],phase:'round',deadline:now()+ROUND_MS,suggestion:null}};
   return view(await repo.create(row));
  }finally{starts.delete(player);}}
 async function action(player,id,b){if(!isUUID(id)||!b||!['answer','skip','timeout','next','status'].includes(b.action))throw new ScreeningError(400,'Invalid action.');const row=await repo.get(player,id);if(!row)throw new ScreeningError(404,'Screening not found.');const s=structuredClone(row.state);if(b.action==='status')return view(row);if(b.revision!==row.revision||b.index!==s.index)return view(row,'Screening updated.');if(s.phase==='complete')return view(row);
  if(s.phase==='between'){if(b.action!=='next')return view(row);s.index=s.results.length;s.phase='round';s.deadline=now()+ROUND_MS;return save(row,s);}
  if(now()>=s.deadline)return save(row,finish(s,'','Time is up'));
  if(b.action==='skip')return save(row,finish(s,'','Skipped'));
  if(b.action!=='answer')return view(row);
  const raw=typeof b.answer==='string'?b.answer.trim():'';if(!raw||raw.length>100)throw new ScreeningError(400,'Invalid answer.');
  let match;const pending=s.suggestion;if(pending&&raw===pending.match.canonical){match=pending.match;return save(row,finish(s,pending.raw,'',match));}
  s.suggestion=null;const q=s.questions[s.index];match=row.mode==='daily'?await dailyService.answer(row.screening_date,q.id,raw):await validateMovie(api,q,row.screening_date,raw);
  if(now()>=s.deadline)return save(row,finish(s,'','Time is up'));
  if(!match?.accepted)return save(row,s,match?.message||'Not recognised for this question — try again!');
  if(match.corrected&&match.canonical&&titleKey(raw)!==titleKey(match.canonical)){s.suggestion={raw,match};return save(row,s);}
  return save(row,finish(s,raw,'',match));
 }
 return {start,action};
}
