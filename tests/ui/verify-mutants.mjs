// Compile the real UI tests with one exact production fault in the disposable
// build copy. An expected semantic marker, not compile failure, is required.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const modes=process.argv[2]?[process.argv[2]]:['event-key','row-edge','layout-gap','ax-origin','retired-generation'];
for (const mode of modes) {
  assert.ok(['event-key','row-edge','layout-gap','ax-origin','retired-generation'].includes(mode),mode);
  const out=mkdtempSync(join(tmpdir(),'clots-record-mutant-'));
  try {
    const r=spawnSync(process.execPath,[join(import.meta.dirname,'check.mjs'),out,mode],{encoding:'utf8',timeout:300000,maxBuffer:8*1024*1024});
    process.stdout.write(r.stdout??''); process.stderr.write(r.stderr??'');
    assert.ifError(r.error);
    assert.equal(r.status,0,'mutation gate must positively confirm a caught semantic fault');
  } finally {rmSync(out,{recursive:true,force:true});}
}
