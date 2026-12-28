import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from '../../../examples/notes/node_modules/playwright/index.mjs';
import {withFixture} from '../effects/chromium.mjs';
import {inputTypes, probes} from './cases.mjs';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM});
try {
  for (const [name, source] of Object.entries(probes)) await withFixture(name, async url => {
    const page = await browser.newPage();
    await page.goto(url + '/?test');
    await page.waitForFunction(()=>window.notesTest);
    const main = page.locator('main');
    if (name === 'maxima') {
      for (const [i, expected] of [[0,'Width 80'],[1,'Height 54'],[1,'Height 65'],[0,'Width 89']]) {
        const button = main.locator('button').nth(i);
        await button.click();
        assert.equal(await button.textContent(), expected);
      }
    }
    if (name === 'types') {
      assert.deepEqual(await main.locator('input').evaluateAll(xs=>xs.map(x=>x.type)),inputTypes);
      const email = main.locator('input[type=email]');
      await email.fill('  a@b.com  ');
      assert.equal(await email.inputValue(),'a@b.com');
    }
    if (name === 'nested') assert.ok(await main.locator('button input').isVisible());
    if (name === 'details') for (const open of [false,true,false]) {
      if (await main.locator('p').isVisible() !== open) await main.locator('summary').click();
      assert.equal(await main.locator('p').isVisible(),open);
    }
    if (name === 'empty') assert.equal(await main.textContent(),'beforenullafter');
    // The web projection intentionally removes native style attributes.
    if (name === 'styles') assert.equal(await main.textContent(),'LabelLabelLabel');
    console.log(name,await main.innerHTML());
    await page.close();
  },source);
  const sync = file => readFileSync(new URL(`./sync-host/${file}`,import.meta.url),'utf8');
  await withFixture('sync-host', async url => {
    const page = await browser.newPage();
    try {
      await page.goto(url + '/?test');
      await page.waitForFunction(()=>window.notesTest);
      await page.getByRole('button',{name:'Announce'}).click();
      await page.waitForFunction(()=>document.querySelector('main p').textContent === 'Sent: Hall opens');
      console.log('sync-host',await page.locator('main p').textContent());
    } finally { await page.close(); }
  },sync('app.rx'),{api:sync('api.d.rx'),host:sync('host.mjs')});
} finally { await browser.close(); }
