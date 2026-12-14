const fs = require('fs');
const path = require('path');
const dir = 'E:/DeepseekHarness/resources/app.asar/dsh/node_modules/@deepseek-ai/';
for (const name of ['dsh-client-ui-cordis', 'dsh-client-ui-sidebar', 'dsh-client-ui-layout']) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, name, 'package.json'), 'utf8'));
    console.log(name, '->', pkg.name, JSON.stringify(pkg.dsh && pkg.dsh.client));
  } catch (error) {
    console.log(name, 'ERR', error.message);
  }
}