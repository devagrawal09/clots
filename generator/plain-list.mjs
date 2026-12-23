import {readFileSync} from 'node:fs';
import {block, expressions, fieldsOf, literal, native, owned, quote, same, scalar} from './plain-expr.mjs';
import {filterInput, filters} from './plain-filter.mjs';
import {checkElementTypePlacement, checkNames, newSchema, ordinaryListSource, seedSchema, structOf} from './plain-schema.mjs';
import {plainMarkup} from './plain-markup.mjs';
import {checkProjection, projectedMap} from './plain-project.mjs';
import {branchGuard, branchRuntime, drawBranches, functionName, templateName} from './plain-branch.mjs';
import {ordinaryWindow, ordinaryWindowEmitter, ordinaryWindowModel} from './ordinary-window.mjs';
import {drawWindowBranches, windowArmDispatch, windowHeightFunction} from './ordinary-window-show.mjs';

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const one=xs=>Array.isArray(xs) && xs.length===1?xs[0]:undefined;
const local=name=>({op:'local',name});
const get=(object,key)=>({op:'get',object,key});
const has=(x,k)=>Object.hasOwn(x??{},k);
const references=(e,name)=>!!(e && typeof e==='object' &&
  (e.op==='local' && e.name===name || Object.values(e).some(v=>references(v,name))));

export function plainFor(plan,need) {
  // v2.3 may reflect host element attributes or event parameters, not a
  // composed/optimistic list. Ordinary markup still has its own admission.
  if (![2,2.3].includes(plan.version) || plan.sources.some(s=>s.kind==='optimistic')) return;
  const loops=[];
  function walk(nodes,inRow=false) {
    for (const v of nodes??[]) {
      if (v.kind==='for') {
        need(!inRow,'nested For is unsupported');
        if (v.each?.op==='array' && v.each.items?.length===0) continue;
        loops.push(v);
      }
      walk(v.children,inRow||v.kind==='for');
      walk(v.fallback,inRow);
    }
  }
  walk(plan.markup);
  need(loops.length<=1,'two live Fors in one component are unsupported');
  const loop=loops[0];
  if(loop) need(loop.key==='identity' && plan.sources.some(s=>s.kind==='store'),
    'For over a non-keyed value: expected an ordinary store list');
  return loop;
}

