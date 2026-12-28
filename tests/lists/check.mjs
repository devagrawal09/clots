// With scripts/setup.sh, BLOOD_SRC, and BLOOD_BIN:
//   node --conditions=browser tests/lists/check.mjs [fixture ...]
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {compareStock} from '../engine/stock.mjs';

const fixtures = new Map([
  ['board', {adapter: 'board', clicks: [0, 1, 0, 2]}],
  ['board-identity', {adapter: 'board', clicks: [0, 1, 0, 2]}],
  ['groups', {adapter: 'groups', clicks: []}],
  ['warehouse', {adapter: 'warehouse', clicks: [1, 2, 5, 1]}],
]);
const filters = process.argv.slice(2).map(name => name.replace(/\.rx$/, ''));
for (const name of filters) assert.ok(fixtures.has(name), `unknown list fixture: ${name}`);
for (const [name, {adapter, clicks}] of fixtures) {
  if (filters.length && !filters.includes(name)) continue;
  await compareStock({
    entry: join(import.meta.dirname, `${name}.rx`),
    stock: join(import.meta.dirname, `${adapter}-stock.blood`),
    clicks,
  });
}
