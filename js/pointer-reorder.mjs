// Pointer reorder: native HTML5 drag disabled only on ranking portraits.
export function dropPosition(heroId,targetHeroId,x,left,width){if(!targetHeroId)return {placement:'end'};if(targetHeroId===heroId)return null;return {relativeToHeroId:targetHeroId,placement:x<left+width/2?'before':'after'};}
export function bindPointerReorder({boards,pool,onDrop}){
 let drag=null,suppress=false;
 const clear=()=>{boards.querySelectorAll('.over,.drop-before,.drop-after').forEach(el=>el.classList.remove('over','drop-before','drop-after'));document.body.classList.remove('mr-pointer-drag');};
 const cancel=()=>{drag=null;clear();};
 const targetAt=(x,y)=>{const el=document.elementFromPoint(x,y),row=el?.closest('.tier');if(!row||!boards.contains(row))return null;const p=el.closest('.portrait');const rect=p?.getBoundingClientRect();return {row,p,position:dropPosition(drag.heroId,p?.dataset.hero,x,rect?.left,rect?.width)};};
 document.addEventListener('pointerdown',()=>{suppress=false;},true);
 for(const root of [boards,pool]){
  root.addEventListener('dragstart',e=>{if(e.target.closest('.portrait'))e.preventDefault();});
  root.addEventListener('pointerdown',e=>{if(!['mouse','pen'].includes(e.pointerType)||e.button!==0||!e.isPrimary||e.target.closest('[data-reorder-placement]'))return;const p=e.target.closest('.portrait');if(!p)return;drag={id:e.pointerId,heroId:p.dataset.hero,x:e.clientX,y:e.clientY,active:false};});
 }
 document.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;if(e.buttons===0){cancel();return;}if(!drag.active&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;drag.active=true;e.preventDefault();clear();document.body.classList.add('mr-pointer-drag');const t=targetAt(e.clientX,e.clientY);if(t){t.row.classList.add('over');if(t.p&&t.position)t.p.classList.add('drop-'+t.position.placement);}}, {passive:false});
 document.addEventListener('pointerup',e=>{if(!drag||e.pointerId!==drag.id)return;const active=drag.active,heroId=drag.heroId,t=active?targetAt(e.clientX,e.clientY):null;cancel();if(!active)return;suppress=true;e.preventDefault();if(t?.position)onDrop(heroId,t.row.dataset.targetSubrole,t.row.dataset.tier,t.position);},true);
 document.addEventListener('click',e=>{if(!suppress)return;suppress=false;e.preventDefault();e.stopImmediatePropagation();},true);
 document.addEventListener('pointercancel',cancel);window.addEventListener('blur',cancel);document.addEventListener('keydown',e=>{if(e.key==='Escape')cancel();});
}
