const fs=require('node:fs'),path=require('node:path');
const root='E:\\DeepseekHarness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai';
const pats=[/commands\.execute/g,/ctx\.sessionCommands/g,/\bcommands\b:\s*\{/g];
const res=new Map();
function walk(d,depth){ if(depth>6)return; let es=[]; try{es=fs.readdirSync(d,{withFileTypes:true});}catch{return;}
 for(const e of es){ const p=path.join(d,e.name);
  if(e.isDirectory()){ if(e.name==='node_modules')continue; walk(p,depth+1);}
  else if(e.name.endsWith('.js')){ let st; try{st=fs.statSync(p);}catch{continue;} if(st.size>8*1024*1024)continue;
   let t; try{t=fs.readFileSync(p,'utf8');}catch{continue;}
   let c=0; for(const re of pats){ re.lastIndex=0; const m=t.match(re); if(m) c+=m.length; }
   if(c) res.set(p.replace(root,''),c);
  } } }
walk(root,0);
console.log([...res].map(([k,v])=>k+' ['+v+']').join('\n'));