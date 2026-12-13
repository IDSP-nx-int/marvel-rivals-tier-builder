import {STORE_KEY,compatible,newModel} from './core.mjs';
import {openHistoryDB,readBatches,buildIndex,stable,hash} from './match-history-store.mjs';
import {draft,refFor,validateFrame,readModel,checkSource,suggestSubroles,frameKey,TEAMS} from './snapshot.mjs';
import {analyze} from './snapshot-analysis.mjs';
import {el,option,action,renderAnalysis} from './snapshot-view.mjs';

const $=id=>document.getElementById(id);
const prefix='mr_snapshot_v1.';
let ctx,art,record=null,ref=null,frame,model,modelError=null,override=false,report=null,selected=null;
let perFile=0;
const fail=e=>{ $('error').textContent=e.message; $('editor').open=true; $('error').scrollIntoView({block:'nearest'}); };
const notify=(s,bad=false)=>{$('notice').textContent=s;$('notice').className=bad?'bad':'';};
function safely(fn){return async(...args)=>{try{await fn(...args);}catch(e){fail(e);}};}
function download(value,filename){
  const link=el('a');link.download=filename;
  link.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
}
async function resource(path){
  const res=await fetch('./'+path);if(!res.ok)throw Error('No se pudo abrir '+path);return res.json();
}
async function findRecord(id){
  if(!/^[a-f0-9]{64}$/.test(id))throw Error('Identificador de partida inválido.');
  const db=await openHistoryDB();
  try{
    const groups=buildIndex(await readBatches(db)).groups;
    for(const g of groups)for(const v of g.variants){
      if(v.record.recordType==='scoreboard'&&await refFor(v)===id)return v.record;
    }
  }finally{db.close();}
  throw Error('No se encontró la variante en este navegador. Restaura el respaldo en Historial o abre un escenario nuevo.');
}
function clearResult(){
  report=null;selected=null;$('analysis').hidden=true;$('error').textContent='';
  for(const id of ['lineups','stamp','directions','teams','duels','advice','simulation','swap'])$(id).replaceChildren();
}
function changed(){
  clearResult();$('mode').value='scenario';frame.mode='draft';counts();
}
function counts(){
  $('count').textContent=frame.slots.filter(p=>p.heroId).length+'/12 héroes · '+frame.slots.filter(p=>p.subroleId).length+'/12 subroles';
  $('banCount').textContent=String(frame.bans.length);
}
function setModel(raw,temporary=false){
  model=readModel(raw,ctx);modelError=null;override=temporary;
  $('model').textContent=(model.title||model.id)+' · r'+model.revision;
  $('modelInfo').textContent=(temporary?'JSON temporal':'Modelo local')+' · '+model.assignments.length+' perfiles · '+model.patchId;
  $('resetModel').hidden=!temporary;
}
function useLocal(){
  try{
    const raw=localStorage.getItem(STORE_KEY);
    setModel(raw===null?newModel(ctx.bands.patchId):JSON.parse(raw));
    if(raw===null)$('modelInfo').textContent='Este origen no tiene un modelo guardado. Abre un JSON o evalúa perfiles en Rankings.';
  }catch(e){
    override=false;model=null;modelError=e;clearResult();$('model').textContent='Modelo no válido';
    $('modelInfo').textContent=e.message;$('resetModel').hidden=true;
  }
}
function requireModel(){if(!model)throw modelError??Error('Falta el modelo.');}
function checklist(id,onChange){
  for(const h of ctx.roster.heroes){
    const label=el('label'),b=el('input');b.type='checkbox';b.value=h.id;b.onchange=onChange;
    label.append(b,document.createTextNode(h.name));$(id).append(label);
  }
}
const checked=id=>[...$(id).querySelectorAll('input:checked')].map(n=>n.value);
function select(label,items,value,fn,cls){
  const node=el('select',undefined,cls);node.setAttribute('aria-label',label);
  for(const [id,text] of items)node.append(option(id,text));
  node.value=value??'';node.onchange=()=>fn(node.value||null);return node;
}
function drawBoard(){
  const root=$('board');root.replaceChildren();
  for(const t of [null,...TEAMS]){
    const slots=frame.slots.filter(p=>p.team===t);if(!slots.length)continue;
    const group=el('section',undefined,'squad');group.dataset.side=t??'X';
    const title=el('h3',t?'Equipo '+t:'Equipo pendiente');
    title.append(el('span',slots.length+(t?'/6':' plazas')));group.append(title);root.append(group);
    for(const p of slots){
      const n=Number(p.id.slice(1)),source=record?.players[n-1];
      const row=el('div',undefined,'slot');row.dataset.id=p.id;
      const team=select('Equipo '+p.id,[['','—'],['A','A'],['B','B']],p.team,x=>{p.team=x;changed();drawBoard();});
      const who=el('div',undefined,'who');
      if(source){
        who.append(el('b',p.name));
        const kda=['kills','deaths','assists'].map(k=>source.stats[k]??'—').join('/');
        who.append(el('small',[...source.rankLabels,...source.awards,'K/D/A '+kda].join(' · ')));
      }else{
        const name=el('input');name.value=p.name;name.maxLength=200;name.setAttribute('aria-label','Jugador '+p.id);
        name.oninput=()=>{p.name=name.value;changed();};who.append(name);
      }
      const picks=source?.heroUse?.heroes??[];
      const hero=select('Héroe '+p.id,[['','Elegir héroe'],...ctx.roster.heroes.map(h=>[h.id,(picks.some(a=>a.heroId===h.id)?'• ':'')+h.name])],
        p.heroId,id=>{
          p.heroId=id;p.subroleId=null;
          const matches=picks.filter(a=>a.heroId===id);p.role=matches.length===1?matches[0].role??null:null;
          changed();drawBoard();
        },'hero');
      const h=ctx.roster.heroes.find(x=>x.id===p.heroId);
      const available=ctx.taxonomy.subroles.filter(s=>compatible(h,s)&&(!p.role||s.category===p.role));
      const sub=select('Subrol '+p.id,[['','Sin subrol'],...available.map(s=>{
        const a=model?.assignments.find(x=>x.heroId===p.heroId&&x.subroleId===s.id);
        const na=model?.eligibilityOverrides.some(x=>x.heroId===p.heroId&&x.subroleId===s.id&&x.status==='ineligible');
        return [s.id,s.label+(a?' · '+a.tier+(a.locked?'':'*'):na?' · N/A':'')];
      })],p.subroleId,x=>{p.subroleId=x;changed();},'sub');
      sub.disabled=!h;
      row.append(team,who,hero,sub);
      if(source){
        const u=source.heroUse;
        if(picks.length!==1||u.coverage!=='listed'||u.hiddenCount||p.heroId!==picks[0]?.heroId||p.role){
          const notes=[u.raw||'sin identificar',u.hiddenCount?'+'+u.hiddenCount+' ocultos':'',
            p.heroId&&!picks.some(a=>a.heroId===p.heroId)?'selección manual fuera de la lista':''].filter(Boolean);
          row.append(el('div','Registrado · '+notes.join(' · '),'used'));
        }
      }
      group.append(row);
    }
  }
  counts();
}
function draftUI(value){
  clearResult();frame=structuredClone(value);$('focus').replaceChildren();
  $('mode').value=frame.mode==='confirmed'?'confirmed':'scenario';
  $('moment').value=frame.moment;$('map').value=frame.map??'';
  $('mapLabel').hidden=!!record;$('order').hidden=!record;
  for(const input of $('bans').querySelectorAll('input'))input.checked=frame.bans.includes(input.value);
  drawBoard();$('editor').open=true;
}
function collect(){
  const f=structuredClone(frame);f.mode=$('mode').value;
  f.moment=$('moment').value.trim()||(f.mode==='scenario'?'Escenario manual':'');
  if(!record)f.map=$('map').value.trim()||null;
  validateFrame(f,ctx);checkSource(f,record,ref);return f;
}
function run(collapse=false){
  const focusId=frame.slots.some(p=>p.id===$('focus').value)?$('focus').value:frame.slots[0].id;
  const chosen=selected;clearResult();
  requireModel();const f=collect();
  $('focus').replaceChildren(...TEAMS.flatMap(t=>f.slots.filter(p=>p.team===t).map(p=>option(p.id,
    t+' · '+p.name+' / '+ctx.roster.heroes.find(h=>h.id===p.heroId).name))));
  $('focus').value=focusId;
  const pool=checked('pool');
  const result=analyze(f,model,ctx,$('band').value,focusId,{sameRole:$('sameRole').checked,pool:pool.length?pool:null,selected:chosen});
  renderAnalysis(result,ctx,art,id=>{$('focus').value=id;recalc();},pick=>recalc(pick));
  // Keep the current controls bound to their original slot objects across recalculations.
  frame.moment=f.moment;frame.mode=f.mode;frame.map=f.map;
  selected=chosen;report=result;$('analysis').hidden=false;
  if(collapse){
    $('editor').open=false;$('archive').open=false;
    $('analysis').scrollIntoView({block:'start'});
  }
}
function recalc(pick=null){
  selected=pick?{heroId:pick.heroId,subroleId:pick.subroleId}:null;
  try{run();}catch(e){fail(e);}
}
function refreshModel(){
  const wasOpen=!!report;
  selected=null;if(!override)useLocal();drawBoard();
  if(wasOpen&&model)recalc();
}
async function fileJSON(node){
  const file=node.files[0];node.value='';if(!file)return null;
  const value=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
  if(!value)throw Error('Archivo vacío o inválido.');
  return value;
}
function loadFrame(f){
  validateFrame(f,ctx);checkSource(f,record,ref);
  draftUI(f);$('archive').open=false;
  notify('Captura abierta para revisión. Analízala con el modelo seleccionado.');
}
async function archive(){
  const root=$('saved');root.replaceChildren();
  const items=[];
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i);if(!key?.startsWith(prefix))continue;
    try{
      const f=JSON.parse(localStorage.getItem(key));
      if(key!==prefix+await frameKey(f))throw Error();
      validateFrame(f,ctx);
      items.push({key,f});
    }catch{items.push({key,f:null});}
  }
  $('savedCount').textContent=items.length+' en este navegador';
  if(!items.length)root.append(el('p','Aún no hay capturas guardadas.'));
  for(const {key,f} of items){
    const row=el('div',undefined,'entry');
    row.append(el('span',f?[f.map||'Sin mapa',f.moment,f.mode==='confirmed'?'Confirmada':'Escenario',key.slice(-6)].join(' · '):'Captura ilegible o incompatible'));
    if(f){
      if(f.sourceRef===ref)row.append(action('Abrir',safely(()=>loadFrame(f))));
      else row.append(action('Ir al origen',()=>location.assign('./snapshot.html'+(f.sourceRef?'#'+f.sourceRef:''))));
      row.append(action('Exportar',()=>download(f,'MR_snapshot_'+key.slice(-8)+'.json')));
    }
    row.append(action('Eliminar',safely(async()=>{
      if(confirm('¿Eliminar esta captura local?')){localStorage.removeItem(key);await archive();}
    })));root.append(row);
  }
}
async function init(){
  const [roster,taxonomy,bands,exploits,fit,manifest]=await Promise.all([
    ...['roster.reference','taxonomy','rank-bands.v10','exploits.v1','exploit-fit.v1'].map(k=>resource('data/'+k+'.json')),
    resource('assets/heroes/manifest.json').catch(()=>({heroIds:[]}))
  ]);
  ctx={roster,taxonomy,bands,exploits,fit};art=new Set(manifest.heroIds??[]);
  ref=location.hash.slice(1)||null;if(ref)record=await findRecord(ref);
  $('heading').textContent=record?(record.map||'Scoreboard')+' · '+record.score.a+' : '+record.score.b:'Snapshot 6v6';
  $('origin').textContent=record?[record.gameType,record.time.local?.replace('T',' '),'Variante '+ref.slice(0,8)].filter(Boolean).join(' · '):
    'Arma los dos equipos o abre una partida desde el historial.';
  $('warning').textContent=record?'El listado reúne los héroes usados durante la partida. Revisa equipos, héroes y momento con la repetición. Las filas con cambios u ocultos quedan pendientes.':
    'Elige seis héroes distintos por lado. Puedes repetir un héroe en equipos contrarios. * indica un perfil provisional.';
  if(record?.quality?.warnings?.includes('team_score_vs_delta_conflict'))$('warning').append(' Hay conflicto entre el marcador y los cambios de RS. Revisa los equipos.');
  $('band').replaceChildren(...bands.bands.map(b=>option(b.id,b.label)));$('band').value='diamond';
  checklist('bans',()=>{frame.bans=checked('bans');changed();});
  checklist('pool',()=>{if(report)recalc();});
  useLocal();draftUI(draft(record,ref));
  $('order').onclick=()=>{frame.slots.forEach(p=>p.team=Number(p.id.slice(1))<=6?'A':'B');changed();drawBoard();};
  $('suggest').onclick=safely(()=>{requireModel();frame=suggestSubroles(frame,model,ctx);changed();drawBoard();});
  $('clear').onclick=()=>draftUI(draft(record,ref));
  $('map').oninput=changed;$('moment').oninput=changed;$('mode').onchange=clearResult;
  $('loadModel').onclick=()=>$('modelFile').click();
  $('modelFile').onchange=safely(async()=>{
    try{
      const ticket=++perFile;const obj=await fileJSON($('modelFile'));if(!obj||ticket!==perFile)return;
      setModel(obj,true);refreshModel();notify('Modelo temporal. Al recargar volverás al modelo local.');
    }catch(e){notify('JSON rechazado. Se conserva el modelo anterior. '+e.message,true);}
  });
  $('resetModel').onclick=()=>{perFile++;override=false;refreshModel();notify('Modelo local seleccionado.');};
  $('band').onchange=()=>{if(report)recalc(selected);};
  $('focus').onchange=$('sameRole').onchange=()=>{if(report)recalc();};
  $('swap').onchange=()=>recalc($('swap').value===''?null:report.candidates[Number($('swap').value)]);
  $('undo').onclick=()=>recalc();
  $('run').onclick=safely(()=>{selected=null;run(true);});
  $('save').onclick=safely(async()=>{
    const f=collect(),key=prefix+await frameKey(f);const exists=localStorage.getItem(key)!==null;
    if(!exists)localStorage.setItem(key,JSON.stringify(f));
    await archive();$('error').textContent='';notify(exists?'Esa captura ya existe.':'Captura original guardada. Se conserva al cambiar de modelo.');
  });
  $('export').onclick=safely(()=>download(collect(),'MR_snapshot.json'));
  $('import').onclick=()=>$('frameFile').click();
  $('frameFile').onchange=safely(async()=>{const f=await fileJSON($('frameFile'));if(f)loadFrame(f);});
  $('report').onclick=safely(async()=>{
    const data=structuredClone({kind:'mr-analysis',schemaVersion:'1.0.0',frame,report,
      filters:{sameRole:$('sameRole').checked,pool:checked('pool')},model,ctx});
    const [frameHash,modelHash,rulesHash]=await Promise.all([frameKey(data.frame),hash(stable(data.model)),hash(stable(data.ctx))]);
    delete data.model;delete data.ctx;
    for(const group of [data.report.baseline,data.report.simulation?.after].filter(Boolean)){
      for(const t of TEAMS)for(const p of group.teams[t].players)delete p.profile;
    }
    delete data.report.focus.profile;
    download({...data,hashes:{frameHash,modelHash,rulesHash}},'MR_analysis_'+frameHash.slice(0,8)+'.json');
  });
  window.addEventListener('storage',e=>{
    if(!override&&(e.key===STORE_KEY||e.key===null)){refreshModel();notify('Cambió el modelo local. Se descartó cualquier simulación.');}
    if(e.key===null||e.key.startsWith(prefix))void archive().catch(fail);
  });
  window.addEventListener('hashchange',()=>location.reload());
  window.addEventListener('pageshow',e=>{if(e.persisted)refreshModel();});
  $('workspace').hidden=false;
  try{await archive();}catch{notify('Almacenamiento local no disponible. Puedes exportar a JSON.',true);}
}
init().catch(e=>{$('origin').textContent='No fue posible abrir esta vista.';notify(e.message,true);});
