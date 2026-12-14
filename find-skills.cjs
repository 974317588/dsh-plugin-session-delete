const fs=require('fs'),path=require('path');
const roots=['E:/DeepseekHarness/resources/app.asar/dsh/node_modules','C:/Users/x1337/.dsh'];
const hits=[];
function walk(d,depth){ if(depth>6) return; let es; try{ es=fs.readdirSync(d,{withFileTypes:true}); }catch{ return; }
  for(const e of es){ const p=path.join(d,e.name); if(e.isDirectory()){ walk(p,depth+1); } else if(/^(SKILL|skill)\.md$/i.test(e.name)||/dsh-doc/.test(e.name)) hits.push(p); } }
for(const r of roots) walk(r,0);
console.log(hits.slice(0,50).join('\n'));
console.log('total '+hits.length);