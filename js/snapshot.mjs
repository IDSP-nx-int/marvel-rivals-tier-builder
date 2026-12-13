/** M2.1 • Contrato de entrada. Los perfiles y las estadísticas no forman parte de la foto. */
import { compatible, validateModel } from './core.mjs';
import { migrateModelToV09 } from './mechanics.mjs';
import { validateBandV16Rulepack } from './rank-band-v16.mjs';
import { validateExploitPack } from './exploit-tier.mjs';
import { stable, hash } from './match-history-store.mjs';

export const RULE_VERSION = '2.1.0-hypothesis.1';
export const TEAMS = ['A','B'];
export const other = team => team === 'A' ? 'B' : 'A';
export const refFor = variant => hash(stable(['mr-board-v1', variant.signature]));
export const frameKey = frame => hash(stable(frame));
const string = (s,n=160) => typeof s === 'string' && s.trim().length > 0 && s.length <= n;
const obj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const check = (ok, message) => { if (!ok) throw new Error(message); };
const shape = (o,keys) => obj(o) && Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k));
const hero = (ctx,id) => ctx.roster.heroes.find(h=>h.id===id);
const sub = (ctx,id) => ctx.taxonomy.subroles.find(s=>s.id===id);

export function readModel(input,ctx){
  const {roster,taxonomy,bands,exploits,fit} = ctx;
  const errors = [...validateBandV16Rulepack(bands),...validateExploitPack(exploits,bands,taxonomy)];
  check(!errors.length,errors[0]);
  check(bands.thresholds.strong===4 && bands.calibrationStatus==='hypothesis-unvalidated' &&
    fit?.calibrationStatus==='hypothesis-unvalidated' && exploits.exploits.length===7 &&
    exploits.exploits.every(e=>{
      const ids=fit.signals?.[e.id];
      return Array.isArray(ids) && new Set(ids).size===2 && ids.length===2 &&
        ids.every(id=>taxonomy.capabilities.some(c=>c.id===id));
    }), 'Revisa las reglas de banda y encaje de M1.9.1.');
  const model = migrateModelToV09(input?.kind==='model'?input:input?.model);
  check(string(model.id,250) && Number.isSafeInteger(model.revision) && model.revision>=0,
    'Modelo sin identificador o revisión válida.');
  const problems=validateModel(model,roster,taxonomy,bands.patchId);
  check(!problems.length,problems[0]);
  for(const a of model.assignments){
    check(['ratings','mechanicRatings','vulnerabilities','dependencies'].every(k=>obj(a[k])),
      'El perfil debe contener objetos de valoraciones y restricciones.');
  }
  for(const o of model.eligibilityOverrides){
    check(compatible(hero(ctx,o.heroId),sub(ctx,o.subroleId)),'Excepción de elegibilidad incompatible.');
  }
  return model;
}

// Solo prellenar candidatos inequívocos. Ningún borrador se presenta como simultáneo.
export function draft(record=null,ref=null){
  check(!record || (record.recordType==='scoreboard' && record.players?.length===12 &&
    !record.quality?.errors?.length && /^[0-9a-f]{64}$/.test(ref)), 'Se requiere un scoreboard válido de doce jugadores.');
  const verified = record?.teamAssignmentBasis==='export_order_user_confirmed' &&
    !record.quality?.warnings?.includes('team_score_vs_delta_conflict') &&
    TEAMS.every(t=>record.players.filter(p=>p.team===t).length===6);
  return {kind:'mr-snapshot',schemaVersion:'1.0.0',sourceRef:ref,matchId:record?.matchUid??null,
    patchId:record?.patchId??null,map:record?.map??null,mode:'draft',moment:'',bans:[],
    slots:Array.from({length:12},(_,i)=>{
      const p=record?.players[i], u=p?.heroUse;
      const pick=u?.coverage==='listed' && u.hiddenCount===0 && u.heroes.length===1 ? u.heroes[0]:null;
      return {id:'p'+(i+1),team:record ? (verified?p.team:null) : (i<6?'A':'B'),
        name:p?.name||p?.uid||'J'+(i+1),heroId:pick?.heroId??null,role:pick?.role??null,subroleId:null};
    })};
}
export function validateFrame(f,ctx,{live=false}={}){
  check(shape(f,['kind','schemaVersion','sourceRef','matchId','patchId','map','mode','moment','bans','slots']) &&
    f.kind==='mr-snapshot' && f.schemaVersion==='1.0.0','Contrato de snapshot desconocido.');
  check(live?f.mode==='live':['confirmed','scenario'].includes(f.mode),'Confirma el instante o usa un escenario de prueba.');
  check(f.sourceRef===null || (typeof f.sourceRef==='string' && /^[a-f0-9]{64}$/.test(f.sourceRef)), 'Origen inválido.');
  check([f.matchId,f.patchId,f.map].every(x=>x===null||string(x,250)), 'Identidad, parche o mapa inválidos.');
  check(!f.patchId||f.patchId===ctx.bands.patchId,'El parche del snapshot no coincide con el modelo. No se combinan parches.');
  check(string(f.moment,120),'Indica la ronda y el instante, o una etiqueta para el escenario.');
  check(Array.isArray(f.bans) && new Set(f.bans).size===f.bans.length && f.bans.every(id=>hero(ctx,id)), 'Lista de bloqueos inválida.');
  check(Array.isArray(f.slots) && f.slots.length===12,'Se necesitan doce plazas.');
  const ids = new Set(), teams={A:new Set(),B:new Set()};
  for(const p of f.slots){
    check(shape(p,['id','team','name','heroId','role','subroleId']) && string(p.id,80) && !ids.has(p.id) && string(p.name,200),
      'Identidad de plaza ausente o duplicada.');
    ids.add(p.id);
    check(TEAMS.includes(p.team),'Falta confirmar el equipo de '+p.name+'.');
    const h=hero(ctx,p.heroId), s=sub(ctx,p.subroleId);
    check(h,'Selecciona el héroe de '+p.name+'.');
    check(!teams[p.team].has(p.heroId),'Se repite '+h.name+' en '+p.team+'.');
    check(!f.bans.includes(p.heroId),h.name+' figura como bloqueado.');
    teams[p.team].add(p.heroId);
    check(p.role===null||h.categories.includes(p.role),'Rol incompatible con '+h.name+'.');
    check(p.subroleId===null || (compatible(h,s)&&(!p.role||s.category===p.role)), 'Subrol incompatible con '+h.name+'.');
  }
  check(TEAMS.every(t=>teams[t].size===6),'Distribuye a los jugadores en dos equipos de seis.');
  return f;
}

