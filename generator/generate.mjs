import {keyPlan,keyRuntime} from './keys.mjs';
import {geometryPorts,windowTarget} from './window.mjs';
import {proveWindowFacts,windowFacts} from './window-facts.mjs';
import {windowFilter,firstPage,deltas,denseProjectors} from './first.mjs';
import {external} from './external.mjs';
import {lower,Unsupported} from './core/lower.mjs';
import {keyedSource} from './core/keyed.mjs';
import {requests,requestPlan} from './requests.mjs';
import {admit} from './admit.mjs';
import {ordered} from './host-order.mjs';
import {generateScalar} from './scalar.mjs';
import {readFileSync} from 'node:fs';
import {catalog} from './catalog.mjs';
import {validateSheet} from './sheet.mjs';
import {composedIR,visit,same} from './markup.mjs';
import {listIR} from './list-ir.mjs';
import {validate} from './validate.mjs';
import {enumerate,outputs} from './ports.mjs';
import {handlers} from './handlers.mjs';
import {heldField} from './field.mjs';
import {heldText} from './held-text.mjs';
import {plainFor, generatePlainList} from './plain-list.mjs';
import {projectedFor} from './plain-project.mjs';
import {checkPlanOps} from './plan-ops.mjs';
import {applyRuntime} from './apply.mjs';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');

