import {test} from 'node:test';import assert from 'node:assert/strict';import {singaporeDate,generateDaily,validate,matchesRule,points,createTMDB} from './game.mjs';
const date='2026-12-08';
const bug={id:1,title:"A Bug's Life",original_title:"A Bug's Life",release_date:'1998-11-25',vote_count:8000,genre_ids:[16]};
const other={id:2,title:'Toy Story',release_date:'1995-11-22',vote_count:15000,genre_ids:[16]};
const rule={kind:'decade',g:16,y:1990};
const q=()=>({rule,answers:[{...bug}]});
test('Singapore midnight',()=>{assert.equal(singaporeDate(new Date('2026-12-07T15:59:59Z')),'2026-12-07');assert.equal(singaporeDate(new Date('2026-12-07T16:00:00Z')),'2026-12-08');});
test('punctuation, article and typo',async()=>{for(const answer of ['a bugs life','bugs life','A BUGS LIFE','a bgs life'])assert.equal((await validate(async()=>({results:[]}),q(),date,answer)).canonical,bug.title);});
test('valid uncached movie, cached on next attempt',async()=>{const question=q();const api=async p=>p==='/search/movie'?{results:[other]}:other;assert.equal((await validate(api,question,date,'Toy Story')).points,20);assert.equal(question.answers.length,2);assert.equal((await validate(()=>{throw Error('should use cache')},question,date,'Toy Story')).accepted,true);});
test('invalid movie, wrong director, future film, wrong sequel',async()=>{assert.equal((await validate(async()=>({results:[]}),q(),date,'A Bugs Life 2')).accepted,false);assert.equal(matchesRule({...bug,credits:{crew:[{id:5,job:'Writer'}]}},{kind:'director',id:5},date),false);assert.equal(matchesRule({...bug,release_date:'2027-01-01'},rule,date),false);assert.equal((await validate(async p=>p==='/search/movie'?{results:[{...other,genre_ids:[28]}]}:{...other,genre_ids:[28]},q(),date,'Toy Story')).accepted,false);});
test('API failure does not masquerade as an incorrect answer',async()=>{await assert.rejects(validate(async()=>{throw Error('offline')},q(),date,'Unknown'),/offline/);});
test('token is sent as bearer header',async()=>{let called=false;const api=createTMDB('test-token',async(u,o)=>{called=true;assert.equal(o.headers.Authorization,'Bearer test-token');assert.equal(u.searchParams.get('query'),'A Bug’s Life');return {ok:true,json:async()=>({results:[]})};});await api('/search/movie',{query:'A Bug’s Life'});assert.ok(called);});
// Simulate TMDB's filtered discovery responses, including the total count.
const genreIds=[28,12,16,35,80,18,14,27,9648,10749,878,53,10752];
function mockCatalog({themedCount=150,skipDecades=false}={}){
 const films=new Map();let counter=0;
 const api=async(path,p={})=>{
  if(path==='/discover/movie'){
   const from=p['primary_release_date.gte']||'1990-01-01',to=p['primary_release_date.lte']||date;
   const credit=Boolean(p.with_cast||p.with_companies);
   const total_results=credit?themedCount:skipDecades&&p.with_genres&&p['primary_release_date.gte']?15:800;
   const result=Array.from({length:Math.min(20,total_results)},(_,i)=>{
    const id=++counter,release_date=from<=to?from:to;
    const m={id,title:`Film ${id}`,release_date,vote_count:1200,genre_ids:p.with_genres?[Number(p.with_genres)]:genreIds,original_language:p.with_original_language||'en',credits:{cast:[{id:10,name:'Actor A'},{id:11,name:'Actor B'}]},production_companies:[{id:50,name:'Studio A'},{id:51,name:'Studio B'}]};films.set(id,m);return m;
   });return {results:result,total_results};
  }
  return films.get(Number(path.split('/').pop()));
 };return api;
}
test('broad daily generation: seven unique rounds, repeatable and previous day blocked',async()=>{
 const a=await generateDaily(mockCatalog(),date),b=await generateDaily(mockCatalog(),date);assert.deepEqual(a,b);
 assert.equal(a.questions.length,7);assert.equal(new Set(a.questions.map(q=>q.prompt)).size,7);
 assert.equal(a.questions.filter(q=>q.rule.kind==='period').length,2);assert.equal(a.questions.filter(q=>q.rule.kind==='genre').length,2);
 assert.equal(a.questions.filter(q=>['actor','studio'].includes(q.rule.kind)).length,1);
 assert.ok(a.questions.every(q=>!['year','director','genres'].includes(q.rule.kind)));
 const c=await generateDaily(mockCatalog(),'2026-12-09',a.questions);assert.equal(c.questions.length,7);assert.ok(c.questions.every(q=>!a.questions.some(p=>p.prompt===q.prompt)));
});
test('narrow catalog questions fall back to broad templates',async()=>{
 const a=await generateDaily(mockCatalog({themedCount:12,skipDecades:true}),date);
 assert.equal(a.questions.length,7);assert.ok(a.questions.every(q=>!['actor','studio','decade'].includes(q.rule.kind)));
});
test('decade bounds, genre membership, future and legacy rules',()=>{
 const m={...bug,release_date:'1980-01-01'};const r={kind:'period',y:1980};
 for(const d of ['1980-01-01','1981-01-01','1989-12-31'])assert.ok(matchesRule({...m,release_date:d},r,date));
 for(const d of ['1979-12-31','1990-01-01'])assert.equal(matchesRule({...m,release_date:d},r,date),false);
 assert.equal(matchesRule({...m,release_date:'2027-01-01'},{kind:'period',y:2020},date),false);
 assert.ok(matchesRule(m,{kind:'genre',g:16},date));assert.equal(matchesRule(m,{kind:'genre',g:27},date),false);
 assert.ok(matchesRule(m,{kind:'year',y:1980},date));
});
test('uncached niche answer accepted for broad decade and scored normally',async()=>{
 const obscure={id:98,title:'Rare Film',release_date:'1988-01-01',vote_count:12,genre_ids:[27]};
 const question={rule:{kind:'period',y:1980},answers:[]};
 const api=async p=>p==='/search/movie'?{results:[obscure]}:obscure;
 assert.deepEqual(await validate(api,question,date,'Rare Film'),{accepted:true,canonical:'Rare Film',corrected:false,points:100});
});

