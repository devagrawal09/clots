import {readFileSync} from 'node:fs';
import {proveWindowShow} from './ordinary-window-show.mjs';

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const pt=n=>Number.isInteger(n) && !/[eE]/.test(String(n))?`${n}.0`:String(n);

// Ordinary columns have no padding, gap, horizontal wrapping, or margin.
// Fixed leaves and exact sums of those leaves are the only advances proved
// here. A fixed group with overflowing children is not a valid row proof.
export function ordinaryWindow(sheet,options,top,item,range,seedCount,defaults,need,branches) {
  if(!options.window) return null;
  const w=sheet?.window;
  need(w,'ordinary window requires a presentation window declaration');
  need(w.profile==='fixed' && w.extent==='exact' && !options.wrapping,
    'ordinary window requires a fixed exact row advance');
  need(w.edges==='ListAt','ordinary window requires ListAt edges');
  const height=Math.fround(w.h);
  const overscan=Math.fround(w.overscan);
  need(height>0 && Number.isFinite(height),'ordinary window requires a positive finite viewport');

  const add=(a,b)=>{
    const sum=a+b;
    need(Number.isFinite(sum) && sum===Math.fround(sum),'ordinary window requires exact fixed advance sums');
    return sum;
  };
  function heightOf(template,n) {
    if(template===top && n.at===range.node) return height;
    const {h}=sheet.roles[n.role]??defaults[n.kind];
    const fixed=h===undefined?undefined:Math.fround(h);
    if(n.kind!=='Col') return fixed;
    const content=template.nodes.filter(c=>c.parent===n.at).reduce((y,c)=>add(y,heightOf(template,c)),0);
    need(fixed===undefined || content<=fixed,'ordinary window fixed group overflows its height');
    return fixed??content;
  }
  const show=branches.length?proveWindowShow(item,branches,sheet,defaults,add,need):null;
  const advance=show?.tree.max??heightOf(item,item.nodes[0]);
  need(Number.isFinite(advance) && advance>0,'ordinary window requires a positive finite row advance');
  let topY=0;
  for(let n=top.nodes[range.node-1];n.parent;n=top.nodes[n.parent-1]) {
    const parent=top.nodes[n.parent-1];
    need(parent.kind==='Col' && sheet.roles[parent.role]?.h===undefined,
      'ordinary window requires an unbounded column ancestor');
    for(const s of top.nodes) if(s.parent===parent.at && s.at<n.at) topY=add(topY,heightOf(top,s));
  }
  heightOf(top,top.nodes[0]);
  // WindowRun.reconcile_uniform verifies the same count/product proof at
  // runtime. Check the seed now, then guard every size-changing input.
  const bits=new DataView(new ArrayBuffer(4));
  bits.setFloat32(0,advance);
  const repr=bits.getUint32(0);
  let odd=(repr&0x7fffff)|((repr&0x7f800000)?0x800000:0);
  while(!(odd&1)) odd>>>=1;
  const cap=show?.cap??Math.floor(0x1000000/odd);
  need(seedCount<=cap && Number.isFinite(Math.fround(seedCount*advance)),
    'ordinary window seed exceeds the exact uniform extent bound');
  return {height,advance,overscan,topY,range:range.node,show};
}

