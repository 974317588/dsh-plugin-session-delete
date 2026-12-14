const fs=require('fs'),path=require('path');
const root='E:/DeepseekHarness/resources/app.asar/dsh/node_modules/@deepseek-ai';
for(const n of fs.readdirSync(root)){
  const srcDir=path.join(root,n,'src'); if(!fs.existsSync(srcDir)) continue;
  const stack=[srcDir];
  while(stack.length){ const p=stack.pop(); let es; try{ es=fs.readdirSync(p,{withFileTypes:true}); }catch{ continue; }
    for(const e of es){ const q=path.join(p,e.name); if(e.isDirectory()){ stack.push(q); continue; }
      let t; try{ t=fs.readFileSync(q,'utf8'); }catch{ continue; }
      if(t.includes("'shell.overlay'")) console.log(n+' :: '+q.slice(srcDir.length+1)+'  [reg='+t.includes("slots.register")+']'); } }
}