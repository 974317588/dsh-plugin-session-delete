const fs=require('node:fs'),path=require('node:path');
const dir=process.argv[2];
const es=fs.readdirSync(dir,{withFileTypes:true});
console.log(es.map(e=>e.name+(e.isDirectory()?'/':'')).join('\n'));