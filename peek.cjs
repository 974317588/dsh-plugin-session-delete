const fs=require('fs'),path=require('path');
const root='E:/DeepseekHarness/resources/app.asar/dsh/node_modules/@deepseek-ai';
for(const n of fs.readdirSync(root)) if(/session/.test(n)) { const has=fs.existsSync(path.join(root,n,'src')); console.log(n+(has?'  [src]':'')); }