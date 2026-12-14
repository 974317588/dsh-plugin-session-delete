const fs=require('node:fs');
const path=require('node:path');
const root=process.argv[2];
const out=new Map();
function walk(dir){ for(const e of fs.readdirSync(dir,{withFileTypes:true})){ const p=path.join(dir,e.name); if(e.isDirectory()){ if(e.name==='node_modules') continue; walk(p); } else if(/client\.js$/.test(e.name)){ scanFile(p); } } }
function add(name,where){ const k=name.trim(); if(!k) return; if(!out.has(k)) out.set(k,new Set()); out.get(k).add(where); }
function scanFile(file){ let t; try{ t=fs.readFileSync(file,'utf8'); }catch{ return; } const pkg=file.split(/[\\/]/).slice(-3)[0];
  let m; const re1=/slots\.inject\(\s*[`'"]([^`'"]+)[`'"]/g; while((m=re1.exec(t))) add(m[1], pkg+':inject');
  const re2=/slots\.register\(\s*\{\s*name:\s*[`'"]([^`'"]+)[`'"]/g; while((m=re2.exec(t))) add(m[1], pkg+':register');
  const re3=/slots\.registerFactory\(\s*\{\s*name:\s*[`'"]([^`'"]+)[`'"]/g; while((m=re3.exec(t))) add(m[1], pkg+':factory');
  const re4=/renderSlot\(\s*[`'"]([^`'"]+)[`'"]/g; while((m=re4.exec(t))) add(m[1], pkg+':render');
}
walk(root);
const rows=[...out.entries()].sort((a,b)=>a[0]<b[0]?-1:1);
for(const [k,v] of rows) console.log(k+'  <-  '+[...v].slice(0,4).join(', '));
console.log('[slots '+rows.length+']');