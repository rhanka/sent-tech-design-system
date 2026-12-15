const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright-core');
const root = path.resolve(__dirname, '..');
const scratch = path.join(root, '.work');
const binary = process.env.CHROMIUM_BIN || path.join(require('node:os').homedir(),'.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell');
async function withBrowser(run) {
  fs.mkdirSync(scratch,{recursive:true});
  const temp = fs.mkdtempSync(path.join(scratch,'chromium-'));
  process.env.TMPDIR = temp;
  const browser = await chromium.launch({executablePath:binary,headless:true,downloadsPath:temp,artifactsDir:temp,args:['--no-sandbox','--disable-dev-shm-usage','--no-crash-upload','--disable-background-networking']});
  try {await run(browser);} finally {await browser.close();fs.rmSync(temp,{recursive:true,force:true});}
}
module.exports={withBrowser,root,scratch};
