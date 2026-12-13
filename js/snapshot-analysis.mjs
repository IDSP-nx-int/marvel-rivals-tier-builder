/** M2.1 · Motor puro. Regla de decisión versionada. Sin DOM, persistencia ni consultas. */
import {CHAINS, FUNCTIONAL_JOBS, TIERS, eligibility, compatible} from './core.mjs';
import {rankedExploits} from './exploit-tier.mjs';
import {evaluateContextFit, FIT_LEVELS} from './exploit-fit.mjs';
import {analyzeBandV16} from './rank-band-v16.mjs';
import {readModel, changePick, validateFrame, TEAMS, other, RULE_VERSION} from './snapshot.mjs';

// Cada alternativa es un indicio de respuesta. Ninguna certifica que el kit neutralice al rival.
export const PLANS = [
  {id:'dive',name:'Dive / Backline Collapse',answer:['anti-dive','peel','crowd-control'],flags:['dive'],
    attack:'Coordinen la entrada y el remate sobre la misma línea de apoyo.',defend:'Reserva protección para el primer objetivo y control para la entrada.'},
  {id:'brawl',name:'Brawl / Objective Control',answer:['displacement','space-control','sustained-pressure'],flags:[],
    attack:'Mantengan el espacio del objetivo dentro del alcance de la curación.',defend:'Disputa el acceso y busca separar al frente de su apoyo.'},
  {id:'poke',name:'Poke / Siege',answer:['mitigation','healing','engage'],flags:['poke'],
    attack:'Abre una línea de presión y reserva el remate para cuando se gaste la protección.',defend:'Reduce el tiempo expuesto y coordina el cruce con protección.'},
  {id:'counter',name:'Counter-Engage',answer:['poke','off-angle-pressure','mobility-reset'],flags:[],
    attack:'Espera la entrada enemiga antes de comprometer la respuesta y el remate.',defend:'Presiona desde otro ángulo y conserva una salida antes de entrar.'},
  {id:'pick',name:'Pick / Displacement',answer:['peel','mobility-reset','mitigation'],flags:['displacement','cc'],
    attack:'Aísla a un rival y enlaza control con remate.',defend:'Evita aislarte y reserva movilidad o rescate para después del control.'}
];
const TARGETS=[
  ['poke','poke'],['backline-access','dive'],['crowd-control','cc'],['displacement','displacement'],
  ['peel','sustain-peel'],['healing','sustain-peel']
];
const SUPPLY={healing:['healing'],peel:['peel','anti-dive','mitigation'],space:['space-control'],
  setup:['engage','crowd-control','displacement','utility'],'specific-synergy':[],'ultimate-cycle':[]};
const known = (a,id) => a?.ratings?.[id]?.state==='rated';
const strong = (a,id) => known(a,id) && a.ratings[id].score>=4;
const caps=ids=>ids.map(id=>'cap.'+id);
const unique=a=>[...new Set(a)];
const where=(a,b)=>a.filter(x=>!b.includes(x));
const byId=(items,id)=>items.find(x=>x.id===id);
const assert=(b,m)=>{if(!b)throw Error(m);};

function profileFor(s,env){
  const {ctx,model,ranked,band}=env;
  const profile=env.index.get(s.heroId+'|'+s.subroleId)??null;
  const excluded=s.subroleId && eligibility(model,s.heroId,s.subroleId)==='ineligible';
  const status=!s.subroleId?'unresolved':excluded?'excluded':!profile?'unrated':profile.locked?'locked':'provisional';
  const fits=[];
  if(profile)for(const ex of ranked){
    const fit=evaluateContextFit(profile,ex,band,ctx.fit);
    if(fit)fits.push({...fit,id:ex.id,label:ex.label,priority:ex.tier,why:ex.why});
  }
  const strengths=Object.keys(profile?.ratings||{}).filter(c=>strong(profile,c)).sort();
  const flags=k=>Object.keys(profile?.[k]||{}).filter(id=>profile[k][id]==='present').sort();
  const sub=byId(ctx.taxonomy.subroles,s.subroleId),h=byId(ctx.roster.heroes,s.heroId);
  return {...s,hero:h.name,category:s.role??sub?.category??(h.categories.length===1?h.categories[0]:null),
    subrole:sub?.label??null,status,profile,strengths,fits,risks:flags('vulnerabilities'),needs:flags('dependencies'),
    coreReady:!!profile&&sub.coreCapabilities.every(c=>known(profile,c)),
    band:profile?analyzeBandV16(model,s.heroId,s.subroleId,ctx.bands,band.id):null};
}

