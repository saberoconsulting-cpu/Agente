import {build} from 'esbuild';
import {chromium} from '../../platform/generated/browser/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {MessageText} from './src/features/dashboard/message-text';
import {ActionConfirmationProvider} from './src/components/action-confirmation';
function Chat(){
 const [id,next]=useState(0);
 return <MessageText key={id} text="original" cancel={()=>next(id+1)}
 send={async text=>{window.sent.push(text);next(id+1)}}/>;
}
createRoot(document.querySelector('main')).render(<ActionConfirmationProvider><Chat/></ActionConfirmationProvider>);
`},define:{'process.env.NEXT_PUBLIC_API_BASE':'""'},bundle:true,jsx:'automatic',write:false,tsconfig:'tsconfig.json'});
const browser=await chromium.launch({executablePath:process.env.TEST_BROWSER});
try{
 const page=await browser.newPage({viewport:{width:375,height:720},hasTouch:true,isMobile:true});
 page.setDefaultTimeout(4000);
 page.on('pageerror',console.error);
 await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><main></main>'}));
 await page.clock.install();
 await page.goto('https://localhost/');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.evaluate(()=>window.sent=[]);
 const tap=name=>page.getByRole('button',{name}).tap();
 const sent=()=>page.evaluate(()=>window.sent);
 await tap(/original/);
 await tap('Editar');
 await page.locator('textarea').fill('corregido');
 await page.clock.fastForward(14000);
 assert.deepEqual(await sent(),[]);
 await tap('Guardar');
 await page.clock.fastForward(8000);
 assert.deepEqual(await sent(),[]);
 await page.clock.fastForward(2500);
 assert.deepEqual(await sent(),['corregido']);
 await tap(/original/);
 await tap('Eliminar');
 await page.clock.fastForward(11000);
 assert.deepEqual(await sent(),['corregido','original']);
 console.log('OK mobile pause, edit, delayed delivery, cancel and next message');
}finally{await browser.close()}
