import {generateDaily,validate} from './game.mjs';
export const yesterday=date=>new Date(Date.parse(date+'T00:00:00Z')-86400000).toISOString().slice(0,10);
export function createDailyService({store,api,version,legacyStore=null,generate=generateDaily,validateMovie=validate}) {
  const pending=new Map();
  async function read(date){const existing=await store.read(date);if(existing||!legacyStore)return existing;const legacy=await legacyStore.read(date);if(legacy?.date===date&&legacy.questionVersion===version&&legacy.questions?.length===7){const saved=await store.create(legacy);if(JSON.stringify(saved.questions)===JSON.stringify(legacy.questions)){for(const q of legacy.questions)await store.addAnswers(date,q.id,await legacyStore.answers(date,q.id));}return saved;}return null;}
  async function daily(date){if(pending.has(date))return pending.get(date);const task=(async()=>{const existing=await read(date);if(existing)return existing;const previous=await read(yesterday(date));const generated=await generate(api,date,previous?.questions||[]);return store.create({...generated,questionVersion:version});})();pending.set(date,task);try{return await task;}finally{pending.delete(date);}}
  async function answer(date,id,raw){const d=await read(date),original=d?.questions.find(q=>q.id===id);if(!original)return null;const q=structuredClone(original);q.answers=[...new Map([...q.answers,...await store.answers(date,id)].map(m=>[m.id,m])).values()];const before=new Set(q.answers.map(m=>m.id));const result=await validateMovie(api,q,date,raw);const added=q.answers.filter(m=>!before.has(m.id));if(added.length)await store.addAnswers(date,id,added);return result;}
  return {daily,answer};
}
