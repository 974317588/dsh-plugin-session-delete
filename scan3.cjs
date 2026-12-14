const fs=require('node:fs'),path=require('node:path');
const root='E:\\DeepseekHarness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai';
const ids=new Map();
function walk(d,depth){ if(depth>6)return; let es=[]; try{es=fs.readdirSync(d,{withFileTypes:true});}catch{return;}
 for(const e of es){ const p=path.join(d,e.name);
  if(e.isDirectory()){ if(e.name==='node_modules')continue; walk(p,depth+1);}
  else if(e.name.endsWith('.js')){ let st; try{st=fs.statSync(p);}catch{continue;} if(st.size>8*1024*1024)continue;
   let t; try{t=fs.readFileSync(p,'utf8');}catch{continue;}
   const m=t.match(/['"`](sidebar(?:\.[a-zA-Z0-9-]+)+)['"`]/g);
   if(m) for(const s of m){ const k=s.slice(1,-1); if(!ids.has(k)) ids.set(k,new Set()); ids.get(k).add(p.replace(root,'')); }
  } } }
walk(root,0);
for(const [k,v] of [...ids].sort()) console.log(k+'  <-  '+[...v].slice(0,3).join(', '));