// Reuse the ordinary typed model declarations and input admission. The
// independent publisher owns logical edits and the physical seat lifetime;
// it never builds the whole list only to throw it away.
export function ordinaryWindowModel(base,need,filtered,show) {
  let code=base;
  const viewRow=filtered?`    view_key: u64 = 0
    view_rank: u64 = 0
`:'';
  const viewApp=filtered?`    priv window_order: Vec<u32> = []
    priv window_keys: Map<u64, u32> = Map.new<u64, u32>()
    priv last_view_key: u64 = 1
`:'';
  const edits=[
    ['    Replace(Vec<SourceRow>)','    Scroll(f32)\n    Replace(Vec<SourceRow>)'],
    ['priv struct LiveRow {\n',`priv struct LiveRow {\n    rank: u64 = 0\n${viewRow}`],
    ['pub struct App {',`pub struct App {
${viewApp}    priv seats: Vec<clots.WindowSeat> = []
    priv windowed: bool = false
    priv offset: f32 = 0.0
    priv explicit_scroll: bool = false
    priv consumed: u64 = 0`],
    ['    if app.mounted && !(app.pending is .Idle)',`    if input is .Scroll(y) { return ui_scroll(mut app, y) }
    if app.mounted && !(app.pending is .Idle)`],
    ['.Replace(rows) => { if !valid_list(rows)',`.Scroll(_) => return false
        .Replace(rows) => { if app.windowed && !window_extent(rows.len()) { return false }
            if !valid_list(rows)`],
    ['if !app.mounted || !valid_row(row) || at > app.order.len()','if !app.mounted || (app.windowed && !window_extent(app.order.len() + 1)) || !valid_row(row) || at > app.order.len()'],
    ['pub fn App.emit(mut app: App, mut t: clots.Tape) -> bool {','pub fn App.emit(mut app: App, mut t: clots.Tape) -> bool {\n    if app.windowed { return false }'],
    ['pub fn App.fresh(app: App, mut t: clots.Tape) {','pub fn App.fresh(app: App, mut t: clots.Tape) {\n    assert !app.windowed'],
    ['pub fn App.route(mut app: App, r: clots.Records, event: clots.Routed, bytes: Vec<u8>) -> bool {\n    app.stopped = ""\n',`pub fn App.route(mut app: App, r: clots.Records, event: clots.Routed, bytes: Vec<u8>) -> bool {
    app.stopped = ""
    if app.windowed { return window_route(mut app, r, event, bytes) }
`],
  ];
  if(show) edits.push(['    priv seats: Vec<clots.WindowSeat> = []',`    priv seats: Vec<clots.WindowSeat> = []
    priv window_instances: Vec<WindowInstance> = []
    priv window_free: Vec<u32> = []`]);
  for(const [from,to] of edits) {
    need(code.split(from).length===2,`ordinary window is missing its typed model hook: ${from}`);
    code=code.replace(from,()=>to);
  }
  const pending='        .Input(input) => match move input {';
  need(code.split(pending).length===(filtered?3:2),'ordinary window is missing its publisher input hooks');
  code=code.replaceAll(pending,pending+'\n            .Scroll(_) => assert false');
  return code;
}