export function generatePlainList(plan,loop,sheet,options,need) {
  need(!plan.hosts.length,'host calls are unsupported for an ordinary For');
  need(!plan.components?.length,'component expansion is unsupported for an ordinary For');
  checkElementTypePlacement(plan.sources,need);
  const store=one(plan.sources.filter(s=>s.kind==='store'));
  const key=sheet?.list?.key;
  const memos=new Map(plan.memos.map(m=>[m.name,m.value]));
  const deref=e=> {
    const seen=new Set();
    while(e?.op==='read' && memos.has(e.source)) {
      need(!seen.has(e.source),'cyclic list memo');
      seen.add(e.source); e=memos.get(e.source);
    }
    return e;
  };
  const each=deref(loop.each);
  const mapping=each?.op==='project'?projectedMap(each,{key,deref,need}):each?.op==='map'?each:undefined;
  const {view:filter,input}=filterInput(each,mapping,deref,need);
  if(options.window && mapping) {
    const hasShow=nodes=>nodes?.some(v=>v.kind==='show'||hasShow(v.children)||hasShow(v.fallback));
    need(!hasShow(loop.children),'ordinary For map with row Show is unsupported');
    need(false,'ordinary For map is unsupported with the window target');
  }
  const filteredWindow=!!(options.window && filter);
  const {arrayRoot,list,declaration}=ordinaryListSource(store,input,need,filter
    ?'ordinary For filter requires a membership-aware target over the direct store list'
    :undefined);
  need(key,'ordinary For requires a presentation list.key (the identity plan has no business key field)');
  const signals=new Map(plan.sources.filter(s=>s.kind==='signal').map((s,i)=>[
    s.name,{name:`signal_${i}`, value:literal(s.seed,need)},
  ]));
  const {expr,text,temp}=expressions(need);
  const fields=seedSchema(list.value.items,key,need,declaration);
  function record(e,scope,schema=fields,type='SourceRow') {
    const fs=fieldsOf(e,need);
    need(fs.length===schema.size,'ordinary list write must preserve the record shape');
    return `${type} { ${fs.map(f=>{
      const declared=schema.get(f.key), v=expr(f.value,scope);
      need(declared?.type===v.type,`ordinary list write must preserve the type of field ${f.key}`);
      return `${declared.name}: ${owned(v)}`;
    }).join(', ')} }`;
  }
  const seeds=list.value.items.map(e=>record(e,{}));
  const keyName=fields.get(key).name;
  const rowKeyType=native[fields.get(key).type];
  let output=fields, project='', usesMap=false;
  if(each?.op==='project') checkProjection(mapping,fields,need);
  const pure={locals:new Map(mapping?[[mapping.param,scalar(fields,'source')]]:[])};
  function identical(e) {
    if(same(e,local(mapping.param))) return true;
    if(e?.op!=='cond' || !identical(e.then) || !identical(e.else)) return false;
    need(expr(e.test,pure).type==='boolean','ordinary For map condition must be boolean');
    return true;
  }
  if (mapping && !identical(mapping.body)) {
    const fs=mapping.body?.op==='object'?fieldsOf(mapping.body,need):[];
    need(same(fs.find(f=>f.key===key)?.value,get(local(mapping.param),key)),
      `ordinary For map changes or drops key ${key}`);
    const values=fs.map(f=>expr(f.value,pure));
    need(values.every(v=>has(native,v.type)),'ordinary For map must be a pure flat scalar projection');
    output=newSchema(fs,values,need);
    checkNames(output,need);
    project=`priv struct MappedRow { ${structOf(output)} }
priv fn project(source: SourceRow) -> MappedRow { ${record(mapping.body,pure,output,'MappedRow')} }`;
    usesMap=true;
  }

  const signal=name=>{
    const sig=signals.get(name);
    if(sig) return scalar(sig.value.type,`app.signals.${sig.name}`);
  };
  const membership=filters({view:filter,input,deref,fields,expr,signal,need,profile:options.filterProfile});
  let rowsReadList=false;
  function scope(row=false, readList=()=>{}) {
    const seen=new Set();
    const s={
      fields, locals:row?new Map([[loop.item,scalar(output,'item')]]):new Map(),
      array(e,use) {
        const value=deref(e);
        const isSource=same(value,input), isEach=same(value,each);
        if (!isSource && !isEach) {
          if(use!=='length' || value?.op!=='filter') return;
          readList();
          return {length:membership.count(value)};
        }
        readList();
        return {fields:isSource?fields:output,mapped:!isSource&&usesMap,
          ...(filter && isEach?filteredWindow
            ?{length:'view_count(app).to_i64()',count:'view_count(app)',slot:i=>`view_slot(app, ${i})`}
            :{visible:true,length:'app.visible.len().to_i64()'}:{})};
      },
      read(name) {
        const sig=signal(name);
        if (sig) return sig;
        if (!memos.has(name)) return;
        need(!seen.has(name),`cyclic scalar memo ${name}`);
        seen.add(name);
        const v=expr(memos.get(name),s);
        seen.delete(name);
        return v;
      },
    };
    return s;
  }
  const readIndex=(e,s)=>{
    // The usual RX indexOf(list, r => r.key == item.key) is an exact
    // business-key lookup. A more general predicate is still evaluated on
    // the source array before interpreting the resulting position.
    if(e?.op==='findIndex' && same(deref(e.array),input) && e.body?.op==='eq') {
      const target=get(local(e.param),key);
      const rhs=same(e.body.left,target)?e.body.right:same(e.body.right,target)?e.body.left:null;
      if(rhs && !references(rhs,e.param)) {
        const v=expr(rhs,s);
        need(v.type===fields.get(key).type,'store lookup key has the wrong type');
        return {slot:`(app.by_key.lookup(${v.code}) ?? 0u32)`};
      }
    }
    const v=expr(e,s);
    need(v.type==='number','ordinary list path index must be an integer');
    return {index:v.code};
  };

  const actions=new Map(plan.actions.map(a=>[a.name,a]));
  function operation(steps,s,stack=new Set()) {
    const w=one(steps);
    need(w,'ordinary For handlers require one synchronous write or action call');
    if(w.op==='call') {
      const a=actions.get(w.action);
      need(a && !stack.has(a) && a.params.length===w.args.length,'unsupported synchronous action call');
      const values=w.args.map(e=>expr(e,s)), args=new Map();
      const lines=values.map((v,i)=>{
        const it=temp();
        args.set(a.params[i],scalar(v.type,it));
        need(v.type instanceof Map || has(native,v.type),'unsupported ordinary action argument type');
        return `let ${it} = ${owned(v)}`;
      });
      return [...lines,...operation(a.steps,{...s,locals:args},new Set([...stack,a]))];
    }
    need(w.op==='write','ordinary For handlers require a synchronous write');
    if(signals.has(w.source)) {
      const field=signals.get(w.source), v=expr(w.value,s);
      need(!w.path && field.value.type===v.type,`signal write changes the type of ${w.source}`);
      return [`app.signals.${field.name} = ${owned(v)}`,'app.pending = .Signals','true'];
    }
    need(w.source===store.name && (arrayRoot || w.path?.[0]?.key===list.key),
      'ordinary store write must target the For source list');
    const p=arrayRoot?w.path??[]:w.path.slice(1);
    if(p.length===0 && w.value.op==='array')
      return [`app.input(.Replace([${w.value.items.map(e=>record(e,s)).join(', ')}]))`];
    if(p.length===0 && w.value.op==='filter' && same(deref(w.value.array),input)) {
      const f=w.value, target=get(local(f.param),key);
      const rhs=f.body?.op==='ne' &&
        (same(f.body.left,target)?f.body.right:same(f.body.right,target)?f.body.left:null);
      if(rhs && !references(rhs,f.param)) {
        const v=expr(rhs,s);
        need(v.type===fields.get(key).type,'store removal key has the wrong type');
        return [`if app.by_key.lookup(${v.code}) is .Some { app.input(.Remove(${owned(v)})) } else { app.pending = .Signals; true }`];
      }
      const pred=expr(f.body,{...s,locals:new Map(s.locals).set(f.param,scalar(fields,'entry'))});
      need(pred.type==='boolean','store filter predicate must be boolean');
      return ['let values = Vec.new<SourceRow>()',
        `for slot in app.order { let entry = app.rows[slot.to_u64() - 1].value; if ${pred.code} { values.push(entry.clone()) } }`,
        'app.input(.Replace(move values))'];
    }
    if(p.length===0 && w.value.op==='map' && same(deref(w.value.array),input)) {
      const f=w.value, inner={...s,locals:new Map(s.locals).set(f.param,scalar(fields,'entry'))};
      const body=same(f.body,local(f.param))?'entry.clone()':record(f.body,inner);
      return ['let values = Vec.with_capacity<SourceRow>(app.order.len())',
        `for slot in app.order { let entry = app.rows[slot.to_u64() - 1].value; values.push(${body}) }`,
        'app.input(.Replace(move values))'];
    }
    need((p.length===1 || p.length===2) && p[0].index,
      'unsupported ordinary list write: expected row index, list literal, or source filter/map');
    const {slot,index}=readIndex(p[0].index,s);
    const at= index!==undefined?temp():undefined;
    const lines=at?[`let ${at} = ${index}`,`if ${at} < 0 || ${at}.to_u64() > app.order.len() { return false }`]:[];
    if (p.length===1 && at) {
      lines.push(`if ${at}.to_u64() == app.order.len() {
        return app.input(.Insert(app.order.len(), ${record(w.value,s)}))
    }`);
    }
    const target=temp();
    if(at) lines.push(`if ${at}.to_u64() == app.order.len() { return false }`);
    lines.push(`let ${target} = ${slot??`app.order[${at}.to_u64()]`}`,`if ${target} == 0 { return false }`);
    const field=p.length===2?fields.get(p[1].key):undefined;
    if(p.length===2) {
      const v=expr(w.value,s);
      need(field?.type===v.type,`ordinary list write changes the type of field ${p[1].key}`);
      lines.push(`let value = app.rows[${target}.to_u64() - 1].value.clone()`,`value.${field.name} = ${owned(v)}`);
      if(p[1].key!==key) return [...lines,'app.input(.Patch(move value))'];
    } else lines.push(`let value = ${record(w.value,s)}`);
    // Replacing a record or writing a key uses full keyed reconciliation.
    // Never mutate the old map entry before validating the new key set.
    return [...lines,'let values = Vec.with_capacity<SourceRow>(app.order.len())',
      `for slot in app.order { values.push(if slot == ${target} { value.clone() } else { app.rows[slot.to_u64() - 1].value.clone() }) }`,
      'app.input(.Replace(move values))'];
  }

  const {templates,sites,branches,branchSlots,range,rangePath,top,item}=plainMarkup(plan,loop,need,{
    filtered:!!filter,
  });
  const f32=n=>/[.e]/.test(String(n))?String(n):`${n}.0`;
  const defaults={Text:{h:24,token:1},Button:{h:32,token:2},Col:{token:0}};
  const window=ordinaryWindow(sheet,options,top,item,range,seeds.length,defaults,need,branches);
  const windowShow=window?.show;
  const ids=[false,true].flatMap(wrap=>templates.map(t=>({wrap,t})));
  if(window) ids.push({wrap:false,t:top,windowRoot:true});
  const proofs=[];
  function emitTemplate({wrap,t,windowRoot},i) {
    const out=['let t = clots.Template {}'];
    for(const n of t.nodes) {
      const viewport=windowRoot && n.at===range.node;
      const {h,token}=viewport?{h:window.height,token:0}:sheet.roles[n.role]??defaults[n.kind], fixed=h!==undefined&&!wrap;
      const width=n.kind!=='Col' && sheet.list.leafWidth==='hug'?'w: .Hug, ':'';
      const box=h===undefined?`ui.Box { ${width} }`:
        `ui.Box { ${width}h: ${fixed?`.Fixed(${f32(h)})`:`.Hug, min_h: ${f32(h)}`} }`;
      const role=viewport?'.Some(.ScrollView)':n.role?`.Some(.${n.role})`:'.None';
      const action=viewport?'.Scroll':t.ports.some(p=>p.node===n.at&&p.type==='Bind')?'.Press':'.Scope';
      out.push(`let name = literal_node(mut t, ${quote(n.name)})`,
        `let label = literal_node(mut t, ${quote(n.label)})`,
        `t.nodes.push(clots.Spec { parent_local: ${n.parent}, name, label, kind: ${viewport?'.Scroll':`.${n.kind}${n.kind==='Col'?' { align: .Start }':''}`}, box: ${box}, style_token: ${token}, role: ${role}, action: ${action}, fixed_y: ${fixed} })`);
      proofs.push({template:i+1, local:n.at, name:n.name, fixedX:false, fixedY:fixed, staticSubtree:false, layoutBoundary:false,
        ...(t===top && n.at===range.node?{rowRun:{port:range.local,template:viewport?2:i+2,key,order:'indexed',scroll:!!viewport}}:{})});
    }
    for(const p of t.ports) out.push(`t.holes.push(clots.HoleSpec { node: ${p.node}, port: .${p.type}${p.before?`, before_local: ${p.before}`:''} })`);
    return `if true ${block([...out,'c.templates.push(move t)'])}`;
  }
  const catalog=`priv fn literal_node(mut t: clots.Template, value: str) -> clots.Span {
    let at = t.bytes.len()
    t.bytes.push_str(value)
    clots.Span { at, len: value.len }
}
priv fn styles(theme: ui.Theme) -> Vec<ui.Style> {
    let ink = ui.Style { color: .Some(theme.text), font: ui.Font.sized(${f32(sheet.font.size)}, ui.FACE_REGULAR) }
    [ink, ui.Style { bg: .Some(theme.surface), ..ink }]
}
pub fn app_catalog() -> clots.Catalog ${block([
    'let c = clots.Catalog { light: styles(ui.Theme.light()), dark: styles(ui.Theme.dark()) }',
    ...ids.map(emitTemplate),'move c',
  ])}`;
  const projections=templates.map(t=>({t}));
  if(window) projections.push({t:item,leased:true});
  if(windowShow) projections.push(...templates.filter(t=>t.arm).map(t=>({t,leased:true})));
  const emitter=projections.map(({t,leased})=>{
    const {row,arm}=t, name=(leased?'window_':'')+functionName(t), s=scope(row,()=>{if(row)rowsReadList=true;});
    const ps=t.ports.filter(p=>p.type==='Text');
    const bind=t.ports.filter(p=>p.type==='Bind').map(p=>`t.bind(hole(id, ${p.local}), ${p.site}, ${leased?'occurrence':arm?'owner_slot':row?'id.slot.to_u64()':'0'})`);
    const draw=arm?(leased?[]:['let index = id.slot.to_u64() - 1']):row?['let index = slot.to_u64() - 1',
      ...(leased?[]:['let id = app.rows[index].id']),
      `let item = ${usesMap?'project(app.rows[index].value)':`app.rows[index].value${branchSlots?'.clone()':''}`}`]:['let id = ROOT'];
    const cache=leased&&windowShow?'app.window_instances[id.slot.to_u64() - 2].texts':row?'app.rows[index].texts':'app.root_texts';
    ps.forEach((p,j)=>{
      const parts=p.parts.map(e=>text(expr(e,s)));
      draw.push(`let label = ${parts.length===1?parts[0]:`"${parts.map(p=>'${'+p+'}').join('')}"`}`,
        `if ${cache}.len() == ${j} {
      t.text(hole(id, ${p.local}), label)
      ${cache}.push(move label)
  } else if ${cache}[${j}] != label {
      t.text(hole(id, ${p.local}), label)
      ${cache}[${j}] = move label
  }`);
    });
    if(t===item) draw.push(...(leased&&windowShow?drawWindowBranches:drawBranches)(branches,s,expr,need));
    return `priv fn bind_${name}(mut t: clots.Tape, id: clots.Inst${leased?', occurrence: u64':arm?', owner_slot: u64':''}) ${block(bind)}
priv fn draw_${name}(mut app: App, mut t: clots.Tape${arm?`, id: clots.Inst, item: ${usesMap?'MappedRow':'SourceRow'}`:row?', slot: u32':''}${leased&&!arm?`, id: clots.Inst${windowShow?', occurrence: u64':''}`:''}) ${block(draw)}`;
  }).join('\n');
  const dispatch=`priv fn dispatch(mut app: App, b: clots.Binding, local: u32) -> bool {
    match b.site ${block([...sites.map(s=>`${s.id} => ${block([
      `if local != ${s.at} { return false }`,
      ...branchGuard(s,!!windowShow),
      ...(s.row?[`let source = app.rows[${filter?'b.owner':branchSlots?'b.occurrence':'b.instance.slot.to_u64()'} - 1].value`, `let item = ${usesMap?'project(source)':'source'}`]:[]),
      ...operation(s.steps,scope(s.row)),
    ])}`),'_ => false'])}
}`;
  const signalFields=[...signals.values()];
  const rowPath=rangePath.map(p=>`.child(${quote(p)})`).join('');
  const types=`pub struct SourceRow { ${structOf(fields)} }
priv struct Signals { ${signalFields.map(s=>`${s.name}: ${native[s.value.type]}`).join(', ')} }
priv fn signals() -> Signals { Signals { ${signalFields.map(s=>`${s.name}: ${s.value.code}`).join(', ')} } }
priv fn seed() -> Vec<SourceRow> { [${seeds.join(', ')}] }
priv fn row_key(row: SourceRow) -> ${rowKeyType} { ${rowKeyType==='str'?`row.${keyName}.clone()`:`row.${keyName}`} }
priv fn row_id(key: ${rowKeyType}) -> ui.Id { ui.key("root")${rowPath}.child(${rowKeyType==='str'?'key':'"$key"'}) }
priv fn valid_row(row: SourceRow) -> bool {
    ${[...fields.values()].filter(f=>f.type==='number').map(f=>`row.${f.name} >= -9007199254740991 && row.${f.name} <= 9007199254740991`).join(' && ')||'true'}
}
${project}`;
  // No wrapping build of an ordinary list has been compared with the web or
  // with stock. Until one passes, the mode is refused rather than generated.
  need(!options.wrapping,'ordinary For with wrapping is unsupported');
  const constants=`const WRAP: bool = ${options.wrapping??false}
const RANGE: u32 = ${range.local}
const ROWS_READ_LIST: bool = ${rowsReadList}
const FILTERED: bool = ${!!filter}
${ids.map(({wrap,t,windowRoot},i)=>`const ${windowRoot?'WINDOW_ROOT':templateName(t,wrap)}: u32 = ${i+1}`).join('\n')}`;
  const full=branchRuntime(read('plain-list.blood'),{branchSlots,filtered:!!filter},read)
    .replaceAll('RowKey',rowKeyType).replace('key.clone()',rowKeyType==='str'?'key.clone()':'key');
  const filterRuntime=filter?[read('plain-filter.blood')]:[];
  const mount=emitter;
  const update=(window
    ?[ordinaryWindowModel(membership.model([full,...filterRuntime].join('\n\n'),'full'),need,filteredWindow,windowShow),
      membership.code()].join('\n\n')
    :membership.model([full,membership.code(),...filterRuntime].join('\n\n'),'full'));
  return {code:['namespace clots_app',constants,types,catalog,mount,dispatch,update,
    read('order.blood').replace('namespace clots_app','')].join('\n\n'),
    tier:filter?'ordinary-filter':each?.op==='project'?'ordinary-project':mapping?'ordinary-map':'ordinary',
    ...(window?{window:membership.model(ordinaryWindowEmitter(window,rowKeyType,rowPath,filteredWindow,
      code=>membership.model(code,'window-occurrences'),need,windowShow&&[
        windowHeightFunction(windowShow.tree,scope(true),expr,need),
        windowArmDispatch(sites),
      ]),'window')}:{}),
    proofs,ir:{root:top,row:item,loop},catalog,mount,update};
}