// Un solo resultado por plaza y función aunque un perfil aporte varias capacidades.
function coverage(players,ids){
  const providers=[],unknown=[];
  for(const p of players){
    const hits=ids.filter(id=>strong(p.profile,id));
    if(hits.length)providers.push({id:p.id,hero:p.hero,locked:p.status==='locked',hits:hits.map(id=>({id,score:p.profile.ratings[id].score}))});
    else if(ids.some(id=>!known(p.profile,id)))unknown.push(p.id);
  }
  const state=providers.some(x=>x.locked)?'supported':providers.length?'provisional':unknown.length?'unknown':'below';
  return {state,providers,unknown};
}
function teamSummary(players){
  const functions=Object.entries(FUNCTIONAL_JOBS).map(([id,req])=>({id,...coverage(players,req)}));
  const demands=[];
  for(const p of players)for(const id of p.needs){
    const signals=caps(SUPPLY[id.slice(4)]||[]);
    const supply=signals.length?coverage(players.filter(q=>q.id!==p.id),signals):{state:'external',providers:[],unknown:[]};
    demands.push({id,who:p.id,hero:p.hero,...supply});
  }
  const shared=unique(demands.map(d=>d.id)).map(id=>{
    const claims=demands.filter(d=>d.id===id);
    return {id,claimants:claims.map(c=>c.who),suppliers:unique(claims.flatMap(c=>c.providers.map(p=>p.id)))};
  }).filter(d=>d.claimants.length>1);
  return {players,functions,demands,shared,profiles:players.filter(p=>p.profile).length,
    locked:players.filter(p=>p.status==='locked').length,complete:players.filter(p=>p.coreReady).length};
}
function direction(off,def){
  const duels=[];
  for(const p of off.players)for(const q of def.players){
    const hits=TARGETS.filter(([cap,vul])=>p.strengths.includes('cap.'+cap)&&q.risks.includes('vul.'+vul))
      .map(([cap,vul])=>({cap:'cap.'+cap,vul:'vul.'+vul,score:p.profile.ratings['cap.'+cap].score}));
    duels.push({from:p.id,to:q.id,hits,state:!hits.length?'unknown':p.profile.locked&&q.profile.locked?'supported':'provisional'});
  }
  const plans=PLANS.map(rule=>{
    const steps=CHAINS[rule.name].map(cap=>({cap,...coverage(off.players,[cap])}));
    const missing=steps.filter(x=>!x.providers.length).map(x=>x.cap);
    const response=coverage(def.players,caps(rule.answer));
    const targets=def.players.filter(q=>rule.flags.some(k=>q.risks.includes('vul.'+k))).map(q=>q.id);
    const state=missing.length?'insufficient':steps.every(s=>s.state==='supported')?'supported':'provisional';
    const contributors=unique(steps.flatMap(s=>s.providers.map(p=>p.id)));
    return {...rule,steps,missing,state,targets,response,contributors,
      contest:missing.length?'inactive':response.providers.length?'contested':response.state==='below'?'no-strong-signal':'undetermined'};
  });
  return {duels,plans};
}
function evaluate(frame,env){
  const players=frame.slots.map(p=>{
    const base=env.cache.get(p.id);
    return base && base.heroId===p.heroId && base.subroleId===p.subroleId ? base : profileFor(p,env);
  });
  const teams=Object.fromEntries(TEAMS.map(t=>[t,teamSummary(players.filter(p=>p.team===t))]));
  const directions={A:direction(teams.A,teams.B),B:direction(teams.B,teams.A)};
  return {teams,directions};
}