// Evita reutilizar la foto de otra variante o modificar la identidad al importar.
export function checkSource(frame,record,ref){
  check(frame.sourceRef===ref,'Abre la variante de origen de esta captura.');
  if(!record){check(ref===null,'Falta el scoreboard de origen.');return;}
  const base=draft(record,ref);
  check(['matchId','map','patchId'].every(k=>base[k]===frame[k]) &&
    base.slots.every(p=>frame.slots.some(q=>q.id===p.id&&q.name===p.name)), 'El origen y la captura no coinciden.');
}

export function suggestSubroles(frame,model,ctx){
  return {...frame,slots:frame.slots.map(p=>{
    if(p.subroleId || !p.heroId)return p;
    const choices=model.assignments.filter(a=>a.heroId===p.heroId&&(!p.role||sub(ctx,a.subroleId)?.category===p.role));
    return choices.length===1?{...p,subroleId:choices[0].subroleId}:p;
  })};
}
export function changePick(frame,id,profile){
  check(frame.slots.some(s=>s.id===id),'Jugador desconocido.');
  return {...frame,mode:'scenario',slots:frame.slots.map(s=>s.id!==id?s:{
    ...s,heroId:profile.heroId,subroleId:profile.subroleId,role:s.heroId===profile.heroId?s.role:null
  })};
}

// Un adaptador futuro entrega fotos completas, nunca un historial de héroes ni deltas sueltos.
export function liveSession(matchId,ctx,{ttlMs=10000}={}){
  check(string(matchId,250)&&Number.isSafeInteger(ttlMs)&&ttlMs>0,'Sesión o caducidad inválida.');
  let max=-1,lastTime=-1,signature='',current=null,ended=false;
  const read=now=>{
    if(ended)return {status:'ended'};
    if(!current)return {status:'waiting'};
    if(!Number.isSafeInteger(now)||now<lastTime||now-lastTime>=ttlMs){current=null;return {status:'stale'};}
    return {status:'fresh',sequence:max,expiresAt:lastTime+ttlMs,frame:structuredClone(current)};
  };
  return {read,accept(event,now){
    if(ended || event?.matchId!==matchId)return read(now);
    const {sequence:n,capturedAt:ts,frame}=event;
    if(!Number.isSafeInteger(n)||n<0){current=null;return {status:'invalid'};}
    if(n<max)return read(now);
    const sig=stable(event);
    if(n===max){
      if(sig!==signature){current=null;return {status:'conflict'};}
      return read(now);
    }
    max=n;signature=sig;current=null;
    if(event.type==='end'){ended=true;return read(now);}
    if(event.type!=='snapshot'||!Number.isSafeInteger(now)||!Number.isSafeInteger(ts)||
      ts<0||ts<lastTime||ts>now||frame?.matchId!==matchId||frame.sourceRef!==null||!frame.patchId)return {status:'invalid'};
    try{validateFrame(frame,ctx,{live:true});}catch{return {status:'invalid'};}
    lastTime=ts;current=structuredClone(frame);return read(now);
  }};
}
