const fs=require('fs');
const p='E:/DeepseekHarness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-primitives/lib/client.js';
const t=fs.readFileSync(p,'utf8');
const m=new Set();
for(const x of t.matchAll(/--[a-z0-9-]*(dsw|ds)[a-z0-9-]*/g)) m.add(x[0]);
for(const x of t.matchAll(/--[a-z][a-z0-9-]{3,40}/g)) m.add(x[0]);
console.log([...m].sort().join('\n'));