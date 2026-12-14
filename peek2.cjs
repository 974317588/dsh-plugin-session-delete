const fs=require('fs');
const p='E:/DeepseekHarness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-api-session-controller/lib/client.js';
const t=fs.readFileSync(p,'utf8');
for(const key of ['handleSessionAdded(','handleSessionRemoved(']){ const i=t.indexOf(key); console.log('=== '+key+' @'+i); console.log(t.slice(i, i+1400)); }