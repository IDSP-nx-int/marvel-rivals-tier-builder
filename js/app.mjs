import {CATEGORIES,TIERS,STORE_KEY,newModel,clone,assignment,eligibility,compatible,setTier,placeWithinTier,stepWithinTier,removeAssignment,markNA,clearNA,updateRating,updateFlag,lockAssignment,dominanceWarnings,inferPriorities,validateModel,newComposition,compositionAnalysis,matchupAnalysis,toV08Composition,validateCompositionDraft} from './core.mjs';
import {MECHANICS,migrateModelToV09,setMechanicRating} from './mechanics.mjs';
import {validateBandV16Rulepack,analyzeBandV16} from './rank-band-v16.mjs';
import {ROLE_GUIDANCE,SUBROLE_GUIDANCE,FLEX_DPS_BRIDGE,extraVisibleCaps,flexCoverageSummary} from './role-guidance.mjs';
import {pendingSubrolesForHero,availableHeroesForCategory} from './catalog.mjs';
import {validateExploitPack,rankedExploits} from './exploit-tier.mjs';
import {roleContextFits,FIT_LEVELS} from './exploit-fit.mjs';
import {bindPointerReorder} from './pointer-reorder.mjs';
// M1.9.1_CONTEXT_FIT

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=x=>String(x??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const opt=(id,title,selected)=>`<option value="${esc(id)}" ${selected===id?'selected':''}>${esc(title)}</option>`;
const names={vanguard:'Tank',duelist:'DPS',strategist:'Support'};
const labels={space:'Espacio',threat:'Amenaza',conversion:'Conversión',sustain:'Sustain',response:'Respuesta defensiva',mobility:'Movilidad/rotación',enablement:'Habilitación'};
const defaultPatch='patch.roster.2026-10-reference';
const state={roster:null,taxonomy:null,model:null,category:'duelist',selected:null,expanded:false,compositions:[],currentComp:null,availableArt:new Set(),bandPack:null,exploitPack:null,rankingMode:'base',exploitId:'exploit.quick-conversion',bandId:'diamond',bandLens:'climbing',activeView:'rankings',saveTimer:null};
function notify(msg){const x=$('#status');x.textContent=msg;x.classList.add('visible');clearTimeout(state.saveTimer);state.saveTimer=setTimeout(()=>x.classList.remove('visible'),4200);}
function persist(){try{localStorage.setItem(STORE_KEY,JSON.stringify({model:state.model,compositions:state.compositions}));}catch(e){notify('Almacenamiento bloqueado o lleno: exporta un respaldo JSON.');}}
function displayName(heroId){return state.roster.heroes.find(h=>h.id===heroId)?.name||'Héroe desconocido';}
function sr(subroleId){return state.taxonomy.subroles.find(s=>s.id===subroleId);}
function capName(id){return state.taxonomy.capabilities.find(c=>c.id===id)?.label||id;}
function flagName(kind,id){return state.taxonomy[kind].find(c=>c.id===id)?.label||id;}
function portrait(hero,{locked=false,pool=false,subroleId=null}={}){
 const initials=hero.name.split(/\s+|&/).filter(Boolean).slice(0,2).map(p=>p[0]).join('').toUpperCase();
 const index=[...hero.name].reduce((a,c)=>a+c.charCodeAt(0),0)%4;
 const selected=state.selected?.heroId===hero.id&&(pool||state.selected.subroleId===subroleId);
 // The asset path is fixed to the checked-in roster; onerror falls back to initials without external network.
 return `<div class="portrait ${selected?'active':''}" data-hero="${esc(hero.id)}" data-source-subrole="${esc(subroleId||'')}" data-color="${index}" role="button" tabindex="0" draggable="false" title="${esc(hero.name)}"><div class="face"><span>${esc(initials)}</span>${state.availableArt.has(hero.id)?`<img loading="lazy" src="./${esc(hero.portrait)}" alt="" />`:''}</div><span class="hero-label">${esc(hero.name)}</span>${locked?'<span class="mini-lock">🔒</span>':''}${!pool&&state.selected&&state.selected.heroId!==hero.id?`<span class="mr-reorder-controls"><button type="button" data-reorder-placement="before" title="Colocar héroe seleccionado antes" aria-label="Colocar héroe seleccionado antes de ${esc(hero.name)}">‹</button><button type="button" data-reorder-placement="after" title="Colocar héroe seleccionado después" aria-label="Colocar héroe seleccionado después de ${esc(hero.name)}">›</button></span>`:''}</div>`;
}
function heroesForCategory(){return availableHeroesForCategory(state.model,state.roster,state.taxonomy,state.category);}
function pick(heroId,subroleId){
 const hero=state.roster.heroes.find(h=>h.id===heroId);if(!hero)return;
 const s=sr(subroleId), fallback=pendingSubrolesForHero(state.model,hero,state.taxonomy.subroles.filter(r=>r.category===state.category))[0]||state.taxonomy.subroles.find(r=>r.category===state.category);
 if(s&&!compatible(hero,s))return notify('Héroe incompatible con ese subrol');
 state.selected={heroId,subroleId:s?.id||fallback.id};state.expanded=false;renderRankings();
}
function renderBandSelector(){
 const pack=state.bandPack;if(!pack)return;
 const band=pack.bands.find(x=>x.id===state.bandId)||pack.bands[0];
 $('#bandSelect').innerHTML=pack.bands.map(b=>opt(b.id,b.label,state.bandId)).join('');
 $('#bandLens').innerHTML=pack.lenses.map(x=>opt(x.id,x.label,state.bandLens)).join('');
 $('#bandHypothesis').textContent=band.hypothesis;
}
// M1.6_MECHANICS_UI: authored Likert, not curated per-hero profiles.
function mechanicScoreRow(metric,a,disabled){
 const v=a?.mechanicRatings?.[metric.id],score=v?.state==='rated'?v.score:null,na=v?.state==='not_applicable';
 return `<div class="score-row mechanic-score-row"><span class="metric" title="${esc(metric.description)} · 1: ${esc(metric.low)} · 5: ${esc(metric.high)}">${esc(metric.label)}${metric.direction==='negative'?' <span class="negative-mark" title="5 es más vulnerable">↘</span>':''}</span><div class="score-btns">${[1,2,3,4,5].map(i=>`<button class="score-btn ${score===i?'on':''}" data-mech="${esc(metric.id)}" data-score="${i}" ${!a||disabled?'disabled':''} aria-label="${esc(metric.label)} ${i} de 5">${i}</button>`).join('')}<button class="score-btn ${na?'na':''}" data-mech="${esc(metric.id)}" data-score="na" ${!a||disabled?'disabled':''}>N/A</button><button class="score-btn" data-mech="${esc(metric.id)}" data-score="unknown" ${!a||disabled?'disabled':''} aria-label="Borrar ${esc(metric.label)}">×</button></div></div>`;
}
function mechanicsPanel(hero,subrole,a,disabled){
 const report=analyzeBandV16(state.model,hero.id,subrole.id,state.bandPack,state.bandId,state.bandLens);
 const list=arr=>arr.slice(0,3).map(x=>`<li>${esc(x)}</li>`).join('');
 return `<div class="mechanics-panel"><h4>Mecánicas para bandas · Likert 1–5 <span class="muted">(opcional)</span></h4>
  ${MECHANICS.map(m=>mechanicScoreRow(m,a,disabled)).join('')}
  <p class="hint">Counterplay Sensitivity: 5 = MÁS susceptible a respuestas enemigas. N/A ≠ sin evaluar.</p>
  <div class="context-reading"><strong>Análisis de ${esc(state.bandPack.bands.find(b=>b.id===state.bandId)?.label||'banda')}</strong> <span class="badge none">Hipótesis v1.0 · ${esc(report.state)}</span>
    <p>${esc(report.opportunities?.[0]||report.limitations?.[0]||report.reason||'')}</p>
    ${(report.opportunities?.length||report.limitations?.length||report.conditions?.length)?`<details class="band-details"><summary>Ver análisis completo (${report.opportunities.length} oportunidades · ${report.limitations.length} limitaciones)</summary>
     ${report.opportunities?.length?`<p><b>Oportunidades:</b></p><ul>${list(report.opportunities)}</ul>`:''}
     ${report.limitations?.length?`<p><b>Limitaciones:</b></p><ul>${list(report.limitations)}</ul>`:''}
     ${report.conditions?.length?`<p><b>Condiciones:</b></p><ul>${list(report.conditions)}</ul>`:''}
     ${state.bandLens==='sustainable'&&report.state!=='unrated'?`<p><b>Transferibilidad:</b> ${esc(report.transferability)}</p>`:''}
     </details>`:''}
  </div></div>`;
}

// M1.8_EXPLOIT_TIERS: ranks exploits globally; hero ratings are only evidence of compatibility.
function renderExploitView(){
 const pack=state.exploitPack;
 if(!pack)return;
 const band=state.bandPack.bands.find(b=>b.id===state.bandId);
 if(!band)return;
 $('#exploitBandName').textContent=band.label;
 const ordered=rankedExploits(pack,state.bandId);
 if(!ordered.some(e=>e.id===state.exploitId))state.exploitId=ordered[0]?.id||null;
 $('#exploitTierBoard').innerHTML=TIERS.map(t=>{
  const cards=ordered.filter(e=>e.tier===t);
  return `<div class="exploit-tier-row"><div class="exploit-tier-mark ${t}">${t}</div><div class="exploit-tier-cards">${cards.length?cards.map(e=>`<button type="button" class="exploit-chip" data-exploit="${esc(e.id)}" aria-pressed="${e.id===state.exploitId}">${esc(e.label)}</button>`).join(''):'<span class="muted">Sin exploits priorizados</span>'}</div></div>`;
 }).join('');
 const selected=ordered.find(e=>e.id===state.exploitId);
 if(!selected)return;
 $('#exploitFocusTitle').textContent=`${selected.tier} · ${selected.label}`;
 $('#exploitFocusDescription').textContent=selected.description;
 $('#exploitFocusReason').textContent='Por qué esta banda: '+selected.why;
 const matches=roleContextFits(state.model,state.roster,state.taxonomy,selected,band,state.fitPack);
 const roleTitles={vanguard:'Vanguard',duelist:'Duelist',strategist:'Strategist'};
 const levelTitles={high:'Alto',medium:'Medio',conditional:'Condicional'};
 const mechanicNames={'effective-ttk':'Effective TTK','conversion-reliability':'Conversion Reliability','independent-agency':'Independent Agency','counterplay-sensitivity':'Counterplay Sensitivity'};
 const profileButton=item=>{
  const hero=state.roster.heroes.find(h=>h.id===item.heroId);
  const initials=hero.name.split(/\s+|&/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase();
  const thumb=state.availableArt.has(hero.id)?`<img loading="lazy" src="./${esc(hero.portrait)}" alt="" />`:'';
  const chips=item.evidence.map(e=>`<span>${esc(e.kind==='mechanic'?(mechanicNames[e.id]||e.id):capName(e.id))}: ${e.score===null?'?':e.score}/5</span>`).join('');
  return `<button class="exploit-profile" type="button" data-exploit-hero="${esc(item.heroId)}" data-exploit-category="${esc(item.category)}" data-exploit-subrole="${esc(item.subroleId)}" title="Ver evaluación base de ${esc(item.name)}"><span class="mini-face"><span>${esc(initials)}</span>${thumb}</span><span class="exploit-profile-info"><span class="exploit-profile-name">${esc(item.name)}</span><span class="exploit-profile-meta">${esc(item.subroleLabel)} · ${esc(item.tier)} base</span><span class="mr-fit-evidence">${chips}</span>${item.reasons.length?`<span class="mr-fit-reason">${esc(item.reasons.join(' · '))}</span>`:''}</span></button>`;
 };
 const grouped=items=>FIT_LEVELS.map(level=>{const entries=items.filter(x=>x.level===level);return `<h5 class="mr-fit-heading" data-fit="${level}">${levelTitles[level]} · ${entries.length}</h5>${entries.length?`<div class="mr-fit-list">${entries.map(profileButton).join('')}</div>`:'<p class="exploit-role-empty">Sin perfiles con evidencia suficiente.</p>'}`;}).join('');
 $('#exploitRolePanels').innerHTML=['vanguard','duelist','strategist'].map(role=>{
  const entries=matches[role],confirmed=entries.filter(x=>!x.provisional),provisional=entries.filter(x=>x.provisional);
  return `<section class="exploit-role-panel"><h4>${roleTitles[role]} · ${confirmed.length} perfiles bloqueados</h4>${grouped(confirmed)}${provisional.length?`<details><summary>${provisional.length} perfil(es) provisionales</summary>${grouped(provisional)}</details>`:''}<p class="exploit-legend">Encaje hipotético por subrol, no tier de héroe ni probabilidad de victoria. Pulsa un perfil para revisar su evaluación.</p></section>`;
 }).join('');
}
function renderRankings(){
 renderBandSelector();
 const manual=state.rankingMode==='base';
 $('#modeBase').setAttribute('aria-pressed',String(manual));
 $('#modeExploits').setAttribute('aria-pressed',String(!manual));
 $('#view-rankings').classList.toggle('exploit-mode',!manual);
 $('#exploitView').hidden=manual;
 $('.ranking-layout').hidden=!manual;
 $('.tier-guide').hidden=!manual;
 $('#editor').hidden=!manual;
 $('#roleGuide').hidden=!manual;
 if(!manual){renderExploitView();return;}
 const roleGuide=ROLE_GUIDANCE[state.category];
 $('#roleGuide').innerHTML=`<strong>${esc(roleGuide.title)}:</strong> ${esc(roleGuide.description)}`;
 $$('.category-tab').forEach(b=>b.classList.toggle('active',b.dataset.category===state.category));
 const subs=state.taxonomy.subroles.filter(s=>s.category===state.category);
 $('#boards').innerHTML=subs.map((s,i)=>`<section class="subboard ${['main','off','flex'][i]}" data-subrole="${esc(s.id)}"><div class="board-head"><h3><i class="dot"></i>${esc(s.label)}</h3><small>Tier S → D</small></div><p class="subrole-guidance">${esc(SUBROLE_GUIDANCE[s.id]||'')}</p>${TIERS.map(t=>{
  const entries=state.model.assignments.filter(a=>a.subroleId===s.id&&a.tier===t);
  return `<div class="tier" data-tier="${t}" data-target-subrole="${esc(s.id)}" role="button" tabindex="0" aria-label="Asignar seleccionado a ${esc(s.label)}, tier ${t}"><div class="grade ${t}">${t}</div><div class="tier-items ${entries.length?'':'empty'}">${entries.map(a=>portrait(state.roster.heroes.find(h=>h.id===a.heroId),{locked:a.locked,subroleId:s.id})).join('')}</div></div>`;
 }).join('')}</section>`).join('');
 const pending=heroesForCategory(),q=$('#heroSearch').value.toLocaleLowerCase();let list=pending.filter(h=>h.name.toLocaleLowerCase().includes(q));
 $('#heroPool').innerHTML=list.map(h=>portrait(h,{pool:true})).join('')||`<p class="muted">${pending.length?'Sin resultados':'Todos los héroes elegibles ya tienen tier o N/A en los tres subroles.'}</p>`;
 const total=state.roster.heroes.filter(h=>h.categories.includes(state.category)).length;$('#poolInfo').textContent=`${pending.length} / ${total} héroes pendientes · Clasificados completamente: solo en los tableros.`;
 renderEditor();
}
function renderEditor(){
 const sel=state.selected;if(!sel){$('#editor').innerHTML='<div class="editor-empty">Selecciona un héroe del catálogo, después una fila S–D, para empezar. Puedes editar cada subrol independientemente.</div>';return;}
 const hero=state.roster.heroes.find(h=>h.id===sel.heroId), s=sr(sel.subroleId);
 if(!hero||!s||s.category!==state.category){state.selected=null;return renderEditor();}
 const a=assignment(state.model,sel.heroId,sel.subroleId),status=eligibility(state.model,sel.heroId,sel.subroleId),readOnly=state.model.origin==='reference';
 const disabled=a?.locked||readOnly;
 const peers=a?state.model.assignments.filter(x=>x.subroleId===sel.subroleId&&x.tier===a.tier):[];
 const orderPosition=a?peers.findIndex(x=>x.heroId===sel.heroId):-1;
 const current=a?.tier||'Pendiente';
 const pct=state.model.assignments.filter(x=>x.subroleId===s.id&&x.locked).length;
 const inference=inferPriorities(state.model,s.id,s.coreCapabilities);
 let metrics=s.coreCapabilities.map(id=>scoreRow(id,a,disabled)).join('');
 const bridgeCaps=extraVisibleCaps(s.id);
 const extra=state.taxonomy.capabilities.filter(c=>!s.coreCapabilities.includes(c.id)&&!bridgeCaps.includes(c.id));
 const flexBridge=s.id==='subrole.flex-dps'?`<div class="flex-bridge"><h4>Flex DPS · Cobertura parcial de Main y Off</h4>${FLEX_DPS_BRIDGE.map(x=>`<div class="bridge-label">${esc(x.label)} <small>· ${esc(x.description)}</small></div>${scoreRow(x.id,a,disabled)}`).join('')}<p class="hint">${esc(flexCoverageSummary(a).summary)} · Estas puntuaciones no sustituyen un tier Main/Off.</p></div>`:'';
 const more=state.expanded?`<div class="extended"><h4>Más capacidades (opcionales)</h4>${extra.map(c=>scoreRow(c.id,a,disabled)).join('')}<h4>Vulnerabilidades y dependencias adicionales</h4><div class="two-col"><div>${state.taxonomy.vulnerabilities.filter(v=>!s.suggestedVulnerabilities.includes(v.id)).map(v=>flagRow('vulnerabilities',v.id,a,disabled)).join('')}</div><div>${state.taxonomy.dependencies.filter(v=>!s.suggestedDependencies.includes(v.id)).map(v=>flagRow('dependencies',v.id,a,disabled)).join('')}</div></div><h4>Justificación (opcional)</h4><textarea id="noteInput" class="note" maxlength="2000" ${disabled?'disabled':''}>${esc(a?.note||'')}</textarea><label class="title-sm">Confianza <select id="confidenceInput" class="input select-mini" ${disabled?'disabled':''}>${opt('','Sin indicar',a?.confidence||'')}${['low','medium','high'].map(x=>opt(x,{low:'Baja',medium:'Media',high:'Alta'}[x],a?.confidence)).join('')}</select></label></div>`:'';
 $('#editor').innerHTML=`
 <div class="editor-top"><div class="big-icon">${esc(hero.name.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase())}</div><div><h3>Evaluación rápida · ${esc(hero.name)}</h3><p>${esc(s.label)} · Tier <b>${esc(current)}</b> · ${a?.locked?'Bloqueado':status==='ineligible'?'N/A':'Editable / sin evaluar'}</p></div><div class="editor-badge"><span class="badge ${a?.locked?'good':'none'}">${a?.locked?'🔒 Confirmado':a?'Borrador':'Sin clasificar'}</span></div></div>
 <div class="editor-body"><div class="editor-col"><h4>Asignación funcional</h4><p>Selecciona un tier en la columna de ${esc(s.label)}. La clasificación puede guardarse sin Likert.</p><div class="detail"><strong>Tier ${esc(current)}</strong>${status==='ineligible'?'<span class="mark-na">N/A explícito</span>':'<span class="muted">No hay penalización por datos incompletos.</span>'}</div><div class="detail"><strong>Prioridades del subrol <span class="badge none">Exploratorio</span></strong><p>${inference.observations} perfiles completos y bloqueados · ${inference.pairs} pares entre tiers · ${inference.withinPairs} pares dentro del tier</p><p>${inference.observations<2?'Sin comparaciones suficientes':inference.signals.map(x=>`${esc(capName(x.capId))}: <b>tiers</b> ${x.agree} favor / ${x.disagree} contra · <b>mismo tier</b> ${x.intraAgree} favor / ${x.intraDisagree} contra`+(inference.weights?' · <b>'+(100*inference.weights[x.capId]).toFixed(1)+'%</b> descriptivo':'' )).join('<br>')}</p><p class="hint">El orden de izquierda a derecha entre perfiles bloqueados cuenta como preferencia intratier. Cuando se estiman pesos, la señal entre tiers domina (80 %) y la intratier complementa (20 %). Los empates Likert no aportan preferencia; los pesos no cambian los tiers y no son evidencia del meta real.</p></div></div>
 <div class="editor-col"><h4>Likert sugeridos · 1 a 5 <span class="muted">(opcional)</span></h4>${metrics}${flexBridge}<p class="hint">Una selección es la evaluación declarada. «N/A» no es lo mismo que no haber evaluado.</p>${mechanicsPanel(hero,s,a,disabled)}</div>
 <div class="editor-col"><h4>Vulnerabilidades</h4>${s.suggestedVulnerabilities.map(id=>flagRow('vulnerabilities',id,a,disabled)).join('')}<h4 style="margin-top:13px">Dependencias</h4>${s.suggestedDependencies.map(id=>flagRow('dependencies',id,a,disabled)).join('')}<p class="hint">? = desconocido; Sí = presente; No = ausente.</p></div></div>
 ${more}
 <div class="editor-actions">${a?`<span class="tier-order-label">Orden ${orderPosition+1} de ${peers.length} en ${esc(a.tier)}</span><button class="btn outline small" data-action="moveEarlier" ${readOnly||orderPosition<=0?'disabled':''} aria-label="Mover antes dentro del mismo tier">← Antes</button><button class="btn outline small" data-action="moveLater" ${readOnly||orderPosition>=peers.length-1?'disabled':''} aria-label="Mover después dentro del mismo tier">Después →</button>`:''}<button class="btn outline" data-action="toggleExtra">${state.expanded?'− Ocultar opciones':'+ Más capacidades y restricciones'}</button>${a?`<button class="btn soft" data-action="save">Guardar cambios</button><button class="btn primary" data-action="toggleLock" ${readOnly?'disabled':''}>${a.locked?'Desbloquear':'🔒 Bloquear tier'}</button><button class="btn negative" data-action="remove" ${a.locked||readOnly?'disabled':''}>Quitar de ${esc(s.label)}</button>`:''}<button class="btn outline" data-action="toggleNA" ${disabled?'disabled':''}>${status==='ineligible'?'Quitar N/A':'Marcar N/A'}</button><span class="hint">Cambios guardados localmente · Exporta JSON para respaldar</span></div>`;
}
function scoreRow(id,a,disabled){const v=a?.ratings[id],score=v?.state==='rated'?v.score:0,na=v?.state==='not_applicable';return `<div class="score-row"><span class="metric" title="${esc(state.taxonomy.capabilities.find(c=>c.id===id)?.definition||'')}">${esc(capName(id))}</span><div class="score-btns">${[1,2,3,4,5].map(i=>`<button class="score-btn ${score===i?'on':''}" data-score="${i}" data-cap="${esc(id)}" ${!a||disabled?'disabled':''} aria-label="${esc(capName(id))}: ${i} de 5">${i}</button>`).join('')}<button class="score-btn ${na?'na':''}" data-score="na" data-cap="${esc(id)}" ${!a||disabled?'disabled':''} title="No aplicable">N/A</button><button class="score-btn" data-score="unknown" data-cap="${esc(id)}" ${!a||disabled?'disabled':''} title="Sin evaluar">×</button></div></div>`;}
function flagRow(kind,id,a,disabled){const v=a?.[kind]?.[id]||'unknown';return `<label class="flag-row"><span>${esc(flagName(kind,id))}</span><select data-flag="${esc(kind)}" data-flag-id="${esc(id)}" ${!a||disabled?'disabled':''}>${opt('unknown','? Sin evaluar',v)}${opt('present','Sí',v)}${opt('absent','No',v)}</select></label>`;}
function handleTier(heroId,subroleId,tier,position=null){
 const a=assignment(state.model,heroId,subroleId);
 try{
  if(!a||a.tier!==tier){
   setTier(state.model,heroId,subroleId,tier,state.roster,state.taxonomy);
   // En otro tier, el héroe llega al final a menos que se suelte antes/después de otro.
   placeWithinTier(state.model,heroId,subroleId,position?.relativeToHeroId||null,position?.placement||'end');
  }else if(position){
   // Permite reordenar un perfil bloqueado sin cambiar tier, Likert ni restricciones.
   placeWithinTier(state.model,heroId,subroleId,position.relativeToHeroId||null,position.placement||'end');
  }
  state.selected={heroId,subroleId};state.expanded=false;persist();renderRankings();
  notify(`Posición actualizada: ${displayName(heroId)} · ${sr(subroleId).label} · ${tier}`);
 }catch(e){notify(e.message);if(a?.locked)pick(heroId,subroleId);}
}
function renderOverview(){const m=state.model,ranked=m.assignments.length,locked=m.assignments.filter(a=>a.locked).length,complete=m.assignments.filter(a=>sr(a.subroleId)?.coreCapabilities.every(c=>a.ratings[c]?.state==='rated')).length;
 $('#overviewBody').innerHTML=`<div class="stats"><div class="stat"><strong>${ranked}</strong><small>Asignaciones Hero × Subrole</small></div><div class="stat"><strong>${locked}</strong><small>Tiers confirmados</small></div><div class="stat"><strong>${complete}</strong><small>Perfiles con tres Likert</small></div><div class="stat"><strong>${state.compositions.length}</strong><small>Composiciones guardadas</small></div></div><div class="two-col"><div class="panel"><h3>Modelo activo: ${esc(m.title)}</h3><p class="muted">Parche: ${esc(m.patchId)} · Revisión ${m.revision} · ${m.origin==='reference'?'Referencia de solo lectura':'Personal editable'}</p><p>Los rankings expresan tu criterio. Una clasificación sin perfil no se usa para inferir prioridades.</p><div class="toolbar"><input id="modelTitleInput" class="input" maxlength="150" value="${esc(m.title)}" ${m.origin==='reference'?'disabled':''} aria-label="Título del modelo"/><button class="btn soft" id="renameModel" ${m.origin==='reference'?'disabled':''}>Renombrar</button><button class="btn outline" id="exportModel">Exportar modelo v0.8</button><button class="btn primary" data-nav="rankings">Abrir rankings</button></div></div><div class="panel"><h3>Estado de confianza</h3><p>Los pesos por subrol son asociaciones descriptivas. La validación de prioridades y las sinergias reales requieren más evidencia y reglas versionadas.</p><div class="disclaimer">El roster es una referencia de octubre de 2026. No incluye ratings reales de temporada.</div></div></div>`;}
function renderComposition(){const c=state.currentComp;if(!c)return;$('#compTitle').value=c.title;
 $('#compSlots').innerHTML=c.slots.map((slot,i)=>{
  const hero=state.roster.heroes.find(h=>h.id===slot.heroId);
  const subs=hero?state.taxonomy.subroles.filter(s=>compatible(hero,s)):[];
  return `<div class="comp-slot"><h3>PLAYER ${String(i+1).padStart(2,'0')} · ${esc(slot.subroleId?sr(slot.subroleId)?.label:'Sin función')}</h3><label>Héroe</label><select class="input" data-comp-slot="${i}">${opt('','— Seleccionar —',slot.heroId)}${state.roster.heroes.map(h=>opt(h.id,h.name,slot.heroId)).join('')}</select><label>Función asignada</label><select class="input" data-comp-sub="${i}" ${hero?'':'disabled'}>${opt('','— Sin asignar —',slot.subroleId)}${subs.map(s=>opt(s.id,s.label,slot.subroleId)).join('')}</select></div>`;
 }).join('');
 renderCompAnalysis();renderSavedComps();
}
function renderCompAnalysis(){const c=state.currentComp,ids=c.slots.filter(s=>s.heroId).map(s=>s.heroId);const dup=ids.length!==new Set(ids).size;const a=compositionAnalysis(c,state.model);
 $('#compAnalysis').innerHTML=`<h3>Diagnóstico funcional <span class="badge">Preliminar</span></h3><p class="muted">${a.slots}/6 plazas con héroe y función · ${a.profiles} perfiles evaluables</p>${dup?'<div class="disclaimer">Hay héroes duplicados: la composición no se puede guardar.</div>':''}<h4>Cobertura registrada</h4>${a.functions.map(f=>`<div class="detail"><strong>${esc(labels[f.name])}: <span class="badge ${f.state==='evidenced'?'good':'none'}">${f.state==='evidenced'?'Evidencia funcional':'Desconocida'}</span></strong><p>${f.sources.length?f.sources.map(x=>`${esc(displayName(x.heroId))} · ${esc(capName(x.cap))} ${x.score}/5`).join(' · '):'No existe puntuación suficiente. No implica ausencia de capacidad.'}</p></div>`).join('')}<h4>Win conditions potenciales</h4>${a.chains.map(x=>`<div class="detail"><strong>${esc(x.name)} <span class="badge ${x.status==='potential'?'warning':'none'}">${x.status==='potential'?'Potencial · no confirmada':'No demostrada'}</span></strong><p>${x.missing.length?'Faltan evaluaciones de: '+x.missing.map(capName).map(esc).join(', '):'Se identifican capacidades requeridas, pero faltan datos de alcance, ventanas y objetivos.'}</p></div>`).join('')}<h4>Dependencias compartidas</h4>${a.shared.length?a.shared.map(s=>`<div class="detail">${esc(flagName('dependencies',s.dependencyId))} · ${s.claimants} demandantes · contención posible, no confirmada</div>`).join(''):'<p class="muted">No se han registrado dependencias compartidas. Puede faltar información.</p>'}<p class="disclaimer">Sin habilidades curadas por parche, el sistema no confirma sinergias ni recursos simultáneos a partir de Likert.</p>`;
}
function renderSavedComps(){$('#savedComps').innerHTML=`<h3>Composiciones guardadas (${state.compositions.length})</h3>${state.compositions.length?state.compositions.map(c=>`<div class="detail"><strong>${esc(c.title)}</strong><p>${c.slots.map(s=>displayName(s.heroId)).join(' · ')}</p><button class="btn small soft" data-load-comp="${esc(c.id)}">Editar copia</button> <button class="btn small negative" data-remove-comp="${esc(c.id)}">Eliminar</button></div>`).join(''):'<div class="empty-state">Todavía no hay composiciones guardadas. Completa seis plazas y pulsa Guardar.</div>'}`;}
function renderMatchup(){const selections=state.compositions.map(c=>opt(c.id,c.title,''));const priorA=$('#teamA').value,priorB=$('#teamB').value;
 $('#teamA').innerHTML=opt('','— Composición A —','')+selections.join('');$('#teamB').innerHTML=opt('','— Composición B —','')+selections.join('');
 if(state.compositions.some(c=>c.id===priorA))$('#teamA').value=priorA;
 if(state.compositions.some(c=>c.id===priorB))$('#teamB').value=priorB;
 $('#matchupBody').innerHTML='<div class="empty-state">Selecciona dos composiciones guardadas para generar un análisis bidireccional basado únicamente en información evaluada.</div>';
}
function runMatchup(){const a=state.compositions.find(c=>c.id===$('#teamA').value),b=state.compositions.find(c=>c.id===$('#teamB').value);if(!a||!b||a.id===b.id)return notify('Selecciona dos composiciones diferentes.');
 const r=matchupAnalysis(a,b,state.model);
 $('#matchupBody').innerHTML=`<h3>${esc(a.title)} vs. ${esc(b.title)}</h3><p class="disclaimer">Sin geometría, cooldowns, metadatos de habilidades o evaluación de perfiles completos, no se infiere quién gana.</p><div class="two-col"><div><h3>Equipo A → B</h3>${r.teamA.map(x=>`<div class="detail"><strong>${esc(x.name)} <span class="badge ${x.status==='contested-potential'?'warning':'none'}">${x.status==='contested-potential'?'Potencialmente disputada':'Datos insuficientes'}</span></strong><p>${esc(x.reason)}</p></div>`).join('')}</div><div><h3>Equipo B → A</h3>${r.teamB.map(x=>`<div class="detail"><strong>${esc(x.name)} <span class="badge ${x.status==='contested-potential'?'warning':'none'}">${x.status==='contested-potential'?'Potencialmente disputada':'Datos insuficientes'}</span></strong><p>${esc(x.reason)}</p></div>`).join('')}</div></div>`;
}
function renderRules(){$('#rulesBody').innerHTML=`<div class="rule-grid"><div class="panel"><h3>Jerarquía metodológica</h3><p>Hero × Subrole × Model × Patch es la unidad de evaluación. El tier es una decisión humana y no una suma de Likert. Un mismo héroe admite distintas posiciones Main/Off/Flex.</p><p>Escala 1–5: marginal, limitada, funcional, fuerte y excepcional. La capacidad sin evaluar no equivale a 1/5 ni a cero.</p><p>N/A es una exclusión explícita; sin clasificación es pendiente.</p></div><div class="panel"><h3>Consistency & Priority</h3><p>Las advertencias de dominancia comparan únicamente evaluaciones completas y bloqueadas del mismo subrol, sin convertirlas en verdades del meta.</p><p>La asociación por pares utiliza preferencias entre tiers y, de forma secundaria, el orden de izquierda a derecha dentro del mismo tier. Solo compara perfiles bloqueados con los tres Likert comunes evaluados. Los pesos exploratorios combinan 80 % de la señal entre tiers y 20 % intratier cuando ambas existen; reordenar puede cambiar estos pesos, nunca las posiciones S–D.</p><p>Con un roster pequeño no se impone una muestra n≥20 ni se reclaman pesos confiables. El orden de inserción también es visible: revisa el orden del tier antes de bloquear para que exprese tu preferencia deliberada.</p></div><div class="panel"><h3>Composition & Matchup</h3><p>Los módulos de cobertura y win conditions usan solo capacidades puntuadas, sin inventar alcance, cooldowns, disponibilidad de recursos o coincidencia de objetivos. Las reglas específicas de habilidades y Team-Ups quedan pendientes.</p><p>El análisis contextual no estima probabilidades de victoria ni penaliza composiciones distintas de 2–2–2. Las cuatro cualidades mecánicas son Likert del autor. El rulepack de bandas v1.0 formula hipótesis explícitas; no genera tiers alternativos ni probabilidades de victoria.</p></div><div class="panel"><h3>Documentos y procedencia</h3><p><a href="./docs/Documento_Maestro_v2.0.pdf" target="_blank" rel="noopener">Documento Maestro v2.0 (PDF)</a></p><p><a href="./docs/mockup_tres_subroles.png" target="_blank" rel="noopener">Referencia visual: tres subroles simultáneos</a></p><p><a href="./data/roster.sources.md" target="_blank" rel="noopener">Procedencia del roster</a></p><p><a href="./legacy/v0.8/README.md" target="_blank" rel="noopener">Contratos originales v0.8</a></p></div><div class="panel"><h3>Datos personales</h3><p>Los respaldos v0.8 se migran al formato v0.9 sin perder tiers, locks, ratings ni orden. Los datos se guardan exclusivamente en localStorage y pueden perderse al borrar datos del navegador. No se sincronizan entre equipos. Exportar/Importar crea respaldo manual.</p><p><button id="newEmptyModel" class="btn outline">Crear modelo vacío</button> <button id="forkButton" class="btn soft" ${state.model.origin==='personal'?'disabled':''}>Crear copia personal</button></p></div><div class="panel"><h3>Pendientes de implementación</h3><p>Retratos Lord autorizados y locales; catálogo real de habilidades por parche; ventanas, recursos, Team-Ups; avisos ampliados; pruebas end-to-end y mejoras de accesibilidad; generación/exportación de reportes persistentes.</p><p>El catálogo v0.8 original usa categoría única. El runtime añade compatibilidad multirrol para Deadpool sin alterar ese contrato; pendiente versionar una evolución del esquema.</p></div></div>`;}
function setPage(name){state.activeView=name;$$('.view').forEach(v=>v.hidden=v.id!==`view-${name}`);$$('.nav').forEach(b=>b.classList.toggle('active',b.dataset.page===name));if(name==='overview')renderOverview();if(name==='rankings')renderRankings();if(name==='composition')renderComposition();if(name==='matchup')renderMatchup();if(name==='rules')renderRules();}
function exportBackup(){const backup={kind:'tier-builder-backup',backupVersion:'1.0.0',exportedAt:new Date().toISOString(),rosterVersion:state.roster.rosterVersion,model:state.model,compositions:state.compositions,contractCompositions:state.compositions.map(c=>toV08Composition(c,state.model)).filter(Boolean)};download(backup,'marvel-rivals-tier-builder-backup.json');}
function download(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}
function validateCompositions(list,m){
 if(!Array.isArray(list))return ['Composiciones inválidas'];
 return list.flatMap((c,i)=>validateCompositionDraft(c,m,state.roster,state.taxonomy).map(e=>`Composición ${i+1}: ${e}`));
}

async function handleImport(file){try{if(file.size>2000000)throw new Error('El archivo supera 2 MB.');const input=JSON.parse(await file.text());let model,comps=[];
 if(input.kind==='tier-builder-backup'){model=input.model;comps=input.compositions||[];}else if(input.kind==='model')model=input;else throw new Error('Se espera un modelo v0.8/v0.9 o respaldo de Tier Builder.');
 model=migrateModelToV09(model);const errors=[...validateModel(model,state.roster,state.taxonomy,defaultPatch),...validateCompositions(comps,model)];if(errors.length)throw new Error(errors.slice(0,4).join(' · '));
 if(!confirm('¿Reemplazar el trabajo local por este archivo? Antes puedes exportar un respaldo del modelo actual.'))return;
 state.model=clone(model);state.compositions=clone(comps);state.currentComp=newComposition(state.model);state.selected=null;persist();setPage('rankings');notify('Archivo importado y validado.');
 }catch(e){notify('Importación rechazada: '+e.message);}finally{$('#fileInput').value='';}}
function modalWarning(warnings,cb){const other=warnings.map(w=>`${esc(displayName(w.otherHeroId))} (Tier ${esc(w.otherTier)})`).join(', ');$('#confirmBody').innerHTML=`<h3>Advertencia de coherencia estructural</h3><p>La clasificación difiere de al menos un perfil bloqueado que domina en las ${warnings[0].comparedCapabilities} dimensiones comparadas: <b>${other}</b>.</p><p class="disclaimer">Este contraste no demuestra que tu tier esté mal. Pueden existir sinergias o circunstancias no evaluadas. La decisión es tuya.</p>`;const dlg=$('#confirmModal');dlg.showModal();$('#approveModal').onclick=()=>{dlg.close();cb();};}
function bindUI(){
 $('#mainNav').addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(b)setPage(b.dataset.page);});
 $('#importBtn').onclick=()=>$('#fileInput').click();$('#fileInput').onchange=e=>{const f=e.target.files?.[0];if(f)handleImport(f);};$('#exportBtn').onclick=exportBackup;
 $('#heroSearch').addEventListener('input',renderRankings);
 $('#bandSelect').onchange=e=>{state.bandId=e.target.value;renderRankings();};
 $('#bandLens').onchange=e=>{state.bandLens=e.target.value;renderRankings();};
 $('#modeBase').onclick=()=>{state.rankingMode='base';renderRankings();};
 $('#modeExploits').onclick=()=>{state.rankingMode='exploits';renderRankings();};
 $('#exploitTierBoard').addEventListener('click',e=>{const btn=e.target.closest('[data-exploit]');if(btn){state.exploitId=btn.dataset.exploit;renderExploitView();}});
 $('#exploitRolePanels').addEventListener('click',e=>{const btn=e.target.closest('[data-exploit-hero]');if(!btn)return;state.category=btn.dataset.exploitCategory;state.selected={heroId:btn.dataset.exploitHero,subroleId:btn.dataset.exploitSubrole};state.rankingMode='base';state.expanded=false;renderRankings();$('#editor').scrollIntoView({behavior:'smooth',block:'start'});});

 $$('.category-tab').forEach(b=>b.onclick=()=>{state.category=b.dataset.category;state.selected=null;state.expanded=false;$('#heroSearch').value='';renderRankings();});
 $('#boards').addEventListener('click',e=>{const p=e.target.closest('.portrait');if(p){pick(p.dataset.hero,p.dataset.sourceSubrole);return;}const row=e.target.closest('.tier');if(!row)return;if(!state.selected)return notify('Primero selecciona un héroe del catálogo.');handleTier(state.selected.heroId,row.dataset.targetSubrole,row.dataset.tier);});
 $('#heroPool').addEventListener('click',e=>{const p=e.target.closest('.portrait');if(p)pick(p.dataset.hero,null);});
 $('#heroPool').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){const p=e.target.closest('.portrait');if(p){e.preventDefault();pick(p.dataset.hero,null);}}});
 $('#boards').addEventListener('keydown',e=>{if(e.target.closest('[data-reorder-placement]'))return;if(e.key==='Enter'||e.key===' '){const p=e.target.closest('.portrait');if(p){e.preventDefault();pick(p.dataset.hero,p.dataset.sourceSubrole);return;}const row=e.target.closest('.tier');if(row&&state.selected){e.preventDefault();handleTier(state.selected.heroId,row.dataset.targetSubrole,row.dataset.tier);}}});
 bindPointerReorder({boards:$('#boards'),pool:$('#heroPool'),onDrop:handleTier});
 $('#boards').addEventListener('click',e=>{const b=e.target.closest('[data-reorder-placement]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();const p=b.closest('.portrait'),row=b.closest('.tier');if(!state.selected||!p||!row||state.selected.heroId===p.dataset.hero)return;handleTier(state.selected.heroId,row.dataset.targetSubrole,row.dataset.tier,{relativeToHeroId:p.dataset.hero,placement:b.dataset.reorderPlacement});},true);
 $('#editor').addEventListener('click',e=>{
  const sel=state.selected;if(!sel)return;
  const score=e.target.closest('[data-score]');if(score){try{const s=score.dataset.score,kind=s==='na'?'not_applicable':s==='unknown'?'unknown':'rated',n=s==='na'||s==='unknown'?null:Number(s);if(score.dataset.mech)setMechanicRating(state.model,sel.heroId,sel.subroleId,score.dataset.mech,kind,n);else updateRating(state.model,sel.heroId,sel.subroleId,score.dataset.cap,kind,n,state.taxonomy);persist();renderEditor();}catch(x){notify(x.message);}return;}
  const b=e.target.closest('[data-action]');if(!b)return;
  const action=b.dataset.action,a=assignment(state.model,sel.heroId,sel.subroleId);
  try{
   if(action==='moveEarlier'||action==='moveLater'){
    const moved=stepWithinTier(state.model,sel.heroId,sel.subroleId,action==='moveEarlier'?-1:1);
    if(moved){persist();renderRankings();notify('Orden intratier guardado.');}
    return;
   }
   if(action==='toggleExtra'){state.expanded=!state.expanded;renderEditor();return;}
   if(action==='save'){persist();notify('Cambios guardados en este navegador. Exporta un respaldo si deseas conservarlos fuera de él.');return;}
   if(action==='toggleLock'){
    const apply=()=>{lockAssignment(state.model,sel.heroId,sel.subroleId,!a.locked);persist();renderRankings();notify(a.locked?'Evaluación confirmada.':'Evaluación desbloqueada.');};
    if(!a.locked){const w=dominanceWarnings(state.model,a,sr(sel.subroleId).coreCapabilities);if(w.length)return modalWarning(w,apply);}apply();return;
   }
   if(action==='remove'){removeAssignment(state.model,sel.heroId,sel.subroleId);persist();renderRankings();notify('Asignación retirada.');return;}
   if(action==='toggleNA'){if(eligibility(state.model,sel.heroId,sel.subroleId)==='ineligible')clearNA(state.model,sel.heroId,sel.subroleId);else markNA(state.model,sel.heroId,sel.subroleId,state.roster,state.taxonomy);persist();renderRankings();return;}
  }catch(x){notify(x.message);}
 });
 $('#editor').addEventListener('change',e=>{const sel=state.selected;if(!sel)return;try{
  const f=e.target.closest('[data-flag]');if(f){updateFlag(state.model,sel.heroId,sel.subroleId,f.dataset.flag,f.dataset.flagId,f.value,state.taxonomy);persist();return;}
  const a=assignment(state.model,sel.heroId,sel.subroleId);if(!a||a.locked)throw new Error('La evaluación no está editable');
  if(e.target.id==='noteInput'){a.note=e.target.value;state.model.revision++;persist();}
  if(e.target.id==='confidenceInput'){if(e.target.value)a.confidence=e.target.value;else delete a.confidence;state.model.revision++;persist();}
 }catch(x){notify(x.message);}});
 $('#compTitle').oninput=e=>{state.currentComp.title=e.target.value;};
 $('#compSlots').addEventListener('change',e=>{
  const index=Number(e.target.dataset.compSlot??e.target.dataset.compSub);if(!Number.isInteger(index)||index<0||index>5)return;
  const slot=state.currentComp.slots[index];
  if('compSlot'in e.target.dataset){slot.heroId=e.target.value||null;const h=state.roster.heroes.find(x=>x.id===slot.heroId);if(!compatible(h,sr(slot.subroleId)))slot.subroleId=state.taxonomy.subroles.find(s=>compatible(h,s))?.id||null;}
  else slot.subroleId=e.target.value||null;renderComposition();
 });
 $('#exampleComp').onclick=()=>{const heroes=['Magneto','Venom','Hela','Elsa Bloodstone','Luna Snow','Mantis'];const roles=['subrole.main-tank','subrole.off-tank','subrole.main-dps','subrole.off-dps','subrole.main-support','subrole.off-support'];state.currentComp.slots=heroes.map((name,i)=>({slot:i+1,heroId:state.roster.heroes.find(h=>h.name===name)?.id||null,subroleId:roles[i]}));state.currentComp.title='Ejemplo de composición — sin evaluaciones';renderComposition();notify('Solo se rellenaron los nombres; no se atribuyó ningún tier o capacidad.');};
 $('#saveComp').onclick=()=>{const c=state.currentComp,ids=c.slots.map(x=>x.heroId);const errors=validateCompositionDraft(c,state.model,state.roster,state.taxonomy);if(errors.length)return notify('No se puede guardar: '+errors[0]);c.title=($('#compTitle').value||'Composición sin título').trim();const cloneComp=clone(c);cloneComp.id='comp.local.'+Date.now();cloneComp.modelRevision=state.model.revision;state.compositions.push(cloneComp);persist();renderSavedComps();notify('Composición guardada.');};
 $('#savedComps').onclick=e=>{const del=e.target.closest('[data-remove-comp]'),load=e.target.closest('[data-load-comp]');if(del){if(confirm('¿Eliminar esta composición guardada?')){state.compositions=state.compositions.filter(x=>x.id!==del.dataset.removeComp);persist();renderSavedComps();}}else if(load){const c=state.compositions.find(x=>x.id===load.dataset.loadComp);if(c){state.currentComp=clone(c);renderComposition();notify('Se cargó una copia editable. Guardar creará una nueva versión.');}}};
 $('#analyzeMatchup').onclick=runMatchup;
 $('#view-rules').onclick=e=>{if(e.target.closest('#newEmptyModel')){if(confirm('¿Crear modelo vacío? Exporta antes el trabajo actual; se borrarán los datos locales.')){state.model=newModel(defaultPatch);state.compositions=[];state.currentComp=newComposition(state.model);state.selected=null;persist();setPage('rankings');notify('Modelo nuevo creado.');}}
 if(e.target.closest('#forkButton')&&state.model.origin==='reference'){state.model=clone(state.model);state.model.origin='personal';state.model.forkedFrom={modelId:state.model.id,revision:state.model.revision};state.model.id='model.personal.fork';state.model.title+=' (copia personal)';state.model.revision=0;state.compositions=[];persist();setPage('rankings');}};
 $('#view-overview').onclick=e=>{const b=e.target.closest('[data-nav]');if(b)setPage(b.dataset.nav);
  if(e.target.closest('#exportModel'))download(state.model,'marvel-rivals-model-v09.json');
  if(e.target.closest('#renameModel')&&state.model.origin==='personal'){const title=$('#modelTitleInput').value.trim();if(!title)return notify('El título no puede estar vacío');state.model.title=title;state.model.revision++;state.model.updatedAt=new Date().toISOString();persist();renderOverview();notify('Modelo renombrado.');}
 };
 $('#cancelModal').onclick=()=>$('#confirmModal').close();
}
async function init(){try{
 const [r,t,manifest,bandPack,exploitPack,fitPack]=await Promise.all([fetch('./data/roster.reference.json').then(x=>{if(!x.ok)throw new Error('roster');return x.json();}),fetch('./data/taxonomy.json').then(x=>{if(!x.ok)throw new Error('taxonomía');return x.json();}),fetch('./assets/heroes/manifest.json').then(x=>x.json()).catch(()=>({heroIds:[]})),fetch('./data/rank-bands.v10.json').then(x=>{if(!x.ok)throw new Error('reglas de bandas');return x.json();}),fetch('./data/exploits.v1.json').then(x=>{if(!x.ok)throw new Error('tiers de exploits');return x.json();}),fetch('./data/exploit-fit.v1.json').then(x=>{if(!x.ok)throw new Error('encaje de exploits');return x.json();})]);state.fitPack=fitPack;const bandErrors=validateBandV16Rulepack(bandPack);if(bandErrors.length)throw new Error('Reglas por banda inválidas: '+bandErrors[0]);const exploitErrors=validateExploitPack(exploitPack,bandPack,t);if(exploitErrors.length)throw new Error('Exploits inválidos: '+exploitErrors[0]);state.exploitPack=exploitPack;state.bandPack=bandPack;state.roster=r;state.taxonomy=t;state.availableArt=new Set(manifest.heroIds||[]);
 let saved;try{saved=JSON.parse(localStorage.getItem(STORE_KEY));}catch{}
 let candidate=saved?.model,migrationError=null;try{if(candidate)candidate=migrateModelToV09(candidate);}catch(err){migrationError=err.message;}const errors=candidate&&!migrationError?validateModel(candidate,r,t,defaultPatch):migrationError?[migrationError]:[];
 state.model=candidate&&!errors.length?candidate:newModel(defaultPatch);
 if(candidate&&errors.length)notify('Respaldo local incompatible, no fue sobrescrito: '+errors[0]);
 const comps=Array.isArray(saved?.compositions)?saved.compositions:[];
 state.compositions=candidate&&!errors.length&&!validateCompositions(comps,state.model).length?comps:[];
 state.currentComp=newComposition(state.model);bindUI();setPage('rankings');
 }catch(e){document.querySelector('.main').innerHTML=`<div class="disclaimer">No se pudo cargar la aplicación: ${esc(e.message)}. Para ejecutar localmente usa un servidor HTTP, por ejemplo <code>python -m http.server 8000</code>, y entra en http://localhost:8000/ . GitHub Pages la servirá por HTTP automáticamente.</div>`;}}
init();
