import {build} from 'esbuild';
import {chromium} from '../../platform/generated/browser/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import {createRoot} from 'react-dom/client';
import {VoicePlayer} from './src/features/dashboard/voice-player';
createRoot(document.querySelector('main')).render(<VoicePlayer lead="l" chat="c" id="v" mime="audio/wav" createdAt={new Date().toISOString()}/>);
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

 const wav=Buffer.alloc(32044);
 wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
 wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
 wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);
 wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(32000,40);
 let requests=0;
 await page.route('**/attachments/v?conversation_id=c',r=>{requests++;return r.fulfill({contentType:'audio/wav',body:wav})});
 const tap=name=>page.getByRole('button',{name}).tap();
 await tap('Reproducir audio');
 await tap('Pausar audio');
 await tap('Reproducir audio');
 await tap('Pausar audio');
 assert.equal(requests,1);
 await page.clock.fastForward(86401000);
 await page.getByText(/pasaron 24 h/).waitFor();
 assert.equal(await page.locator('audio').count(),0);
 console.log('OK mobile playback, pause, reuse and expiry');
}finally{await browser.close()}
