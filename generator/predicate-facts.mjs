// Syntax-only proof. Resolve the predicate's source, check its types and
// choose how to read/invalidate the facts separately for each target.
function canonical(expr, param) {
  return JSON.stringify(expr, (_, v) => {
    if (v?.op === 'local' && v.name === param) return {op: 'local', name: '$row'};
    if (v && typeof v === 'object' && !Array.isArray(v))
      return Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]]));
    return v;
  });
}

const comparison = {eq:'==', ne:'!=', lt:'<', le:'<=', gt:'>', ge:'>='};
const rowField = (e, param) => e.op === 'get' && e.object?.op === 'local' && e.object.name === param;
const scalarLiteral = e => e.op === 'literal' &&
  (typeof e.value === 'boolean' || typeof e.value === 'string' || Number.isSafeInteger(e.value));

// A count answer is invariant under signal changes and depends only on
// these field values of the current source record. Unsupported syntax is
// not a fact; in particular do not walk into memos, lists or arbitrary reads.
export function proveCountDependencies({body, param}) {
  const fields = new Set();
  function visit(e) {
    if (rowField(e, param)) { fields.add(e.key); return true; }
    if (scalarLiteral(e)) return true;
    if (e.op === 'not') return visit(e.value);
    if (e.op === 'and' || e.op === 'or' || Object.hasOwn(comparison, e.op))
      return visit(e.left) && visit(e.right);
    return false;
  }
  if (visit(body)) return [...fields];
}

// Prove the whole membership predicate from its count leaf, scalar row
// booleans and row-independent values. Never infer a leaf from previous
// membership; a short circuit may have hidden either answer.
export function provePredicateFacts(visible, count, booleanField, maxFields = Infinity) {
  if (!visible || !count) return;
  const counted = canonical(count.body, count.param);
  const fields = new Set();
  let usesCount = false;
  const node = (kind, data, global = false, row = false, children = []) => ({kind, data, global, row, children});
  const binary = (a, op, b) => a && b &&
    node('binary', op, a.global || b.global, a.row || b.row, [a, b]);
  function value(e) {
    if (e.op === 'read') return node('value', e, true);
    if (scalarLiteral(e) && !(typeof e.value === 'number' && e.value < 0)) return node('value', e);
  }
  function test(e) {
    if (canonical(e, visible.param) === counted) {
      usesCount = true;
      return node('count', null, false, true);
    }
    if (rowField(e, visible.param)) {
      if (!fields.has(e.key)) {
        if (fields.size === maxFields || !booleanField(e.key)) return;
        fields.add(e.key);
      }
      return node('field', e.key, false, true);
    }
    if (e.op === 'and' || e.op === 'or') return binary(test(e.left), e.op === 'and' ? '&&' : '||', test(e.right));
    if (e.op === 'eq' || e.op === 'ne') return binary(value(e.left), comparison[e.op], value(e.right));
    if (e.op === 'not') {
      const child = test(e.value);
      return child && node('not', null, child.global, child.row, [child]);
    }
    const v = value(e);
    if (v) return node('truth', null, v.global, false, [v]);
  }
  const root = test(visible.body);
  if (!root || (fields.size === 0 && !usesCount)) return;
  return {root, usesCount, fields:[...fields], countFields:proveCountDependencies(count)};
}
