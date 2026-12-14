import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newModel,markNA} from '../js/core.mjs';
import {draft,readModel,validateFrame,frameKey,checkSource,refFor,suggestSubroles,liveSession} from '../js/snapshot.mjs';
import {analyze,analyzeLive} from '../js/snapshot-analysis.mjs';
import {ctx,fixture,sw,rating,add} from './snapshot-fixture.mjs';
const run=({f,m},options={},focus='p1',band='diamond')=>analyze(f,m,ctx,band,focus,options);
const get=(r,t,id)=>r.directions[t].plans.find(p=>p.id===id);
const orig='a'.repeat(64);
const board=()=>({recordType:'scoreboard',teamAssignmentBasis:null,quality:{warnings:[],errors:[]},players:fixture().f.slots.map(p=>({
  team:p.team,name:p.name,heroUse:{heroes:[{heroId:p.heroId,role:null}],coverage:'listed',hiddenCount:0}}))});
test('21 · la fila individual no produce un scoreboard',()=>assert.throws(()=>draft({recordType:'history'},orig)));
test('21 · cobertura parcial, héroes múltiples o sin resolver quedan pendientes',()=>{
  const b=board();b.players[0].heroUse.hiddenCount=2;b.players[1].heroUse.heroes.push({heroId:'hero.hela'});
  b.players[2].heroUse.coverage='unresolved';b.players[3].heroUse.coverage='partial';
  const f=draft(b,orig);assert.equal(f.slots.filter(x=>x.heroId).length,8);
  assert(f.slots.every(p=>!p.team&&!p.subroleId));assert.equal(f.mode,'draft');assert.throws(()=>validateFrame(f,ctx));
});
test('21 · solo se precargan equipos confirmados sin conflicto',()=>{
  const b=board();b.teamAssignmentBasis='export_order_user_confirmed';assert.equal(draft(b,orig).slots[6].team,'B');
  b.quality.warnings.push('team_score_vs_delta_conflict');assert(!draft(b,orig).slots[6].team);
});
test('21 · quedan vinculados a la variante y a la identidad de jugador',async()=>{
  const b=board(),f=draft(b,orig);checkSource(f,b,orig);
  assert.throws(()=>checkSource(f,b,'c'.repeat(64)));
  f.slots[0].name='otro';assert.throws(()=>checkSource(f,b,orig));
  assert.notEqual(await refFor({signature:'a'}),await refFor({signature:'b'}));
});
test('21 · sin referencia temporal no se confirma',()=>{
  const {f}=fixture();f.mode='confirmed';f.moment=' ';assert.throws(()=>validateFrame(f,ctx));
});
for(const [label,fn] of [
  ['11 plazas',f=>f.slots.pop()],['7 contra 5',f=>f.slots[0].team='B'],['sin equipo',f=>f.slots[2].team=null],
  ['identidad duplicada',f=>f.slots[1].id='p1'],['héroe repetido',f=>f.slots[0].heroId='hero.storm'],
  ['héroe desconocido',f=>f.slots[0].heroId='hero.nadie'],['rol incompatible',f=>f.slots[0].role='strategist'],
  ['parche incompatible',f=>f.patchId='p9'],['subrol ajeno',f=>f.slots[0].subroleId='subrole.main-tank'],
  ['bloqueado en juego',f=>f.bans=['hero.hela']],['dato extra',f=>f.result='winner']
])test('21 · rechaza '+label,()=>{const {f}=fixture();fn(f);assert.throws(()=>validateFrame(f,ctx));});
test('21 · espejos y formaciones diferentes de 2/2/2 permitidos',()=>{
  const {f}=fixture();f.slots[6].heroId='hero.hela';f.slots[6].subroleId=null;validateFrame(f,ctx);
});
test('21 · no confunde las tres categorías de Deadpool',()=>{
  const x=fixture();const p=x.f.slots[0];Object.assign(p,{heroId:'hero.deadpool',role:'strategist',subroleId:null});
  add(x.m,'deadpool','off-tank');add(x.m,'deadpool','flex-support');
  const s=suggestSubroles(x.f,x.m,ctx);assert.equal(s.slots[0].subroleId,'subrole.flex-support');
  assert.equal(p.subroleId,null);p.subroleId='subrole.off-tank';assert.throws(()=>run(x));
});
test('21 · no elige por tier entre varias interpretaciones',()=>{
  const x=fixture();x.f.slots[0].subroleId=null;add(x.m,'hela','off-dps',[],'S');
  assert.equal(suggestSubroles(x.f,x.m,ctx).slots[0].subroleId,null);
  assert.equal(run(x).focus.status,'unresolved');assert.equal(run(x).suggestions.length,0);
});
test('21 · entradas v0.8 migradas en copia, backup y modelo local',()=>{
  const x=fixture();x.m.schemaVersion='0.8.0';for(const a of x.m.assignments)delete a.mechanicRatings;
  const s=readModel({kind:'tier-builder-backup',model:x.m},ctx);assert.equal(s.schemaVersion,'0.9.0');assert.equal(x.m.schemaVersion,'0.8.0');
  assert.equal(readModel({model:s,compositions:[]},ctx).assignments.length,13);
});
test('21 · descarta paquetes y datos incompatibles',()=>{
  const x=fixture();assert.throws(()=>run(x,{},'p1','other'));assert.throws(()=>run(x,{},'p89'));
  const c=structuredClone(ctx);c.fit.signals['exploit.quick-conversion']=['cap.poke','cap.poke'];
  assert.throws(()=>readModel(x.m,c));x.a[0].ratings['cap.poke'].score=6;assert.throws(()=>run(x));
});
test('21 · exclusión N/A local respeta la selección observada',()=>{
  const x=fixture();const a=x.a[0];a.locked=false;delete a.lockedAt;markNA(x.m,a.heroId,a.subroleId,ctx.roster,ctx.taxonomy);
  const r=run(x);assert.equal(r.focus.status,'excluded');assert.equal(r.suggestions.length,0);assert.equal(r.focus.heroId,'hero.hela');
});
test('21 · sin valoraciones no hay planes, debilidades ni sugerencias',()=>{
  const x=fixture();x.m=newModel();const r=run(x);assert(r.insufficient);
  assert(r.baseline.directions.A.plans.every(p=>p.state==='insufficient'));assert.deepEqual(r.suggestions,[]);
  assert(r.baseline.directions.B.duels.every(d=>d.state==='unknown'));
});
test('21 · 36 cruces por sentido, exposición explícita y asimetría',()=>{
  const x=fixture(),r=run(x).baseline;
  assert.equal(r.directions.A.duels.length,36);assert.equal(r.directions.B.duels.length,36);
  assert.equal(r.directions.A.duels.find(d=>d.hits.length).to,'p10');assert.equal(r.directions.B.duels.find(d=>d.hits.length).to,'p1');
  assert.equal(get(r,'B','dive').state,'supported');assert.equal(get(r,'A','dive').state,'insufficient');
  delete x.a[0].vulnerabilities['vul.dive'];assert(run(x).baseline.directions.B.duels.every(d=>!d.hits.length));
});
test('21 · respuesta específica, curar no acredita respuesta ante dive',()=>{
  const x=fixture(),r=run(x).baseline;assert.equal(get(r,'B','dive').contest,'no-strong-signal');
  assert.equal(get(r,'B','poke').response.state,'supported');delete x.a[1].ratings['cap.peel'];
  assert.equal(get(run(x).baseline,'B','dive').contest,'undetermined');
});
test('21 · una única plaza no cuenta tres veces en una función',()=>{
  const x=fixture();x.a[0].ratings['cap.burst']=rating(5);
  const job=run(x).baseline.teams.A.functions.find(j=>j.id==='conversion');
  assert.equal(job.providers.length,1);assert.equal(job.providers[0].hits.length,2);
});
test('21 · la dependencia excluye al propio solicitante y avisa contención',()=>{
  const x=fixture();x.a[4].ratings['cap.peel']=rating(5);x.a[4].dependencies['dep.ultimate-cycle']='present';
  const team=run(x).baseline.teams.A;
  assert.equal(team.shared[0].claimants.length,2);assert.equal(team.demands.find(d=>d.who==='p5'&&d.id==='dep.peel').providers.length,0);
  assert.equal(team.demands.find(d=>d.id==='dep.ultimate-cycle').state,'external');
});
test('21 · alteración de un perfil cambia el plan aun con idénticos id y revisión',()=>{
  const x=fixture(),r=run(x);x.a[7].ratings['cap.backline-access']=rating(3);const r2=run(x);
  assert.equal(r.provenance.revision,r2.provenance.revision);assert.notEqual(get(r.baseline,'B','dive').state,get(r2.baseline,'B','dive').state);
});
test('21 · simular recalcula ambos sentidos sin sobrescribir la foto ni perfiles',async()=>{
  const x=fixture(),before=structuredClone(x);const r=run(x,{selected:sw});
  assert.equal(r.simulation.pick.verdict,'consider');assert.equal(r.suggestions[0].heroId,sw.heroId);
  assert.equal(get(r.simulation.after,'B','dive').contest,'contested');
  assert.equal(get(r.simulation.after,'A','counter').state,'supported');
  assert.equal(get(r.baseline,'A','counter').state,'insufficient');
  assert.equal(r.simulation.frame.mode,'scenario');assert.deepEqual(x,before);
  assert.notEqual(await frameKey(x.f),await frameKey(r.simulation.frame));
});
test('21 · no se inventa una corrección al desaparecer una casilla',()=>{
  const x=fixture();delete x.candidate.vulnerabilities['vul.dive'];
  const p=run(x,{selected:sw}).simulation.pick;assert(!p.gains.some(g=>g.kind==='risk'));assert.equal(p.verdict,'explore');
});
test('21 · pérdida de una fuente única exige compensación',()=>{
  const x=fixture();x.candidate.ratings['cap.poke']=rating(2);
  const p=run(x,{selected:sw}).simulation.pick;assert.equal(p.verdict,'tradeoff');assert(p.costs.some(s=>s.includes('Poke')));
});
test('21 · perfiles abiertos son provisionales al completar una cadena',()=>{
  const x=fixture();x.a[6].locked=false;delete x.a[6].lockedAt;
  const r=run(x);assert.equal(get(r.baseline,'B','dive').state,'provisional');assert.equal(r.suggestions[0].verdict,'explore');
});
test('21 · no utiliza la valoración de un subrol distinto',()=>{
  const x=fixture();const a=add(x.m,'hela','flex-dps',['peel']);a.mechanicRatings={'effective-ttk':rating(5)};
  x.a[0].mechanicRatings={'conversion-reliability':rating(5)};
  const r=run(x);assert(!r.focus.fits.some(f=>f.id==='exploit.quick-conversion'));
  assert(!r.suggestions.some(p=>p.heroId==='hero.hela'));assert(r.candidates.some(p=>p.kind==='subrole'));
  assert.equal(get(r.baseline,'B','dive').response.state,'below');
});
test('21 · cambiar banda modifica la prioridad sin mover tiers',()=>{
  const x=fixture();const a=run(x,{selected:sw});const b=run(x,{selected:sw},'p1','celestial-plus');
  assert.notEqual(a.simulation.pick.fit.id,b.simulation.pick.fit.id);
  assert.equal(a.simulation.pick.tier,b.simulation.pick.tier);assert.deepEqual(a.baseline.directions,b.baseline.directions);
});
test('21 · respeta bans, pool, elegibilidad, duplicados, mismo rol y selección',()=>{
  const x=fixture();x.f.bans=[sw.heroId];assert(!run(x).candidates.some(p=>p.heroId===sw.heroId));assert.throws(()=>run(x,{selected:sw}));
  x.f.bans=[];assert.equal(run(x,{pool:[]}).candidates.length,0);
  assert(!run(x).candidates.some(p=>p.heroId==='hero.storm'||p.heroId==='hero.venom'));
  assert(run(x,{sameRole:false}).candidates.some(p=>p.heroId==='hero.venom'));
  assert.equal(run(x,{pool:[sw.heroId]}).candidates.length,1);
});
test('21 · lado B también se puede enfocar',()=>assert.equal(run(fixture(),{},'p10').focus.team,'B'));
test('21 · sin datos rivales no propone cambios de matchup',()=>{
  const x=fixture();x.f.slots.slice(6).forEach(p=>p.subroleId=null);const r=run(x);
  assert.equal(r.suggestions.length,0);assert.match(r.insufficient,/contrario/);
});
test('21 · plan de banda no es prueba ni victoria',()=>{
  const r=run(fixture());assert(!/winRate|winProbability|winChance/.test(JSON.stringify(r)));
  assert.equal(r.provenance.rules,'2.1.0-hypothesis.1');
});
const event=(sequence=1,capturedAt=1000)=>({type:'snapshot',matchId:'m',sequence,capturedAt,
  frame:{...fixture().f,mode:'live',matchId:'m'}});
