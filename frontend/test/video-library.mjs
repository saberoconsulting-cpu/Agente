import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {chromium} from '../../platform/generated/browser/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const src=readFileSync('src/features/agent-settings/agent-config.tsx','utf8');
const contents=src.slice(0,src.indexOf('export function AgentConfig'))+src.slice(src.indexOf('type AgentVideo'))+`
import {createRoot} from 'react-dom/client';
import {ActionConfirmationProvider} from './src/components/action-confirmation';
createRoot(document.querySelector('main')).render(<ActionConfirmationProvider><VideoLibrary companyId="tenant-a" settings={{policies:[]}} reload={async()=>{}} pushLog={()=>{}}/></ActionConfirmationProvider>);`;
const result=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents},define:{'process.env.NEXT_PUBLIC_API_BASE':'""'},bundle:true,jsx:'automatic',write:false,tsconfig:'tsconfig.json'});
const browser=await chromium.launch({executablePath:process.env.TEST_BROWSER});
try{
 const p=await browser.newPage({viewport:{width:375,height:740},hasTouch:true});
 p.setDefaultTimeout(3500);
 let data;
 await p.route('**/*',r=>{
   if(r.request().isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<main></main>'});
   data=r.request().postDataJSON();
   return r.fulfill({json:{}});
 });
 await p.goto('https://localhost/');
 await p.addScriptTag({content:result.outputFiles[0].text});
 await p.getByText('Agregar video').tap();
 await p.getByLabel('Título').fill('Recorrido');
 await p.getByLabel('Enlace al MP4').fill('https://example.org/video.mp4');
 await p.getByText('Antes de una visita').tap();
 assert.match(await p.locator('textarea').inputValue(),/visita/);
 await p.locator('textarea').fill('Cuando pregunte por el local');
 await p.getByText('Guardar videos').last().tap();
 await p.waitForTimeout(200);
 assert.equal(data.company_id,'tenant-a');
 assert.equal(data.policy_key,'agent_videos');
 assert.equal(JSON.parse(data.policy_text)[0].when,'Cuando pregunte por el local');
 console.log('OK company video, preset and custom condition');
}finally{await browser.close()}
