import assert from 'node:assert/strict';
import {readPlan} from '../../../frontend/reader/read.ts';

// A real async imported function and a prelude log do not yet share a
// delivery path. Refuse by binding and name rather than observing fake order.
const mixedEntry = '/synthetic/logs.rx';
const mixedSource = `import { load } from "./api"
export default component Mixed() {
  source n := 1
  value = await load(n)
  effect (n) { log("n", $0) }
  <main>{errored fallback(err) { <p>error</p> } { {loading fallback { <p>wait</p> } { <p>{value}</p> }} }}<button onClick={() => { n := n + 1 }}>Next</button></main>
}`;
const mixedFiles = new Map([
  ['/synthetic/api.d.rx', 'export pure fn load(i: number): Promise<number>'],
  [mixedEntry, mixedSource],
]);
const mixed = () => readPlan(mixedEntry, p => mixedFiles.get(p));
assert.throws(mixed, /unsupported operation prelude.log: cannot order logs with imported host calls/);
mixedFiles.set(mixedEntry, mixedSource.replace('  effect (n) { log("n", $0) }', ''));
assert.doesNotThrow(mixed, 'host call without prelude log is still admitted');
mixedFiles.set(mixedEntry, mixedSource.replace('  effect (n) { log("n", $0) }', '')
  .replace('<p>{value}</p>', '<p>{log(value)}</p>') + '\nfn log(v: number): number => v');
assert.doesNotThrow(mixed, 'a user function named log is not the prelude log');
console.log('Mixed host and prelude log refused by name; host-only and lexical log admitted');