export function ordinaryWindowEmitter(w,keyType,keyPath,filtered,occurrences=code=>code,need,showCode) {
  let source=read('ordinary-window.blood');
  if(w.show) {
    const between=(from,to,replacement)=>{
      const a=source.indexOf(from), b=source.indexOf(to,a+from.length);
      need(a>=0 && b>a,`ordinary window Show missing runtime section: ${from}`);
      source=source.slice(0,a)+replacement+source.slice(b);
    };
    const hook=(from,to)=>{
      need(source.split(from).length===2,`ordinary window Show missing runtime hook: ${from}`);
      source=source.replace(from,()=>to);
    };
    const runtime=read('ordinary-window-show.blood')
      .replace('@BRANCH_SLOTS@',String(w.show.slots))
      .replace('@EMPTY_BRANCHES@',Array(w.show.slots).fill('RowBranch {}').join(', '));
    const [instances,index]=runtime.split('// @INDEX@');
    between('priv fn window_extent','priv fn window_allocate',
      `priv fn window_extent(n: u64) -> bool {
    n <= ${w.show.cap}u64 && std.f32.is_finite(n.to_f32() * WINDOW_ADVANCE)
}\n`);
    hook('    priv wanted: Vec<clots.WindowWant> = []',`    priv wanted: Vec<clots.WindowWant> = []
    priv physical: Map<u32, clots.Inst> = Map.new<u32, clots.Inst>()
    priv leased: Vec<clots.WindowSeat> = []`);
    hook('priv fn window_edit(mut app: App)', 'priv fn window_edit(mut app: App, mut state: WindowState)');
    between('    let view_changed =','    match move pending',`    if pending is .Idle && state.root { return }
    let old = Vec.new<u64>()
    let anchor: Option<clots.WindowPoint> = if app.explicit_scroll { .None } else { state.run.seek(app.offset) }
    if structural && anchor is .Some(_) {
        for slot in app.order { old.push(window_key(app, slot)) }
    }
`);
    between('    // @REFRESH@','pub fn window_emit',`    window_index(app, mut state.run)
    if anchor is .Some(point) { window_rebase(mut app, state.run, old, point) }
}\n\n${index}\n`);
    hook('    window_edit(mut app)','    window_edit(mut app, mut state)');
    hook('    let extent = window_top(n)','    let extent = state.run.extent()');
    between('    assert state.run.reconcile_uniform','    let range =',`    assert state.run.reconcile(mut state.pool, state.wanted, mut state.retired, mut state.leased)
`);
    between('    for id in state.retired','        if seat.pinned {',`    // The pool leases only rows. Allocate Records ids for rows and arms
    // together, in Tape order, so their slots cannot alias or skip ahead.
    for id in state.retired {
        let physical = state.physical.remove(id.slot) ?? clots.Inst {}
        t.remove(range, physical)
        window_drop_row(mut app, physical)
    }
    let counts = clots.WindowCounts { logical: n, resident: state.leased.len(), left: state.retired.len(), indexed_runs: 1 }
    let next = Vec.with_capacity<clots.Inst>(state.leased.len())
    let old = Vec.with_capacity<clots.Inst>(prior.len())
    let live = Map.with_capacity<u32, clots.Inst>(prior.len())
    let anchor = 0u64
    let first_sized = true
    for lease in state.leased {
        let seat = lease
        let key = seat.point.row.key
        let slot = occurrence_slot(app, key)
        if seat.fresh {
            counts.entered += 1
            seat.instance = window_take_instance(mut app)
            state.physical.insert(lease.instance.slot, seat.instance)
            let business = row_key(app.rows[slot.to_u64()-1].value)
            t.mount(seat.instance, FIXED_ROW, key, row_id(business))
            bind_window_row(mut t, seat.instance, key)
        } else {
            seat.instance = state.physical.lookup(lease.instance.slot) ?? clots.Inst {}
            live.insert(seat.instance.slot, seat.instance)
        }
        next.push(seat.instance)
        app.seats.push(seat)
`);
    hook('        draw_window_row(mut app, mut t, slot, seat.instance)',
      '        draw_window_row(mut app, mut t, slot, seat.instance, key)');
    hook('    reconcile(mut t, range, old, next)',`    for seat in prior {
        if (live.lookup(seat.instance.slot) ?? clots.Inst {}) == seat.instance { old.push(seat.instance) }
    }
    reconcile(mut t, range, old, next)`);
    hook('seat.point.row.key == key && seat.instance == b.instance',
      'seat.point.row.key == key && window_site_matches(app, b, seat.instance)');
    source+=`\n${instances}\n${showCode.join('\n\n')}\n`;
  }
  return source
    .replace('// @OCCURRENCES@',()=>filtered?occurrences(read('ordinary-window-filter.blood')):read('ordinary-window-direct.blood'))
    .replaceAll('@VIEW_ORDER@',filtered?'app.window_order':'app.order')
    .replace('@VIEW_CHANGED@',filtered?'window_membership_changed(app, pending, structural)':'structural')
    .replace('// @REFRESH@',filtered?'if view_changed { window_refresh(mut app, false) }':'')
    .replace('@FRESH_ROW@',filtered?', view_key: row.view_key':'')
    .replace('// @FRESH_VIEW@',filtered?'window_refresh(mut scratch, true)':'')
    .replaceAll('RowKey',keyType)
    .replace('@RANGE_PATH@',()=>keyPath)
    .replace('@VIEW@',pt(w.height)).replace('@ADVANCE@',pt(w.advance))
    .replace('@OVERSCAN@',pt(w.overscan)).replace('@TOP@',pt(w.topY))
    .replace('@RANGE_NODE@',String(w.range));
}
