/** Vista de resultados. Ninguna cadena importada se interpreta como marcado. */
import {TEAMS,other} from './snapshot.mjs';
import {JOB_LABELS} from './snapshot-analysis.mjs';
import {orderedPlayers,impact,impactLabel,recommendationRows,actionHint} from './snapshot-presentation.mjs';
export const el=(tag,text,cls)=>{
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(cls)node.className=cls;
  return node;
};
export const option=(id,name)=>new Option(name,id);
export function action(label,fn){
  const b=el('button',label,'btn outline');b.type='button';b.onclick=fn;return b;
}
const $=id=>document.getElementById(id);
const by=(items,id)=>items.find(x=>x.id===id);
const chip=(text,style='')=>el('span',text,'badge21 '+style);
const levels={high:'alto',medium:'medio',conditional:'condicional'};
const status={locked:'bloqueado',provisional:'provisional',unresolved:'sin subrol',excluded:'N/A en el modelo',unrated:'sin perfil'};
const state={supported:'documentada',provisional:'provisional',unknown:'datos incompletos',below:'sin señal fuerte',external:'requiere información externa'};
const verdict={hold:'Sin ventaja demostrada',consider:'Cambio a considerar',explore:'Por verificar',tradeoff:'Con costo táctico'};
const style={hold:'muted',consider:'good',explore:'warn',tradeoff:'warn'};
const fitText=f=>f.label+' · prioridad '+f.priority+' · encaje '+levels[f.level]+(f.provisional?' · provisional':'');
function list(node,values,cls=''){
  if(!values.length)return;
  const ul=el('ul');for(const s of values)ul.append(el('li',s,cls));node.append(ul);
}
function details(title){
  const node=el('details');node.append(el('summary',title));return node;
}
function delta(node,pick){
  node.append(chip(verdict[pick.verdict],style[pick.verdict]),
    el('h4',pick.hero+' · '+pick.subrole+' · '+pick.tier));
  list(node,pick.gains.map(g=>g.detail+(g.locked?'':' · provisional')),'good');
  list(node,pick.costs,'warn');
  if(pick.fit)node.append(el('small',fitText(pick.fit)));
  if(pick.unknowns.length){
    const d=details('Pendientes ('+pick.unknowns.length+')');list(d,pick.unknowns);node.append(d);
  }
  if(!pick.gains.length)node.append(el('p','El modelo no respalda una ventaja concreta para esta sustitución.'));
}
function heroArt(p,ctx,art,cls='avatar'){
  const letters=p.hero.split(/[ &-]/).filter(Boolean).map(x=>x[0]).join('').slice(0,2).toUpperCase();
  const avatar=el('div',letters,cls);
  const hero=by(ctx.roster.heroes,p.heroId);
  if(hero&&art.has(p.heroId)){
    const img=el('img');img.alt='';img.onerror=()=>avatar.replaceChildren(letters);
    img.src='./'+hero.portrait;avatar.replaceChildren(img);
  }
  return avatar;
}
const roleNames={vanguard:'Vanguard',duelist:'Duelist',strategist:'Strategist'};
export function renderAnalysis(report,ctx,art,onFocus,onSwap){
  const {baseline,simulation,focus,candidates,suggestions,provenance:src}=report;
  const view=simulation?.after??baseline;
  const {teams,directions}=view;
  const group=(k,id)=>by(ctx.taxonomy[k],id)?.label??id;
  const cap=id=>group('capabilities',id);
  const players=[...teams.A.players,...teams.B.players];
  const name=id=>by(players,id)?.hero??id;
  const sources=c=>c.providers.map(p=>p.hero+' ('+p.hits.map(h=>cap(h.id)+' '+h.score+'/5').join(', ')+(p.locked?'':' · provisional')+')').join(' · ')||state[c.state];
  const sim=!!simulation;
  const total=teams.A.profiles+teams.B.profiles;
  $('stamp').replaceChildren(chip(sim?'SIMULACIÓN':src.mode==='confirmed'?'CONFIRMADO POR TI':'ESCENARIO',sim||src.mode!=='confirmed'?'warn':'good'),
    el('b',src.moment+'  ·  '+total+'/12 perfiles  ·  '+(teams.A.complete+teams.B.complete)+'/12 con tres capacidades principales'),
    el('small',(src.patchVerified?'Parche coincidente':'Parche de la partida desconocido. Lectura con el modelo actual')+' · '+src.patchId+' · '+src.rules));
  if(!total)$('stamp').append(el('p','Sin evidencia. Revisa los subroles y las evaluaciones de Rankings.','warn'));
  if(sim)$('stamp').append(el('b','Ves el escenario con '+simulation.pick.hero+'. Las propuestas siempre parten del original.','warn'));
  for(const id of ['lineups','directions','teams','duels'])$(id).replaceChildren();
  for(const t of TEAMS){
    const us=teams[t],them=teams[other(t)],out=directions[t];
    const panel=(target,title,cls='box sided')=>{
      const n=el('article',undefined,cls);n.dataset.side=t;n.append(el('h3',title));$(target).append(n);return n;
    };
    const bar=panel('lineups','Equipo '+t+' · '+us.profiles+'/6 perfiles · '+us.locked+' bloqueados','squad');
    const row=el('div',undefined,'line');bar.append(row);
    for(const p of orderedPlayers(us.players)){
      const btn=action('',()=>onFocus(p.id));btn.className='unit'+(p.id===focus.id?' on':'');
      btn.title=p.name+' · '+p.hero+' · '+status[p.status];btn.setAttribute('aria-pressed',String(p.id===focus.id));
      btn.dataset.role=p.category??'unknown';
      btn.append(heroArt(p,ctx,art),el('b',p.hero),el('small',p.subrole||roleNames[p.category]||'Sin subrol'),el('small',p.name));
      if(p.id===focus.id)btn.append(el('span','EN FOCO','focus-flag'));
      row.append(btn);
    }
    const title=t+' → '+other(t);
    const plans=panel('directions',title+' · '+out.plans.filter(r=>!r.missing.length).length+' de 5 planes con señales');
    const missing=details('Planes sin evidencia suficiente');
    for(const r of out.plans){
      const n=el('div',undefined,'plan');n.append(el('h4',r.name));
      if(r.missing.length){
        n.append(el('small','Sin señal fuerte en '+r.missing.map(cap).join(', ')));missing.append(n);
      }else{
        n.append(chip(r.state==='supported'?'Potencial':'Potencial provisional',r.state==='supported'?'good':'warn'),
          chip(r.response.providers.length?'Respuesta posible':r.response.state==='unknown'?'Respuesta sin verificar':'Sin respuesta ≥4 registrada'));
        n.append(el('p',r.attack));
        if(r.targets.length)n.append(el('p','Exposición declarada en '+r.targets.map(name).join(', '),'warn'));
        n.append(el('small','Respuesta de '+other(t)+' · '+sources(r.response)),el('small',r.defend));
        const evidence=details('Ver cadena y responsables');
        for(const step of r.steps)evidence.append(el('small',cap(step.cap)+' · '+sources(step)));
        if(r.contributors.length===1)evidence.append(el('small','Una sola fuente. Comprueba si las acciones son compatibles en el mismo momento.','warn'));
        n.append(evidence);plans.append(n);
      }
    }
    if(missing.children.length>1)plans.append(missing);
    const team=panel('teams','Equipo '+t+' · cobertura y dependencias');
    for(const job of us.functions){
      const d=details(JOB_LABELS[job.id]+' · '+(job.providers.length?job.providers.length+' fuentes':state[job.state]));
      d.append(el('small',sources(job)));team.append(d);
    }
    team.append(el('h4','Necesidades de aliados'));
    if(!us.demands.length)team.append(el('p','Sin dependencias marcadas como presentes.'));
    for(const d of us.demands)team.append(el('small',d.hero+' · '+group('dependencies',d.id)+' → '+sources(d),!d.providers.length?'warn':''));
    for(const d of us.shared)team.append(el('p','Recurso compartido · '+group('dependencies',d.id)+' entre '+d.claimants.map(name).join(', ')+'. Verifica disponibilidad.','warn'));
    team.append(el('h4','Perfil y encaje por banda'));
    for(const p of us.players){
      const d=details(p.hero+' · '+(p.subrole??'Pendiente')+' · '+(p.profile?.tier??'—')+' · '+status[p.status]);d.className='profile';
      d.append(el('p',p.name+' · '+(p.coreReady?'3 principales evaluadas':'Perfil incompleto')));
      if(p.profile){
        for(const id of p.strengths)d.append(chip(cap(id)+' '+p.profile.ratings[id].score+'/5','good'));
        for(const id of p.risks)d.append(chip(group('vulnerabilities',id),'warn'));
        if(!p.fits.length)d.append(el('p','Sin encaje demostrado en los siete exploits.'));
        for(const fit of p.fits){
          const evidence=details(fitText(fit));
          evidence.append(el('small',fit.why),el('small',fit.evidence.map(h=>cap(h.id)+' '+(h.score===null?'s/d':h.score+'/5')).join(' · ')));
          list(evidence,fit.reasons);d.append(evidence);
        }
        list(d,[...p.band.opportunities,...p.band.limitations,...p.band.conditions]);
      }else d.append(el('p','Elige un subrol compatible con evaluación para usar este perfil.'));
      team.append(d);
    }
    const grid=panel('duels',title+' · presión sobre vulnerabilidades');
    grid.append(el('p','Filas del equipo '+t+', columnas de '+other(t)+'. Cada cifra cuenta señales distintas. El guion indica que no hay cruce demostrado.'));
    const matrix=el('div',undefined,'matrix');
    matrix.append(el('span',title));them.players.forEach(p=>matrix.append(el('span',p.hero)));
    const pairs=[];
    for(const p of us.players){
      matrix.append(el('span',p.hero));
      for(const q of them.players){
        const d=out.duels.find(x=>x.from===p.id&&x.to===q.id);
        const text=p.hero+' → '+q.hero+' · '+d.hits.map(h=>cap(h.cap)+' '+h.score+'/5 × '+group('vulnerabilities',h.vul)).join(' · ')+(d.state==='provisional'?' · provisional':'');
        const tile=el('span',d.hits.length?d.hits.length+(d.state==='provisional'?'*':''):'—',d.hits.length?'hit':'');
        if(d.hits.length){tile.title=text;pairs.push(text);}matrix.append(tile);
      }
    }
    grid.append(matrix,el('small','* Incluye un perfil provisional. Las coincidencias no garantizan un duelo favorable.'));
    list(grid,pairs);
  }
  const box=$('advice'),us=focus.team;
  box.replaceChildren(el('h3','Recomendaciones para '+focus.hero+' · '+(focus.subrole??'Sin subrol')));
  const enemy=baseline.directions[other(us)],own=baseline.directions[us];
  const originalName=id=>by([...baseline.teams.A.players,...baseline.teams.B.players],id).hero;
  const notes=[];
  for(const plan of enemy.plans.filter(p=>!p.missing.length)){
    const can=plan.response.providers.find(p=>p.id===focus.id);
    if(can)notes.push(plan.name+(plan.state==='provisional'||!can.locked?' (provisional)':'')+' · Puedes aportar '+can.hits.map(h=>cap(h.id)).join(' y ')+'. '+plan.defend);
    else if(plan.targets.includes(focus.id))notes.push(plan.name+(plan.state==='provisional'||!focus.profile?.locked?' (provisional)':'')+' · Tu perfil declara exposición. '+plan.defend);
  }
  for(const p of own.plans.filter(p=>!p.missing.length&&p.contributors.includes(focus.id))){
    notes.push(p.name+(p.state==='provisional'||!focus.profile?.locked?' (provisional)':'')+' · Aportas '+p.steps.filter(s=>s.providers.some(x=>x.id===focus.id)).map(s=>cap(s.cap)).join(' y ')+'. '+p.attack);
  }
  for(const d of [...own.duels.filter(d=>d.from===focus.id),...enemy.duels.filter(d=>d.to===focus.id)].filter(d=>d.hits.length)){
    notes.push(originalName(d.from)+' → '+originalName(d.to)+' · '+d.hits.map(h=>cap(h.cap)+' '+h.score+'/5 × '+group('vulnerabilities',h.vul)).join(' · ')+(d.state==='provisional'?' · provisional':''));
  }
  const filter=$('recSubrole'),previous=filter.value;
  const available=ctx.taxonomy.subroles.filter(sub=>candidates.some(p=>p.kind==='swap'&&p.subroleId===sub.id));
  filter.replaceChildren(option('','Todos los subroles'),...available.map(sub=>option(sub.id,sub.label)));
  filter.value=available.some(sub=>sub.id===previous)?previous:'';
  const choices=el('div',undefined,'choices impact-list');
  const count=el('p',undefined,'rec-count');
  const draw=()=>{
    choices.replaceChildren();
    const picks=recommendationRows(report,filter.value);
    count.textContent=report.insufficient?report.insufficient+'. No hay recomendación automática.':picks.length+' alternativas · ordenadas por impacto táctico';
    if(!picks.length&&!report.insufficient)count.textContent='Sin mejora específica demostrada con estos filtros. Puedes conservar la selección o simular un cambio.';
    for(const [i,p] of picks.entries()){
      const rating=impact(p),card=el('article',undefined,'choice impact-card');
      card.dataset.impact=String(rating);
      card.append(heroArt(p,ctx,art,'rec-avatar'));
      const body=el('div',undefined,'rec-body'),head=el('div',undefined,'rec-head');
      head.append(el('h4',(i+1)+'. '+p.hero),el('span',p.subrole+' · Tier '+p.tier,'rec-meta'));
      const meter=el('div',undefined,'impact-meter');meter.setAttribute('aria-label','Impacto táctico '+rating+' de 5');
      for(let j=0;j<5;j++)meter.append(el('span',undefined,j<rating?'filled':''));
      head.append(el('b',rating+'/5','impact-value'));body.append(head,meter,el('small',impactLabel[rating]+' · '+verdict[p.verdict],'rec-status'));
      const priority=['answer','risk','supply','plan','target','job'];
      const gains=[...p.gains].sort((a,b)=>priority.indexOf(a.kind)-priority.indexOf(b.kind));
      const short=el('p',undefined,'rec-reason');short.append(el('b','Por qué: '),document.createTextNode(gains.slice(0,2).map(g=>g.detail+(g.locked?'':' (provisional)')).join(' · ')));body.append(short);
      const how=el('p',undefined,'rec-how');how.append(el('b','Qué hacer: '),document.createTextNode(actionHint(p,enemy,own)));body.append(how);
      if(p.costs.length)body.append(el('small','Costo: '+p.costs[0]+(p.costs.length>1?' · +'+(p.costs.length-1)+' más':''),'warn'));
      if(p.unknowns.length)body.append(el('small','Evidencia por verificar ('+p.unknowns.length+')','warn'));
      const more=details('Ver evidencia y costos');delta(more,p);body.append(more);
      card.append(body,action('Comparar',()=>onSwap(p)));choices.append(card);
    }
  };
  filter.onchange=draw;draw();box.append(count,choices);
  const original=details('Cómo jugar la selección actual');
  if(!notes.length)original.append(el('p','No hay cruces ni planes demostrados para este perfil. Faltan señales para personalizar el consejo.'));
  list(original,notes);
  if(!focus.coreReady)original.append(el('p','Faltan valoraciones principales del jugador. Los cambios requieren revisión.','warn'));
  box.append(original);
  $('swap').replaceChildren(option('','Sin cambio'),...candidates.map((p,i)=>option(String(i),
    (p.kind==='subrole'?'Subrol · ':'')+p.hero+' / '+p.subrole+' · '+verdict[p.verdict])));
  $('undo').disabled=!sim;
  $('simulation').replaceChildren();
  if(sim){
    $('swap').value=String(candidates.indexOf(simulation.pick));
    const output=el('div',undefined,'change');output.append(el('b',(simulation.pick.kind==='subrole'?'Otra interpretación del subrol':'Simulación')+' · '+focus.hero+' → '+simulation.pick.hero));
    delta(output,simulation.pick);
    for(const t of TEAMS){
      const count=a=>a.directions[t].plans.filter(p=>!p.missing.length).length;
      const resp=a=>a.directions[t].plans.filter(p=>p.contest==='contested').length;
      output.append(el('p',t+' → '+other(t)+' · Planes '+count(baseline)+' → '+count(view)+' · Con posible respuesta rival '+resp(baseline)+' → '+resp(view)));
    }
    output.append(el('small','Las dos alineaciones y los paneles inferiores reflejan la simulación. Volver al original la descarta.'));
    $('simulation').append(output);
  }
}
