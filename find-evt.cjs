const fs=require('fs'),path=require('path');
const root='E:/DeepseekHarness/resources/app.asar/dsh/node_modules/@deepseek-ai';
for(const n of fs.readdirSync(root)){ const p=path.join(root,n,'lib','client.js'); let t; try{ t=fs.readFileSync(p,'utf8'); }catch{ continue; }
  const i=t.indexOf('api-session/added'); if(i>=0){ const j=t.indexOf('api-session/removed'); console.log('=== '+n+' ==='); console.log(t.slice(Math.max(0,i-1200), i+600).replace(/\s+/g,' ')); }
}