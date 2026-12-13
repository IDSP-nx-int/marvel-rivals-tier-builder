/** Test de interfaz sobre objetos en memoria. No prueba el navegador ni el CSS. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture} from './snapshot-fixture.mjs';
import {STORE_KEY} from '../js/core.mjs';

class Element{
  constructor(tag){this.tag=tag;this.children=[];this.value='';this.className='';this.dataset={};this.message='';}
  set textContent(x){this.message=String(x);this.children=[];}
  get textContent(){return this.message+this.children.map(c=>c.textContent??String(c)).join(' ');}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=[];this.message='';this.append(...nodes);}
  setAttribute(key,v){this[key]=v;}
  scrollIntoView(){}
  querySelectorAll(which){return this.children.flatMap(c=>c instanceof Element?
    [...(c.tag==='input'&&(which==='input'||c.checked)?[c]:[]),...c.querySelectorAll(which)]:[]);}
  click(){return this.onclick?.();}
}
const load=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('21 · interfaz en memoria: importación, guardado, comparación, deshacer y actualización del modelo',async(t)=>{
  const {m,f}=fixture(),stored=new Map([[STORE_KEY,JSON.stringify({model:m,compositions:[]})]]);
  const page=Object.fromEntries([...load('snapshot.html').matchAll(/<(\w+)[^>]* id="([^"]+)"/g)].map(x=>[x[2],new Element(x[1])]));
  const define=(key,value)=>{
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key];});
  };
  const handlers={};
  define('fetch',async path=>({ok:true,json:async()=>path.includes('manifest')?{heroIds:[]}:JSON.parse(load(path))}));
  define('Option',class extends Element{constructor(text,id){super('option');this.textContent=text;this.value=id;}});
  define('document',{getElementById:id=>page[id],createElement:tag=>new Element(tag),createTextNode:s=>s});
  define('window',{addEventListener:(id,cb)=>{handlers[id]=cb;}});
  define('location',{hash:''});
  define('localStorage',{getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v),get length(){return stored.size;},key:i=>[...stored.keys()][i]});
  page.sameRole.checked=true;page.workspace.hidden=true;
  await import('../js/snapshot-ui.mjs');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(page.workspace.hidden,false,page.notice.textContent);
  const upload=async(node,obj)=>{node.files=[{text:async()=>JSON.stringify(obj)}];await node.onchange();};
  await upload(page.frameFile,f);
  await page.run.click();
  assert.equal(page.error.textContent,'');assert.equal(page.analysis.hidden,false);
  assert.match(page.advice.textContent,/Namor/);assert.match(page.directions.textContent,/Dive/);
  assert.equal(page.duels.children.length,2);assert.equal(page.lineups.children.length,2);
  assert.match(page.advice.textContent,/5\/5/);
  assert.equal(page.lineups.children[0].children[1].children[0].dataset.role,'vanguard');
  assert.match(page.lineups.children[0].children[1].children[2].className,/ on/);
  page.recSubrole.value='subrole.flex-dps';page.recSubrole.onchange();assert.match(page.advice.textContent,/Namor/);
  page.recSubrole.value='subrole.main-dps';page.recSubrole.onchange();assert.doesNotMatch(page.advice.textContent,/Namor/);
  page.recSubrole.value='';page.recSubrole.onchange();
  await page.save.click();await page.save.click();assert.equal(stored.size,2);
  page.swap.value='0';page.swap.onchange();assert.match(page.simulation.textContent,/Hela → Namor/);
  assert.equal(JSON.parse([...stored.values()][1]).slots[0].heroId,'hero.hela');
  page.undo.click();assert.equal(page.simulation.textContent,'');
  page.band.value='celestial-plus';page.band.onchange();assert.equal(page.error.textContent,'');
  const original=stored.get(STORE_KEY);
  const fresh={...m,title:'Prueba 2',assignments:[]};await upload(page.modelFile,fresh);
  assert.match(page.stamp.textContent,/Sin evidencia/);assert.equal(stored.get(STORE_KEY),original);
  await upload(page.modelFile,{invalid:true});assert.match(page.notice.textContent,/rechazado/);
  page.resetModel.click();assert.match(page.advice.textContent,/Namor/);
  stored.set(STORE_KEY,JSON.stringify({model:fresh}));handlers.storage({key:STORE_KEY});assert.match(page.stamp.textContent,/Sin evidencia/);
  const first=page.board.children[0].children[1];
  const pick=first.children.find(x=>x.className==='hero');
  pick.value='hero.storm';pick.onchange();assert.equal(page.analysis.hidden,true);
  await page.run.click();assert.match(page.error.textContent,/repite/);
  page.moment.oninput();assert.equal(page.analysis.hidden,true);
});
