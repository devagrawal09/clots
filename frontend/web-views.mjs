// The web view uses its own CSS. Remove native presentation only after RX
// checked the original program, including the purity of every style expression.
export function webViews(set) {
  function strip(node) {
    if (!node || typeof node !== 'object') return;
    if (node.k === 'el' && /^[a-z]/.test(node.tag)) node.attrs = node.attrs.filter(a => a.name !== 'style');
    for (const value of Object.values(node)) strip(value);
  }
  for (const program of set.programs.values()) {
    strip(program);
    // Imported aliases can also occur in intermediate style records. Supply
    // a plain web value instead of resolving a native host package.
    program.decls = program.decls.flatMap(d => {
      if (d.k !== 'import' || d.from !== 'clots') return [d];
      return d.names.map(({name,alias}) => {
        if (name !== 'theme') throw Error(`unknown clots import: ${name}`);
        const channels = ['r','g','b','a'].map(key => ({key, v:{k:'lit', v:key === 'a' ? 1 : 0}}));
        const fields = ['bg','surface','border','text','muted','subtle','accent'].map(key => ({key,v:{k:'rec',fields:channels}}));
        return {k:'eq',name:alias,e:{k:'rec',fields},line:d.line};
      });
    });
  }
  return set;
}
