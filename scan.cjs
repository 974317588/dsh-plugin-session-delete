const fs = require('node:fs');
const path = require('node:path');
const root = 'E:\\DeepseekHarness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai';
const pat = /deleteSession|sessionDelete|session\\.delete|sessions\\.delete|removeSession|delete_session|DeleteSession/g;
const out = [];
function walk(dir, depth) {
  if (depth > 4) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name === 'node_modules' || e.name === 'src') continue; walk(p, depth + 1); }
    else if (e.name.endsWith('.js')) {
      let st; try { st = fs.statSync(p); } catch { continue; }
      if (st.size > 4 * 1024 * 1024) continue;
      let t; try { t = fs.readFileSync(p, 'utf8'); } catch { continue; }
      const m = t.match(pat);
      if (m) {
        const i = t.search(pat);
        out.push(p.replace(root, '') + '  [' + m.length + ']  ...' + t.slice(Math.max(0, i - 150), i + 150).replace(/\s+/g, ' ') + '...');
      }
    }
  }
}
walk(root, 0);
console.log(out.slice(0, 60).join('\n'));
console.log('files matched: ' + out.length);