const fs=require('fs'),path=require('path');
const dir='E:/DeepseekHarness/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-session-persistence';
console.log(fs.readdirSync(dir).join(' '));
try{ console.log('src: '+fs.readdirSync(path.join(dir,'src')).join(' ')); }catch(e){ console.log('no src'); }