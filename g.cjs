const fs=require('node:fs');
const [file,pat,winS,maxS]=process.argv.slice(2);
const t=fs.readFileSync(file,'utf8');
const win=Number(winS||400), max=Number(maxS||10);
const re=new RegExp(pat,'g');
let m,out=[],n=0;
while((m=re.exec(t))!==null&&n<max){ out.push('@'+m.index+': ...'+t.slice(Math.max(0,m.index-win),m.index+win).replace(/\s+/g,' ')+'...'); n++; }
console.log(out.join('\n\n'));
console.log('[bytes '+t.length+' hits '+n+']');