test('21 · el análisis ordinario no acepta una captura live sin vigencia',()=>{
  assert.throws(()=>analyze(event().frame,fixture().m,ctx,'diamond','p1'));
});
test('21 · refresco, cambio de selección, caducidad y fin',()=>{
  const session=liveSession('m',ctx,{ttlMs:100}),{m}=fixture();
  assert.equal(session.read(1000).status,'waiting');const e=event();session.accept(e,1000);
  e.frame.slots[0].heroId='hero.namor';assert.equal(session.read(1001).frame.slots[0].heroId,'hero.hela');
  const next=event(2,1010);Object.assign(next.frame.slots[0],sw);session.accept(next,1010);
  assert.equal(analyzeLive(session,1015,m,ctx,'diamond','p1').analysis.focus.heroId,sw.heroId);
  assert.equal(analyzeLive(session,1110,m,ctx,'diamond','p1').analysis,null);
  session.accept({type:'end',matchId:'m',sequence:3},1112);
  assert.equal(session.accept(event(4,1120),1121).status,'ended');
});
test('21 · repetido, atrasado, otra cuenta de partida y conflicto',()=>{
  const s=liveSession('m',ctx);s.accept(event(2),1000);
  assert.equal(s.accept(event(2),1001).expiresAt,11000);
  assert.equal(s.accept(event(1),1002).sequence,2);
  assert.equal(s.accept({...event(3),matchId:'n'},1010).sequence,2);
  assert.equal(s.accept(event(2,1002),1010).status,'conflict');assert(!s.read(1010).frame);
});
test('21 · una foto nueva incompleta invalida el consejo anterior',()=>{
  const s=liveSession('m',ctx);s.accept(event(),1000);
  const e=event(2,1010);e.frame.slots.pop();assert.equal(s.accept(e,1010).status,'invalid');assert(!s.read(1010).frame);
  assert.equal(s.accept(event(3,3000),1100).status,'invalid');
  const noPatch=event(4);noPatch.frame.patchId=null;assert.equal(s.accept(noPatch,1200).status,'invalid');
});
test('21 · conexiones de navegación y catálogo de ancho completo',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  assert.match(read('clasico.html'),/snapshot\.html/);assert.match(read('match-history.html'),/snapshot\.html/);
  assert.match(read('js/match-history-ui.mjs'),/refFor\(v\)/);
  assert.match(read('css/m19-context.css'),/grid-column:1 \/ -1/);
  const html=read('snapshot.html'), ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const name of ['snapshot-ui','snapshot-view'])for(const m of read('js/'+name+'.mjs').matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(m[1]),m[1]);
});
