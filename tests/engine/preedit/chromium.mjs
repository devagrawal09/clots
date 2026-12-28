// Keep focus throughout the reply: a real pointer click during preedit would
// blur the input and test focus-change behavior instead of an assignment.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from '../../../examples/notes/node_modules/playwright/index.mjs';
import {withFixture} from '../effects/chromium.mjs';
const source = name => readFileSync(new URL(name,import.meta.url),'utf8');
const browser = await chromium.launch({executablePath:process.env.CHROMIUM});
try {
  await withFixture('preedit', async url => {
    for (const action of ['Different','Same','Sibling']) for (const more of [false,true]) {
      const page = await browser.newPage();
      await page.goto(url+'/?test');
      await page.waitForFunction(()=>window.notesTest);
      await page.getByRole('button',{name:action}).click();
      const field = page.getByRole('textbox',{name:'Draft'});
      const cdp = await page.context().newCDPSession(page);
      await field.focus();
      await field.evaluate(el=>{
        const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
        window.events = [];
        Object.defineProperty(el,'value',{...descriptor,set(v){
          window.events.push('assign:'+v);
          descriptor.set.call(this,v);
        }});
        for (const type of ['compositionstart','compositionend']) el.addEventListener(type,e=>window.events.push(e.type));
        el.setSelectionRange(el.value.length,el.value.length);
      });
      const frames = [];
      const check = async (value,...events) => {
        const frame = await field.evaluate(async el=>{
          await new Promise(resolve=>requestAnimationFrame(resolve));
          window.notesTest.flush();
          return [el.value,document.activeElement===el,...window.events.splice(0)];
        });
        assert.deepEqual(frame,[value,true,...events]);
        frames.push(frame);
      };
      const mark = text=>cdp.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
      await mark('かな');
      await check('Startかな','compositionstart');
      await page.evaluate(()=>window.notesTest.host.finish());
      await page.getByText('Done',{exact:true}).waitFor();
      const base = action === 'Different' ? 'Next' : 'Start', assigned = action !== 'Same';
      if (assigned) await check(base,'assign:'+base);
      else await check('Startかな');
      if (more) {
        await mark('かな字');
        await check(base+'かな字',...(assigned ? ['compositionstart'] : []));
      }
      await cdp.send('Input.insertText',{text:'仮名'});
      await check(base+'仮名',...(more || !assigned ? ['compositionend'] : []));
      console.log(JSON.stringify({chromium:browser.version(), action, more, frames}));
      await page.close();
    }
  },source('app.rx'), {api:source('api.d.rx'),host:source('host.mjs')});
} finally { await browser.close(); }
