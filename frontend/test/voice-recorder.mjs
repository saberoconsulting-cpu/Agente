// Isolated browser test with a virtual capture device. No CRM account or external requests.
import {build} from 'esbuild';
import {chromium} from '../../platform/generated/browser/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';

const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client';
  import {VoiceRecorder} from './src/features/dashboard/voice-recorder';
  import {ActionConfirmationProvider} from './src/components/action-confirmation';
  createRoot(document.getElementById('root')).render(<ActionConfirmationProvider>
    <VoiceRecorder busy={false} send={async(file,id)=>{
      window.clip={id,type:file.type,bytes:Array.from(new Uint8Array(await file.arrayBuffer()))};
      return true;
    }}/>
  </ActionConfirmationProvider>);`},bundle:true,jsx:'automatic',write:false,tsconfig:'tsconfig.json'});
const browser=await chromium.launch({executablePath:process.env.TEST_BROWSER,headless:true,
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try{
  const page=await browser.newPage({viewport:{width:375,height:720}});
  page.setDefaultTimeout(7000);
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto('http://localhost/');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const click=name=>page.getByRole('button',{name}).click();
  await click('Grabar audio');
  await click('Cancelar');
  assert.equal(await page.locator('audio').count(),0);
  for (const action of ['Eliminar','Enviar audio']){
    await click('Grabar audio');
    await page.getByText('Grabando 0:01').waitFor();
    await click('Detener');
    await page.locator('audio').evaluate(audio=>audio.play());
    await click(action);
    await page.getByRole('button',{name:'Grabar audio'}).waitFor();
  }
  const clip=await page.evaluate(()=>window.clip);
  assert.ok(clip.id && clip.bytes.length>100);
  console.log(clip.type,clip.bytes.length,'bytes: record / cancel / play / delete / send OK');
  if(process.env.TEST_WEBM)await writeFile(process.env.TEST_WEBM,Buffer.from(clip.bytes));
}finally{await browser.close();}
