// Host declaration diagnostics must identify the author's file and contract,
// before generating adapters or invoking the Blood compiler.
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generate, writeHost} from '../../scripts/blood.mjs';

const {hosts} = await generate(join(import.meta.dirname, 'actions/question.rx'));
const out = mkdtempSync(join(tmpdir(), 'clots-contract-'));
try {
  const app = join(out, 'app'), source = join(out, 'host.blood');
  mkdirSync(app);
  const check = () => writeHost(app, join(out, 'app.rx'), hosts);
  const method = 'pub fn Host.sample(mut h: Host, x: f64, y: f64) -> Result<f64, str>';
  for (const bad of [null, `// ${method}`, method.replace('x: f64', 'x: str'),
    method.replace('Result<f64, str>', 'Result<bool, str>'), method.replace(', y: f64','')]) {
    if (bad) writeFileSync(source, bad + ' { .Ok(0.0) }');
    assert.throws(check, e => {
      assert.ok(e.message.includes(source));
      assert.match(e.message, /expected pub fn Host\.sample\(mut \w+: Host, \w+: f64, \w+: f64\) -> Result<f64, str>/);
      assert.doesNotMatch(e.message, /generated\.blood/);
      return true;
    });
  }
  writeFileSync(source, method.replace('x: f64, y:', 'x: f64,\n y:') + ' { .Ok(x) }');
  check();
} finally { rmSync(out, {recursive:true, force:true}); }
console.log('Missing and mismatched host methods identify host.blood and the expected ABI');
