const fs=require('node:fs'),path=require('node:path');
const root='E:\\DeepseekHarness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai';
const pats=[/archiveSession/g,/session\/archive/g,/unarchive/g];
const hits=new Map();
function walk(d,depth){ if(depth>5)return; let es=[]; try{es=fs.readdirSync(d,{withFileTypes:true});}catch{return;}
 for(const e of es){ const p=path.join(d,e.name);
  if(e.isDirectory()){ if(e.name==='node_modules')continue; walk(p,depth+1);}
  else if(e.name.endsWith('.js')){ let st; try{st=fs.statSync(p);}catch{continue;} if(st.size>6*1024*1024)continue;
   let t; try{t=fs.readFileSync(p,'utf8');}catch{continue;}
   let c=0; for(const re of pats) if(re.test(t)) c++;
   if(c) hits.set(p.replace(root,''), c);
  } } }
walk(root,0);
console.log([...hits].map(([k,v])=>k+' ['+v+']').join('\n'));
console.log('files: '+hits.size);