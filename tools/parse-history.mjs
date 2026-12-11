import {readFileSync,writeFileSync} from 'node:fs';
import {parseTrackerText} from '../js/match-import.mjs';
import {createHash} from 'node:crypto';
import {basename} from 'node:path';
const [input,output,...flags]=process.argv.slice(2);
if(!input||!output){console.error('Uso: node tools/parse-history.mjs entrada.txt salida.json [--account Nombre] [--uid UID] [--rs-postmatch] [--team-order-a-b] [--delta-outcome]');process.exit(1);}
try{const opts={roster:JSON.parse(readFileSync(new URL('../data/roster.reference.json',import.meta.url),'utf8'))};for(let i=0;i<flags.length;i++){const f=flags[i];if(f==='--account'||f==='--uid'){const value=flags[++i];if(!value||value.startsWith('--'))throw Error('Valor faltante: '+f);opts[f==='--account'?'accountName':'accountUid']=value;}else if(f==='--rs-postmatch')opts.rsBasis='postmatch';else if(f==='--team-order-a-b')opts.teamOrder='a-then-b';else if(f==='--delta-outcome')opts.deltaOutcome=true;else throw Error('Opción desconocida: '+f);}
const bytes=readFileSync(input);opts.sourceId='sha256:'+createHash('sha256').update(bytes).digest('hex');const batch=parseTrackerText(bytes.toString('utf8'),opts);batch.source.filename=basename(input);writeFileSync(output,JSON.stringify(batch,null,2),'utf8');console.log(JSON.stringify({accepted:batch.records.length,rejected:batch.rejected.length,playerRows:batch.records.reduce((n,r)=>n+r.players.length,0),warnings:batch.warnings,output},null,2));if(batch.rejected.length||!batch.records.length)process.exitCode=2;
}catch(e){console.error(e.message);process.exitCode=1;}
