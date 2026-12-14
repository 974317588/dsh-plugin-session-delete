const fs=require('node:fs'),path=require('node:path');
const root='E:\\DeepseekHarness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai';
const pats=[/FormData/g, /fetch\(`?\/api/g, /fetch\(`?\$\{/g];
const res=[];
function walk(d,depth){ if(depth>6)return; let es=[]; try{es=fs.readdirSync(d,{withFileTypes:true});}catch{return;}
 for(const e of es){ const p=path.join(d,e.name);
  if(e.isDirectory()){ if(e.name==='node_modules')continue; walk(p,depth+1);}
  else if(e.name==='client.js'){ let st; try{st=fs.statSync(p);}catch{continue;} if(st.size>8*1024*1024)continue;
   let t; try{t=fs.readFileSync(p,'utf8');}catch{continue;}
   for(const re of pats){ re.lastIndex=0; let m; while((m=re.exec(t))!==null){ res.push(p.replace(root,'')+' :: '+t.slice(Math.max(0,m.index-300),m.index+350).replace(/\s+/g,' ')); break; } }
  } } }
walk(root,0);
console.log(res.slice(0,25).join('\n\n'));
console.log('total '+res.length);