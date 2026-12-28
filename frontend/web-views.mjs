// Check the original RX first, including the purity of native presentation.
// Only clone a path whose contents change; leave unrelated AST identities alone.
function withoutStyles(node) {
  if (!node || typeof node !== 'object') return node;
  let out = node;
  for (const [key, value] of Object.entries(node)) {
    let child = value;
    if (key === 'attrs' && node.k === 'el' && /^[a-z]/.test(node.tag) && value.some(a => a.name === 'style')) {
      child = value.filter(a => a.name !== 'style');
    }
    child = withoutStyles(child);
    if (child === value) continue;
    if (out === node) out = Array.isArray(node) ? node.slice() : {...node};
    out[key] = child;
  }
  return out;
}

function reads(node, name) {
  return node && typeof node === 'object' &&
    ((node.k === 'id' && node.name === name) || Object.values(node).some(value => reads(value, name)));
}

function webProgram(original) {
  const program = withoutStyles(original);
  const nativeImport = d => d.k === 'import' && d.from === 'clots';
  if (!program.decls.some(nativeImport)) return program;
  const decls = program.decls.flatMap(d => {
    if (!nativeImport(d)) return [d];
    return d.names.flatMap(({name, alias}) => {
      if (name !== 'theme') throw Error(`unknown clots import: ${name}`);
      // Inline styles leave no runtime import. An intermediate style memo
      // may still evaluate a palette read, so give it a local stand-in.
      if (!reads(program, alias)) return [];
      const channels = ['r','g','b','a'].map(key => ({key, v:{k:'lit', v:key === 'a' ? 1 : 0}}));
      const fields = ['bg','surface','border','text','muted','subtle','accent'].map(key => ({key,v:{k:'rec',fields:channels}}));
      return [{k:'eq',name:alias,e:{k:'rec',fields},line:d.line}];
    });
  });
  return {...program, decls};
}

export function webViews(set) {
  let programs = set.programs;
  for (const [name, original] of set.programs) {
    const next = webProgram(original);
    if (next === original) continue;
    if (programs === set.programs) programs = new Map(programs);
    programs.set(name, next);
  }
  return programs === set.programs ? set : {...set, programs};
}
