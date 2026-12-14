const fs=require('fs'),path=require('path');
const d='E:/DeepseekHarness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc';
function walk(p,depth){ let es; try{ es=fs.readdirSync(p,{withFileTypes:true}); }catch{ return; } for(const e of es){ const q=path.join(p,e.name); if(e.isDirectory()) walk(q,depth+1); else console.log(q.replace(d+'/','')+'  '+fs.statSync(q).size); } }
walk(d,0);