function showCode(p,output,value) {
  if(!p) return '';
  return `if ${output}.displayed != ${value}.${p.field} {
        if ${value}.${p.field} {
            if ${output}.arm.slot == 0 { ${output}.allocated += 1; ${output}.arm.slot = ${output}.allocated }
            assert ${output}.arm.generation < 4294967295u32
            ${output}.arm.generation += 1
            t.mount(${output}.arm, 5, ${output}.arm.slot.to_u64(), ui.key("root").child("notice"))
            t.show(hole(ROOT, ${p.local}), 1, ${output}.arm)
        } else { t.show(hole(ROOT, ${p.local}), 0, clots.Inst {}) }
        ${output}.displayed = ${value}.${p.field}
    }`;
}
// Takes a checked plan and a style sheet. Returns the app's Blood source in `code`, and for a
// virtualized list the extra file in `window`. Throws Unsupported for anything it cannot do.
export function generate(plan,options={}) {
  const need=(test,msg)=>{if(!test) throw new Unsupported(`clots: ${msg}`);};
  for(const f of options.features??[]) need(false,`unsupported requested feature ${f}`);
  checkPlanOps(plan);
  const wrapping=options.wrapping??false;
  need(typeof wrapping==='boolean','wrapping must be a boolean');
  need(options.window===undefined || typeof options.window==='boolean','window target must be selected explicitly');
  if(options.window) need(plan.sources.some(s=>s.kind==='store'),'window site requires a keyed store');
  const ordinary=plainFor(plan,need);
  projectedFor(plan,ordinary,options,need);
  let {sheet}=options;
  if(sheet!==undefined) validateSheet(sheet,plan,need);
  if(sheet?.window) need(options.window===true,'window sheet requires the window target');
  if(ordinary) return generatePlainList(plan,ordinary,sheet,options,need);
  if(!plan.sources.some(s=>s.kind==='store')) return generateScalar(plan,options);
  const normalized=keyPlan(plan,sheet,need);
  ({plan,sheet}=normalized);
  const keySpec=normalized.key;
  validate(plan,need,sheet);
  const ir=plan.version===2.3?composedIR(plan,need,sheet):listIR(plan,need);
  ir.keySpec=keySpec;
  const {loop,show}=ir;
  need(loop.key==='identity' && loop.each.source===plan.memos[0].name,'expected keyed identity For over visible memo');
  need(same(show.when,{op:'gt',left:{op:'length',array:loop.each},right:{op:'literal',value:0}}),'unsupported Show guard; expected nonempty For');
  const {keyed,tier}=admit(plan,ir,need);
  enumerate(ir);
  visit([ir.rootPorts,ir.rowPorts],e=>{
    if(e.op==='read') need(e.source!==keyed.list.name,'materialized visible list read outside the Show/For');
  });
  const extra=plan.memos.slice(2);
  const abi=requestPlan(plan,ir,need);
  const assignment=abi.assignment.host;
  const typed=source=>assignment.returns==='number'
    ?source.replaceAll('value: Option<str>','value: Option<i64>').replace('.Text(owner.clone())','.Num(owner)') : source;
  const core={...plan,version:2,hosts:[{...assignment,params:['number']}],actions:[abi.claim],sources:[...plan.sources,{kind:'signal',name:'__nonempty',seed:{op:'literal',value:false}},{kind:'signal',name:'__visibleCount',seed:{op:'literal',value:0}}]};
  // The external membership port is backed by an actual boolean read
  // from the checked filter. It need not occupy a particular field index.
  const items=plan.sources.find(s=>s.kind==='store').seed.fields[0].value.items;
  const filter=plan.memos[0].value;
  const gate=filter.body.op==='and'?filter.body.left:filter.body;
  const mask=ir.hosted && gate.op==='get' && same(gate.object,{op:'local',name:filter.param})?gate.key:null;
  if(!keySpec.direct && ir.rootPorts.some(p=>p.effect)) need(mask && items.every(item=>typeof item.fields?.find(f=>f.key===mask)?.value.value==='boolean'),
    'membership request requires a boolean row field guarding the visible filter');
  const input=ir.rootPorts.find(p=>p.input);
  function seed(ctx) { return ctx.expr(ctx.s.seed,ctx.init,'0'); }
  // Compiler hooks operate only on trusted template syntax. Keep
  // quoted payloads separate until every hook has run. A raw NUL cannot occur in a quoted Blood string or an identifier.
  const literals=[];
  const literalSlot=payload=>`\0${literals.push(payload)-1}\0`;
  function finish(fragment) {
    const parts=fragment.split('\0');
    need(parts.length%2===1,'unbalanced internal literal slots');
    for(let i=1;i<parts.length;i+=2) {
      const index=Number(parts[i]);
      need(Number.isSafeInteger(index) && index>=0 && index<literals.length,'invalid internal literal slot');
      parts[i]=literals[index];
    }
    return parts.join('');
  }
  return lower(core,{store:{literalSlot,keyed,
    keyArgument:`occurrence(g.keys, ${keySpec.string?'text':'number'}(arg))`,
    resumeArgument:`Value.${keySpec.string?'Text':'Num'}(business(g.keys, f.arg))`,
    pointMap:keyed.pointMap,countOnly:true,seed,emit(ctx){
    // The only user identifiers used as Blood identifiers are ABI tags
    // and SourceRow field names. Treat them like literals until assembly.
    ctx.identifier=literalSlot;
    const {init,claimSource,expr,slot,block,str,intern,computes}=ctx;
    need(computes.length===0,'compact keyed target requires signal-only slots');
    const box=heldField(plan,ir,ctx), text=heldText(plan,ir,ctx);
    const runtime=text.runtime(`${read('core/list-graph.blood')}
${claimSource}`);
    const cat=catalog(ir,str,need), ports=outputs(ir,ctx,need,options.window);
    const pre=[`g.nodes[${slot('__nonempty')}].value = .Flag(n != 0)`,`g.nodes[${slot('__visibleCount')}].value = .Num(n.to_i64())`];
    for(const m of extra) {
      visit(m.value,e=>{if(e.op==='read') need(e.source!==keyed.list.name,'extra memo reads materialized visible list');});
      const v=expr(m.value,pre,'0');
      pre.push(`g.nodes[${slot(m.name)}].value = move ${v}`);
    }
    const projection=firstPage(read('initial.blood'),ir,keyed,items,ctx)+keyedSource(keyed,ctx,ports.rows,[...pre,...ports.header],ports.other)
      .replace('    s.page.rows[i] = move next', '    s.prior.push(std.mem.replace(mut s.page.rows[i], move next))')
      .replace(/    let diff = !s\.changes[^\n]+/,'    let diff = !s.changes.is_empty() || s.page.head != next.head').replace('@PALETTE_CHANGED@','s.page.head.dark != next.head.dark').replace('@PUBLISH@','')
      .replace('    s.serial += 1',tier==='full'?`    s.serial += 1
    s.index.source = .None
    s.graph.all_visible = true
    s.graph.all_count = true
    s.graph.all_row = true`:'    s.serial += 1').replace('    s.serial += 1','    s.serial += 1\n    if s.serial == 1 { return first_page(mut s) }');
    need(projection.includes('s.prior.push('),'missing keyed patch value hook');
    need(projection.split('    s.page = move next\n').length===2,'missing displayed header hook');
    const routing=handlers(plan,ir,ctx,need,abi);
    const effects=requests(abi,ctx,sheet);
    const range=ir.gate?.arm[0].ports[0]??ir.rootPorts.find(p=>p.port==='Rows');
    const notice=ir.rootPorts.find(p=>p.port==='Show' && !p.branch);
    // A range may be a host group child or extracted into its own arm.
    // Derive its site from the same preorder parents used by Records.
    const path=[];
    for(let n=ir.feed??ir.root[range.node-1];n;n=ir.root[n.parent-1]) if(n.name) path.unshift(n.name);
    const key=path.map(segment=>`.child(${str(segment)})`).join('');
    const branch=ir.gate?read('branch.blood').replaceAll('@GATE@',ir.gate.local).replace('@HAS_EMPTY@',!!ir.gate.fallback):'';
    const rootSites=ir.rootPorts.filter(p=>p.port==='Bind').length;

    init.push('g.allocated = 0');
    const update=ports.update+'\n'+branch+box.fns+text.fns+text.fresh(read('update.blood'))
      .replace('@BOX_STATE@',box.state+text.state).replace('@BOX_OPEN@',box.open('s')).replace('@BOX_CLOSE@',box.close('s')).replace('@BOX_FRESH@',box.fresh)
      .replace('@ROW_CALLS@',ir.rowPorts.length+2)
      .replace('@HEAD_CALLS@',ir.rootPorts.length+4)
      .replace('@ROW_TEXT@',ir.rowPorts.filter(p=>p.port==='Text').length*12)
      .replace('struct State {',`pub struct State {\n    ${ir.hosted?'pending: Pending = Pending {}, ':''}handler: Option<fn(State,HostRequest) -> Option<HostInput>> = .None`)
      .replace('    let first = s.out.revision',ir.hosted?'    if has_request(s) { complete(mut s, .None) }\n    let first = s.out.revision':'    let first = s.out.revision')
      .replace('@VIEWPORT@',ir.gate?'switch_range(mut s.out, mut t, first, s.page.show, s.out.offset)':
        'if first || s.out.sent != s.out.offset { t.scroll(hole(ROOT, RANGE), s.out.offset) }\n    s.out.sent = s.out.offset')
      .replace('@FRESH_VIEWPORT@',ir.gate?'switch_range(mut out, mut t, true, page.show, s.out.offset)':'t.scroll(hole(ROOT, RANGE), s.out.offset)')
      .replace('@SHOW@',showCode(notice,'s.out','s.page.head')).replace('@FRESH_SHOW@',showCode(notice,'out','page.head'));
    const mount=deltas(projection.replace('    s.page = move next\n',line=>box.settle+line),need)+'\n'+ports.mount;
    let code=`namespace clots_app
const WRAP: bool = ${wrapping}
const SELECTION: u64 = ${ir.composed?slot(sheet.bindings.selected):0}
const RANGE: u32 = ${range.local}
const ROOT_SITES: u32 = ${rootSites}
const MATCH_FIELD: u64 = ${mask?intern(mask):0}
const QUERY_FIELD: u64 = ${input?slot(input.input):0}
fn feed_key() -> ui.Id { ui.key("root")${key} }
fn row_key(g: Graph, token: u64) -> ui.Id {
    let id = business(g.keys, token.to_i64())
    let parent = feed_key().child(${str(ir.host?.row.key??'row')})
    ${keySpec.string?'parent.child(id)':'if id < 0 { parent.child("$id") } else { parent.index(id.to_u64()) }'}
}
${runtime}
priv fn init_graph(n: u64, wrapping: bool) -> Graph ${block(['let g = Graph {}',...init,'move g'])}
${cat.code}
${ports.types}
enum Change { Reset, Insert(u64, i64), Remove(u64, i64), Patch(u64, i64), Theme }
${mount}
${update}
${effects}
${routing.fns}
${typed(read('dispatch.blood')).replace('@BOX_ROUTE@',box.route).replace('@SWITCH@',routing.arms).replace('    match b.site {','    let previous = latest_call(s)\n    match b.site {').replace('    let _ = refresh(mut s)','    serve(mut s, previous)')}
${typed(read('app.blood'))}
${read('order.blood').replace('namespace clots_app','')}`;
    const facts=options.window?proveWindowFacts(keyed,items,ctx):null;
    code=external(code,read('external.blood').replace('@REPLY@',assignment.returns==='number'?'i64':'str')
      .replace('@PENDING_HOST@',()=>read('pending-host.blood')),items,ir,ctx,mask,keyed,need,
      options.window?geometryPorts(ir,need):undefined,facts&&new Set(facts.facts.map(f=>f.key)));
    code=code.replaceAll('Node { kind: .Signal, ', 'Node { ').replaceAll('Node { kind: .Signal }','Node {}');
    code=ordered(code,need)+'\n'+read('host-order.blood');
    code=keyRuntime(code,keySpec,ctx,need);
    code=applyRuntime(code,need);
    code=text.refresh(denseProjectors(code,ir,keyed,items,ctx,need));
    const window=options.window?windowTarget(code,ir,text.fresh(read('window_emit.blood'))
      .replace('@BOX_OPEN@',box.open('g')).replace('@BOX_CLOSE@',box.close('g')).replace('@BOX_COPY@',box.copy),need):null;
    if(window) {
      code=window.code+'\n'+windowFilter(read('window_filter.blood'),ir,keyed,items,ctx);
      code=windowFacts(code,ir,facts,need);
    }
    const a=code.indexOf('priv fn first_page('), b=code.indexOf(ports.update), c=code.indexOf('// Debug rebuild:',b);
    return {code:finish(code),window:window?.emitter,tier,proofs:cat.proofs,ir,catalog:finish(cat.code),
      mount:finish(code.slice(a,b)).trimEnd(),update:finish(code.slice(b,c)).trimEnd()};
  }}});
}
