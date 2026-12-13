// Datos artificiales para probar ramas de decisión. No son ratings reales ni se cargan en la web.
import {readFileSync} from 'node:fs';
import {newModel,setTier} from '../js/core.mjs';
import {draft} from '../js/snapshot.mjs';
const load=id=>JSON.parse(readFileSync(new URL('../data/'+id+'.json',import.meta.url),'utf8'));
export const ctx={roster:load('roster.reference'),taxonomy:load('taxonomy'),bands:load('rank-bands.v10'),exploits:load('exploits.v1'),fit:load('exploit-fit.v1')};
export const rating=score=>({state:'rated',score});
export const sw={heroId:'hero.namor',subroleId:'subrole.flex-dps'};
export function add(m,id,sub,high=[],tier='B'){
  const a=setTier(m,'hero.'+id,'subrole.'+sub,tier,ctx.roster,ctx.taxonomy);
  a.locked=true;a.lockedAt='2026-12-12T00:00:00.000Z';
  a.ratings=Object.fromEntries(ctx.taxonomy.capabilities.map(c=>[c.id,rating(high.includes(c.id.slice(4))?4:2)]));
  a.vulnerabilities=Object.fromEntries(ctx.taxonomy.vulnerabilities.map(v=>[v.id,'absent']));
  return a;
}
export function fixture(){
  const m=newModel();m.id='model.qa.snapshot';m.title='PRUEBA · Datos ficticios';m.updatedAt='2026-12-12T00:00:00.000Z';
  const f=draft();f.mode='scenario';f.moment='Prueba ficticia · R2 03:20';f.patchId=m.patchId;
  const rows=[
    ['hela','main-dps',['poke','kill-conversion']],
    ['magneto','main-tank',['space-control']],
    ['groot','off-tank',[]],
    ['storm','off-dps',[]],
    ['luna-snow','main-support',['healing']],
    ['mantis','off-support',[]],
    ['venom','main-tank',['engage']],
    ['hulk','off-tank',['backline-access']],
    ['spider-man','off-dps',['kill-conversion']],
    ['black-widow','main-dps',[]],
    ['adam-warlock','main-support',[]],
    ['loki','flex-support',[]]
  ];
  const a=rows.map(([id,sub,high],i)=>{
    const a=add(m,id,sub,high);
    Object.assign(f.slots[i],{heroId:a.heroId,subroleId:a.subroleId});
    return a;
  });
  a[0].vulnerabilities['vul.dive']='present';
  a[9].vulnerabilities['vul.poke']='present';
  a[4].dependencies['dep.peel']='present';
  a[5].dependencies['dep.peel']='present';
  const candidate=add(m,'namor','flex-dps',['poke','kill-conversion','peel','anti-dive'],'C');
  candidate.mechanicRatings={'effective-ttk':rating(5),'conversion-reliability':rating(4),'counterplay-sensitivity':rating(4)};
  m.updatedAt='2026-12-12T00:00:00.000Z';
  return {f,m,a,candidate};
}