test('duplicate cached titles choose the highest-vote eligible movie',async()=>{
 const question={rule:{kind:'period',y:1990},answers:[
  {id:40,title:'The Thing',release_date:'1990-01-01',vote_count:12},
  {id:41,title:'The Thing',release_date:'1990-06-01',vote_count:9000},
  {id:42,title:'The Thing',release_date:'1982-06-01',vote_count:50000}
 ]};
 const result=await validate(()=>{throw Error('cache should be sufficient')},question,date,'The Thing');
 assert.deepEqual(result,{accepted:true,canonical:'The Thing',corrected:false,points:40});
});

test('duplicate live titles choose deterministically after filtering invalid remakes',async()=>{
 const exactLow={id:10,title:'Solaris',release_date:'2002-01-01',vote_count:20,genre_ids:[18]};
 const exactHigh={id:11,title:'Solaris',release_date:'2002-06-01',vote_count:800,genre_ids:[18]};
 const remake={id:12,title:'Solaris',release_date:'1972-01-01',vote_count:50000,genre_ids:[18]};
 const question={rule:{kind:'period',y:2000},answers:[]};
 const api=async path=>path==='/search/movie'?{results:[remake,exactLow,exactHigh]}:null;
 assert.deepEqual(await validate(api,question,date,'Solaris'),{accepted:true,canonical:'Solaris',corrected:false,points:60});
});

test('exact normalized title wins over a higher-vote fuzzy title',async()=>{
 const exact={id:21,title:'Alien',release_date:'1979-01-01',vote_count:100};
 const fuzzy={id:22,title:'Alie',release_date:'1979-01-01',vote_count:50000};
 const question={rule:{kind:'period',y:1970},answers:[]};
 const api=async path=>path==='/search/movie'?{results:[fuzzy,exact]}:null;
 assert.deepEqual(await validate(api,question,date,'Alien'),{accepted:true,canonical:'Alien',corrected:false,points:80});
});

test('equal vote-count duplicates use TMDB ID as the final tie-breaker',async()=>{
 const question={rule:{kind:'period',y:1990},answers:[
  {id:99,title:'Crash',release_date:'1996-01-01',vote_count:700},
  {id:98,title:'Crash',release_date:'1997-01-01',vote_count:700}
 ]};
 const result=await validate(()=>{throw Error('cache should be sufficient')},question,date,'Crash');
 assert.equal(result.points,60);
});

test('movies that break the question rule are rejected even with duplicate titles',async()=>{
 const wrongDecade={id:30,title:'Moon',release_date:'1980-01-01',vote_count:100000};
 const wrongGenre={id:31,title:'Moon',release_date:'1990-01-01',vote_count:100000,genre_ids:[28]};
 const question={rule:{kind:'genre',g:18},answers:[]};
 const api=async path=>path==='/search/movie'?{results:[wrongDecade,wrongGenre]}:null;
 assert.equal((await validate(api,question,date,'Moon')).accepted,false);
});

test('v3 API key uses query parameter instead of bearer header',async()=>{const key='0123456789abcdef0123456789abcdef';const api=createTMDB(key,async(u,o)=>{assert.equal(u.origin,'https://api.themoviedb.org');assert.equal(u.searchParams.get('api_key'),key);assert.equal(o.headers.Authorization,undefined);return {ok:true,json:async()=>({id:11})};});assert.equal((await api('/movie/11')).id,11);});
test('network errors do not expose credentials',async()=>{const key='0123456789abcdef0123456789abcdef';await assert.rejects(createTMDB(key,async u=>{throw Error(String(u));})('/movie/11'),e=>e.message.includes('Unable to connect')&&!e.message.includes(key));});

test("legacy releaseDecade rule remains valid",()=>{assert.ok(matchesRule({...bug,release_date:"1989-12-31"},{kind:"releaseDecade",y:1980},date));assert.equal(matchesRule(bug,{kind:"releaseDecade",y:1980},date),false);});

test('free seed changes questions without changing the release-date cutoff',async()=>{
 const a=await generateDaily(mockCatalog(),date,[],'free-seed-a');
 const b=await generateDaily(mockCatalog(),date,a.questions,'free-seed-b');
 assert.equal(a.date,date);assert.equal(b.date,date);assert.equal(b.questions.length,7);
 assert.equal(new Set(b.questions.map(q=>q.prompt)).size,7);
 assert.ok(b.questions.every(q=>!a.questions.some(p=>p.prompt===q.prompt)));
 assert.ok(b.questions.flatMap(q=>q.answers).every(m=>m.release_date<=date));
});
