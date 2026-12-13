import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {chromium} from '../../platform/generated/browser/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const src=readFileSync('src/features/dashboard/my-plan.tsx','utf8');
const contents=src.match(/import .*lucide-react';/)[0]+src.slice(src.indexOf('function AudioUsage'),src.indexOf('/** Contacts and images'))+`
import {createRoot} from 'react-dom/client';
createRoot(document.querySelector('main')).render(<AudioUsage audio={{enabled:true,manual:true,limit:500,used:3,ms:13980,minutes:0,percent:0,renew:'2027-01-01T00:00:00Z'}}/>);`;
const result=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents},bundle:true,jsx:'automatic',write:false,tsconfig:'tsconfig.json'});
const browser=await chromium.launch({executablePath:process.env.TEST_BROWSER});
try{
 const p=await browser.newPage();
 await p.setContent('<main style="max-width:920px;padding:24px"></main>');
 await p.addStyleTag({path:'../deploy/voice-release/usage.css'});
 await p.addScriptTag({content:result.outputFiles[0].text});
 await p.getByText('497').waitFor({timeout:3000});
 await p.getByText('0.6 % de uso').waitFor({timeout:3000});
 for(const width of [320,375,768,1280]){
  await p.setViewportSize({width,height:800});
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.locator('main').screenshot({path:'../deploy/voice-release/usage-'+width+'.png'});
  console.log('OK',width);
 }
}finally{await browser.close()}
