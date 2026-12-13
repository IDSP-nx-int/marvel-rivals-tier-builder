/** M2.1.1: presentación ordinal; no cambia las reglas del motor ni el modelo. */
const roleOrder=['vanguard','duelist','strategist'];
export function orderedPlayers(players){
 const order=p=>{const n=roleOrder.indexOf(p.category??p.role);return n<0?3:n;};
 return [...players].sort((a,b)=>order(a)-order(b));
}
export function impact(p){
 const kinds=new Set(p.gains.filter(g=>g.kind!=='job').map(g=>g.kind));
 if(!kinds.size||p.verdict==='hold')return 1;
 if(p.verdict==='tradeoff'||p.costs.length)return 2;
 if(p.verdict!=='consider'||p.unknowns.length||p.gains.some(g=>!g.locked))return 3;
 return (kinds.has('answer')||kinds.has('risk'))&&kinds.size>=2?5:4;
}
export const impactLabel={1:'Sin ventaja específica',2:'Con costo táctico',3:'Por verificar',4:'Mejora documentada',5:'Mejora prioritaria'};
export function recommendationRows(report,subrole=''){
 if(report.insufficient)return [];
 const candidates=report.candidates.filter(p=>p.kind==='swap'&&(!subrole||p.subroleId===subrole)&&impact(p)>1);
 // Stable ties retain the engine order. One card per hero; filtering occurs before deduplication.
 candidates.sort((a,b)=>impact(b)-impact(a));
 const seen=new Set();return candidates.filter(p=>{if(seen.has(p.heroId))return false;seen.add(p.heroId);return true;});
}
export function actionHint(p,enemy,own){
 const gain=p.gains.find(g=>g.kind==='answer')??p.gains.find(g=>g.kind==='risk')??p.gains.find(g=>g.kind==='supply')??p.gains.find(g=>g.kind==='plan')??p.gains.find(g=>g.kind==='target');
 if(!gain)return '';
 if(gain.kind==='answer')return enemy.plans.find(plan=>gain.detail.includes(plan.name))?.defend??'Reserva la respuesta para la amenaza identificada.';
 if(gain.kind==='plan')return own.plans.find(plan=>gain.detail.includes(plan.name))?.attack??'Coordina la cadena de capacidades con tus aliados.';
 if(gain.kind==='risk')return 'Reduce la exposición indicada; conserva una salida al disputar el ángulo.';
 if(gain.kind==='supply')return 'Reserva el recurso indicado para el aliado que lo necesita.';
 return 'Prioriza el objetivo indicado cuando exista una ventana segura de presión.';
}