const active=p=>p.state!=='insufficient';
const functionNames={space:'espacio',threat:'amenaza',conversion:'remate',sustain:'sostenimiento',
  response:'defensa',mobility:'rotación',enablement:'habilitación'};
export const JOB_LABELS=functionNames;
function compare(before,after,focus,incoming,env){
  const us=focus.team,them=other(us),old=before.teams[us],next=after.teams[us];
  const gains=[],costs=[],unknowns=[];
  const label=(group,id)=>byId(env.ctx.taxonomy[group],id)?.label||id;
  const add=(kind,detail,locked=true)=>gains.push({kind,detail,locked});
  const current=focus.profile,candidate=incoming.profile;
  if(focus.category!==incoming.category)costs.push('Cambia la distribución de roles oficiales');
  const labelFlags=(p,k)=>p.profile?.[k]??{};
  const relevantFlags=unique(before.teams[them].players.flatMap(p=>TARGETS.filter(([id])=>p.strengths.includes('cap.'+id)).map(([,v])=>'vul.'+v)));
  for(const id of relevantFlags){
    if(!labelFlags(focus,'vulnerabilities')[id]||!candidate.vulnerabilities[id])
      unknowns.push('Falta comparar '+label('vulnerabilities',id)+' ante una señal rival');
  }
  // Comparar pruebas positivas. Un campo vacío nunca cuenta como corrección.
  for(const a of before.directions[them].plans.filter(active)){
    const b=byId(after.directions[them].plans,a.id);
    const prev=a.response,now=b.response;
    const source=now.providers.find(p=>p.id===focus.id);
    if(source && !prev.providers.length){
      const tags=source.hits.map(x=>label('capabilities',x.id)+' '+x.score+'/5').join(', ');
      add('answer','Aporta '+tags+' ante '+a.name,a.state==='supported'&&source.locked);
      if(prev.state==='unknown')unknowns.push('Respuesta inicial incompleta ante '+a.name);
    }
    if(prev.providers.length&&!now.providers.length)costs.push('Se pierde la única respuesta documentada ante '+a.name);
    else if(prev.state==='supported'&&now.state!=='supported')costs.push('Respuesta provisional ante '+a.name);
  }
  for(const a of before.directions[us].plans){
    const b=byId(after.directions[us].plans,a.id);
    if(!active(a)&&active(b)){
      add('plan','Completa '+b.name+(b.contest==='contested'?' con respuesta rival posible':''),b.state==='supported');
      if(a.steps.some(s=>s.state==='unknown'))unknowns.push('Faltaban datos del plan '+a.name);
    }
    if(active(a)&&!active(b))costs.push('Deja de acreditarse '+a.name);
    else if(a.state==='supported'&&b.state==='provisional')costs.push('Pasa a provisional '+a.name);
  }
  for(const d of old.demands.filter(d=>d.who!==focus.id)){
    const b=next.demands.find(x=>x.id===d.id&&x.who===d.who);
    const name=label('dependencies',d.id)+' para '+d.hero;
    if(!d.providers.length&&b.providers.length){
      add('supply','Aporta '+name,byId(old.players,d.who).profile.locked&&b.state==='supported');
      if(d.state==='unknown')unknowns.push('Suministro inicial incompleto de '+name);
    }
    if(d.providers.length&&!b.providers.length)costs.push('Se pierde la cobertura de '+name);
    else if(d.state==='supported'&&b.state==='provisional')costs.push('Pasa a provisional la cobertura de '+name);
  }
  for(const d of next.demands.filter(d=>d.who===focus.id&&!d.providers.length)){
    if(!focus.needs.includes(d.id))costs.push('Nueva dependencia sin verificar · '+label('dependencies',d.id));
  }
  for(const f of old.functions){
    const b=byId(next.functions,f.id);
    if(f.providers.length&&!b.providers.length)costs.push('Se pierde cobertura de '+functionNames[f.id]);
    if(!f.providers.length&&b.providers.length){
      add('job','Añade cobertura de '+functionNames[f.id],b.state==='supported');
      if(f.state==='unknown')unknowns.push('Cobertura inicial incompleta de '+functionNames[f.id]);
    }
  }
  for(const hit of after.directions[us].duels.filter(d=>d.from===focus.id&&d.hits.length)){
    const was=before.directions[us].duels.find(d=>d.from===focus.id&&d.to===hit.to);
    if(!was.hits.length){
      const h=hit.hits[0];
      add('target',label('capabilities',h.cap)+' '+h.score+'/5 frente a '+byId(before.teams[them].players,hit.to).hero+' · '+label('vulnerabilities',h.vul),hit.state==='supported');
      if(!known(current,h.cap))unknowns.push('No hay base para comparar '+label('capabilities',h.cap));
    }
  }
  for(const hit of before.directions[us].duels.filter(d=>d.from===focus.id&&d.hits.length)){
    const now=after.directions[us].duels.find(d=>d.from===focus.id&&d.to===hit.to);
    if(!now.hits.length)costs.push('Se pierde presión acreditada sobre '+byId(before.teams[them].players,hit.to).hero);
  }
  const risks=(v)=>unique(v.directions[them].duels.filter(d=>d.to===focus.id).flatMap(d=>d.hits.map(h=>h.vul)));
  for(const id of where(risks(before),risks(after))){
    if(candidate.vulnerabilities[id]==='absent'){
      const supported=before.directions[them].duels.some(d=>d.to===focus.id && d.state==='supported' && d.hits.some(h=>h.vul===id));
      add('risk','Exposición declarada como ausente · '+label('vulnerabilities',id),supported&&candidate.locked);
    }
  }
  for(const id of where(risks(after),risks(before)))costs.push('Nueva exposición · '+label('vulnerabilities',id));
  for(const id of where(focus.strengths,incoming.strengths)){
    if(!next.players.some(p=>p.strengths.includes(id)))costs.push('Sin otra fuente fuerte de '+label('capabilities',id));
  }
  for(const id of focus.strengths)if(!known(candidate,id))unknowns.push('Sin comparación en '+label('capabilities',id));
  for(const k of ['dependencies','vulnerabilities']){
    for(const [id,v] of Object.entries(current?.[k]??{})){
      if(!candidate[k][id])unknowns.push('Falta revisar '+label(k,id));
      if(v==='absent'&&candidate[k][id]==='present')costs.push('Nueva restricción · '+label(k,id));
    }
  }
  if(!focus.coreReady||!incoming.coreReady)unknowns.push('Faltan valoraciones principales en la comparación');
  if(!current?.locked||!candidate.locked)unknowns.push('El perfil de salida o entrada es provisional o falta');
  if(gains.some(g=>!g.locked))unknowns.push('Alguna ventaja usa evidencia provisional');
  if(!before.teams[them].profiles)unknowns.push('Sin perfiles del equipo rival');
  const relevant=gains.filter(g=>g.kind!=='job');
  const verdict=!gains.length?'hold':costs.length?'tradeoff':unknowns.length||!relevant.length?'explore':'consider';
  return {gains,costs:unique(costs),unknowns:unique(unknowns),verdict};
}

