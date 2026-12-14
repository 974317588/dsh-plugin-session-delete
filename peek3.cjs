const fs=require('fs');
const p='E:/DeepseekHarness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-modules/lib/client.js';
const t=fs.readFileSync(p,'utf8');
const i=t.indexOf('react-dom');
console.log(t.slice(Math.max(0,i-1500), i+800).replace(/\s+/g,' '));