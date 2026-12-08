// Compare-and-swap prevents concurrent submissions from awarding points twice.
export function createSessionRepository(call){
 const table='screening_sessions', eq=v=>'eq.'+v;
 const find=async filters=>(await call(table,{...filters,select:'*',limit:'1'}))[0]||null;
 const get=(player,id)=>find({player_hash:eq(player),id:eq(id)});
 const daily=(player,date)=>find({player_hash:eq(player),mode:'eq.daily',screening_date:eq(date)});
 const byRequest=(player,id)=>find({player_hash:eq(player),request_id:eq(id)});
 const latestFree=player=>find({player_hash:eq(player),mode:'eq.free',order:'created_at.desc,id.desc'});
 async function create(row){try{await call(table,{}, {method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify(row)});}catch(e){if(e.status!==409)throw e;}const saved=row.mode==='daily'?await daily(row.player_hash,row.screening_date):await byRequest(row.player_hash,row.request_id);if(!saved)throw Error('Screening not saved');return saved;}
 async function update(row,state){const saved=await call(table,{id:eq(row.id),player_hash:eq(row.player_hash),revision:eq(row.revision)},{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({revision:row.revision+1,state})});return saved[0]||null;}
 return {get,daily,byRequest,latestFree,create,update};
}
// Development only; production always uses PostgreSQL. No live daily stats depend on this store.
export function createMemorySessions(){const rows=new Map(),copy=x=>x?structuredClone(x):null;
 const find=fn=>copy([...rows.values()].find(fn));
 const get=async(p,id)=>find(r=>r.player_hash===p&&r.id===id);
 const daily=async(p,d)=>find(r=>r.player_hash===p&&r.mode==='daily'&&r.screening_date===d);
 const byRequest=async(p,id)=>find(r=>r.player_hash===p&&r.request_id===id);
 const latestFree=async p=>copy([...rows.values()].reverse().find(r=>r.player_hash===p&&r.mode==='free'));
 async function create(row){const old=[...rows.values()].find(r=>r.player_hash===row.player_hash&&(r.request_id===row.request_id||r.mode==='daily'&&row.mode==='daily'&&r.screening_date===row.screening_date));if(old)return copy(old);rows.set(row.id,copy(row));return copy(row);}
 async function update(row,state){const old=rows.get(row.id);if(!old||old.player_hash!==row.player_hash||old.revision!==row.revision)return null;const updated={...old,state:copy(state),revision:old.revision+1};rows.set(row.id,updated);return copy(updated);}
 return {get,daily,byRequest,latestFree,create,update};
}