function run(frame,input,ctx,bandId,focusId,{sameRole=true,pool=null,selected=null}={},live=false){
  validateFrame(frame,ctx,{live});
  const model=readModel(input,ctx),band=byId(ctx.bands.bands,bandId);
  assert(band,'Banda no reconocida.');
  const index=new Map(model.assignments.map(a=>[a.heroId+'|'+a.subroleId,a]));
  const ranked=rankedExploits(ctx.exploits,band.id);
  const env={ctx,band,ranked,model,index,cache:new Map()};
  for(const s of frame.slots)env.cache.set(s.id,profileFor(s,env));
  const baseline=evaluate(frame,env);
  const focus=[...baseline.teams.A.players,...baseline.teams.B.players].find(p=>p.id===focusId);
  assert(focus,'Elige una plaza actual.');
  const taken=baseline.teams[focus.team].players.filter(p=>p.id!==focus.id).map(p=>p.heroId);
  assert(pool===null||Array.isArray(pool)&&pool.every(id=>byId(ctx.roster.heroes,id)),'Pool inválido.');
  const candidates=[];
  let simulation=null;
  for(const [order,a] of model.assignments.entries()){
    const h=byId(ctx.roster.heroes,a.heroId),s=byId(ctx.taxonomy.subroles,a.subroleId);
    const reinterpret=a.heroId===focus.heroId;
    if(!compatible(h,s)||taken.includes(h.id)||frame.bans.includes(h.id)||
      (pool!==null&&!pool.includes(h.id))||(reinterpret&&s.id===focus.subroleId)||
      (sameRole&&(!focus.category||focus.category!==s.category))||
      (reinterpret&&focus.role&&s.category!==focus.role))continue;
    const trial=changePick(frame,focus.id,a);
    const after=evaluate(trial,env),incoming=byId(after.teams[focus.team].players,focus.id);
    const delta=compare(baseline,after,focus,incoming,env);
    const pick={heroId:h.id,hero:h.name,subroleId:s.id,subrole:s.label,tier:a.tier,
      kind:reinterpret?'subrole':'swap',order,fit:incoming.fits[0]??null,...delta};
    candidates.push(pick);
    if(selected?.heroId===h.id&&selected.subroleId===s.id)simulation={frame:trial,pick,after};
  }
  assert(!selected||simulation,'El cambio no está permitido o ya no existe en el modelo.');
  const priority=['consider','explore','tradeoff','hold'];
  const count=(p,k)=>p.gains.filter(x=>x.kind===k).length;
  const bandRank=p=>p.fit?TIERS.indexOf(p.fit.priority)*3+FIT_LEVELS.indexOf(p.fit.level):99;
  candidates.sort((a,b)=>priority.indexOf(a.verdict)-priority.indexOf(b.verdict)||
    count(b,'answer')-count(a,'answer')||count(b,'risk')-count(a,'risk')||
    count(b,'supply')-count(a,'supply')||count(b,'plan')-count(a,'plan')||
    count(b,'target')-count(a,'target')||a.costs.length-b.costs.length||
    a.unknowns.length-b.unknowns.length||bandRank(a)-bandRank(b)||
    a.subroleId.localeCompare(b.subroleId)||TIERS.indexOf(a.tier)-TIERS.indexOf(b.tier)||a.order-b.order);
  const usable=p=>p.profile&&(Object.keys(p.profile.ratings).some(k=>known(p.profile,k))||
    p.risks.length||p.needs.length||p.fits.length);
  const insufficient=!usable(focus)?'Sin señales del jugador de salida':
    !baseline.teams[other(focus.team)].players.some(usable)?'Sin señales del equipo contrario':null;
  const suggestions=insufficient?[]:candidates.filter(c=>c.verdict!=='hold'&&c.kind==='swap'&&
    c.gains.some(g=>g.kind!=='job')).slice(0,3);
  const provenance={rules:RULE_VERSION,modelId:model.id,revision:model.revision,patchId:model.patchId,
    patchVerified:!!frame.patchId,band:band.id,versions:[ctx.bands.version,ctx.exploits.version,ctx.fit.version],
    source:frame.sourceRef,mode:frame.mode,moment:frame.moment,focusId};
  return {provenance,baseline,focus,candidates,suggestions,simulation,insufficient};
}
export const analyze=(frame,input,ctx,bandId,focusId,options)=>run(frame,input,ctx,bandId,focusId,options);
export function analyzeLive(session,now,input,ctx,bandId,focusId,options){
  const state=session.read(now);
  if(state.status!=='fresh')return {status:state.status,analysis:null};
  return {status:'fresh',sequence:state.sequence,expiresAt:state.expiresAt,
    analysis:run(state.frame,input,ctx,bandId,focusId,options,true)};
}
