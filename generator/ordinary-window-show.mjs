import {block,quote} from './plain-expr.mjs';
import {functionName,templateName} from './plain-branch.mjs';

const pt=n=>Number.isInteger(n) && !/[eE]/.test(String(n))?`${n}.0`:String(n);
const fixed=h=>({h,min:h,max:h});

// Prove the natural advance of every arm without mounting or measuring it.
// The existing ordinary columns use no gap/padding; a Show contributes only
// its active host roots, at its static sibling anchor.
export function proveWindowShow(item,branches,sheet,defaults,add,need) {
function total(terms) {
    if(terms.every(t=>t.h!==undefined)) return fixed(terms.reduce((h,t)=>add(h,t.h),0));
    return {terms,min:terms.reduce((h,t)=>add(h,t.min),0),max:terms.reduce((h,t)=>add(h,t.max),0)};
  }
  function height(t,n) {
    const {h}=sheet.roles[n.role]??defaults[n.kind];
    if(n.kind!=='Col') return fixed(Math.fround(h));
    const terms=t.nodes.filter(c=>c.parent===n.at).map(c=>height(t,c));
    if(t===item) for(const {when,slots} of branches) {
      if(slots[0].hole.node!==n.at) continue;
      const [a,b]=[0,1].map(i=>total(slots.map(({arms})=>arms[i]?height(arms[i],arms[i].nodes[0]):fixed(0))).h);
      terms.push(a===b?fixed(a):{when,a,b,min:Math.min(a,b),max:Math.max(a,b)});
    }
    const content=total(terms);
    if(h===undefined) return content;
    const limit=Math.fround(h);
    need(content.max<=limit,'ordinary window fixed group overflows its height');
    return fixed(limit);
  }
  const tree=height(item,item.nodes[0]);
  need(tree.min>0 && Number.isFinite(tree.max),'ordinary window requires a positive finite row advance in every Show arm');

  // Accept only a common dyadic lattice with all possible prefixes exact
  // in f32. Also cover the children of fixed groups, and individual arm
  // sums: stock adds children in source order, not in our proof's grouping.
  const view=new DataView(new ArrayBuffer(4));
  let quantum=Infinity;
  function include(value) {
    if(value===0) return;
    view.setFloat32(0,value);
    const bits=view.getUint32(0), exp=bits>>>23;
    let odd=(bits&0x7fffff)|(exp?0x800000:0), shift=Math.max(exp,1)-150;
    while(!(odd&1)) { odd>>>=1; shift++; }
    quantum=Math.min(quantum,2**shift);
  }
  function lattice(n) {
    const {h}=sheet.roles[n.role]??defaults[n.kind];
    if(h!==undefined) include(Math.fround(h));
  }
  for(const n of item.nodes) lattice(n);
  for(const {slots} of branches) for(const {arms} of slots)
    for(const arm of arms) if(arm) for(const n of arm.nodes) lattice(n);
  const units=tree.max/quantum;
  need(units<=2**24,'ordinary window Show requires a shared exact advance lattice');
  return {tree,cap:Math.floor(2**24/units),slots:branches.reduce((n,b)=>n+b.slots.length,0)};
}

export function windowHeightFunction(tree,scope,expr,need) {
  function code(t) {
    if(t.h!==undefined) return pt(t.h);
    if(t.terms) return `(${t.terms.map(code).join(' + ')})`;
    const test=expr(t.when,scope);
    need(test.type==='boolean','ordinary row Show requires a boolean condition');
    return `(if ${test.code} { ${pt(t.a)} } else { ${pt(t.b)} })`;
  }
  return `priv fn window_height(app: App, item: SourceRow) -> f32 { ${code(tree)} }`;
}

export function drawWindowBranches(branches,s,expr,need) {
  return branches.map(({when,slots})=>{
    const test=expr(when,s);
    need(test.type==='boolean','ordinary row Show requires a boolean condition');
    const arm=i=>slots.flatMap(({slot,hole,arms})=>{
      const t=arms[i];
      if(!t) return [`window_clear_arm(mut app, mut t, id, ${slot}, ${hole.local})`];
      const suffix=t.arm.path.map(k=>`.child(${quote(k)})`).join('');
      const name=`window_${functionName(t)}`;
      return [`let (child, entered) = window_show_arm(mut app, mut t, id, ${slot}, ${hole.local}, ${t.arm.tag},
        ${templateName(t,false)}, row_id(row_key(item))${suffix}, occurrence)`,
        `if entered { bind_${name}(mut t, child, occurrence) }`, `draw_${name}(mut app, mut t, child, item)`];
    });
    return `if ${test.code} ${block(arm(0))} else ${block(arm(1))}`;
  });
}

export function windowArmDispatch(sites) {
  return `priv fn window_site_matches(app: App, b: clots.Binding, row: clots.Inst) -> bool {
    match b.site ${block([...sites.filter(s=>s.row).map(s=>s.arm
      ?`${s.id} => {
        let branch = app.window_instances[row.slot.to_u64() - 2].branches[${s.arm.slot}]
        branch.id == b.instance && branch.arm == ${s.arm.tag}
    }`
      :`${s.id} => b.instance == row`),'_ => false'])}
}`;
}
