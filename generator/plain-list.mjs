import {identifier} from './identifiers.mjs';
import {readFileSync} from 'node:fs';
import {block, expressions, fieldsOf, literal, native, owned, quote, same, scalar} from './plain-expr.mjs';

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const one=xs=>Array.isArray(xs) && xs.length===1?xs[0]:undefined;
const local=name=>({op:'local',name});
const get=(object,key)=>({op:'get',object,key});
const readName=source=>({op:'read',source});
const has=(x,k)=>Object.hasOwn(x??{},k);
const references=(e,name)=>!!(e && typeof e==='object' &&
  (e.op==='local' && e.name===name || Object.values(e).some(v=>references(v,name))));

export function plainFor(plan,need) {
  if (plan.version!==2 || plan.sources.some(s=>s.kind==='optimistic')) return;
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
  need(!options.window,'ordinary For does not support the window target');
  need(!plan.hosts.length,'host calls are unsupported for an ordinary For');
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
  need(each?.op!=='filter','ordinary For filter requires a membership-aware target');
  need(!['sort','reverse','reorder'].includes(each?.op),'ordinary For reorder is unsupported');
  const mapping=each?.op==='map'?each:undefined;
  const input=deref(mapping?.array??each);
  const storeRead=store && readName(store.name);
  const arrayRoot=store?.seed?.op==='array' && same(input,storeRead);
  const list=arrayRoot?{value:store.seed}:store?.seed?.op==='object' &&
    store.seed.fields.find(f=>same(input,get(storeRead,f.key)));
  need(list?.value?.op==='array',
    'For over a non-keyed value: expected one ordinary store array or list field');
  need(list.value.items.length && list.value.items.every(item=>item?.op==='object'),
    'For over a non-keyed value: a nonempty record seed is required to prove row shape');
  need(key,'ordinary For requires a presentation list.key (the identity plan has no business key field)');
  const signals=new Map(plan.sources.filter(s=>s.kind==='signal').map((s,i)=>[
    s.name,{name:`signal_${i}`, value:literal(s.seed,need)},
  ]));
  const {expr,text,temp}=expressions(need);
  const newSchema=(fields,values)=>new Map(fields.map((f,i)=>[
    f.key,{name:identifier(f.key,need), type:values[i].type},
  ]));
  const seedFields=fieldsOf(list.value.items[0],need);
  const fields=newSchema(seedFields,seedFields.map(f=>literal(f.value,need)));
  need(['string','number'].includes(fields.get(key)?.type),
    `For over a non-keyed value: list.key ${key} is not a string or integer field`);
  function checkNames(schema) {
    // Escaped keyword and ordinary identifier spellings name the same field.
    const names=[...schema.values()].map(f=>f.name.replace(/^r#/,''));
    need(new Set(names).size===names.length,'ambiguous exported row fields');
  }
  checkNames(fields);
  const structOf=schema=>[...schema.values()].map(f=>`${f.name}: ${native[f.type]} = ${f.type==='string'?'""':f.type==='boolean'?'false':'0'}`).join(', ');
  function record(e,scope,schema=fields,type='SourceRow') {
    const fs=fieldsOf(e,need);
    need(fs.length===schema.size,'ordinary list write must preserve the record shape');
    return `${type} { ${fs.map(f=>{
      const declared=schema.get(f.key), v=expr(f.value,scope);
      need(declared?.type===v.type,`ordinary list write must preserve the type of field ${f.key}`);
      return `${declared.name}: ${owned(v)}`;
    }).join(', ')} }`;
  }
  const seen=new Set();
  const seeds=list.value.items.map(e=>{
    const fs=fieldsOf(e,need);
    for(const f of fs) literal(f.value,need);
    const k=fs.find(f=>f.key===key)?.value?.value;
    need(k!==undefined && !seen.has(k),`duplicate or missing seed key ${key}`);
    seen.add(k);
    return record(e,{});
  });
  const keyName=fields.get(key).name;
  const rowKeyType=native[fields.get(key).type];
  let output=fields, project='', usesMap=false;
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
    output=newSchema(fs,values);
    checkNames(output);
    project=`priv struct MappedRow { ${structOf(output)} }
priv fn project(source: SourceRow) -> MappedRow { ${record(mapping.body,pure,output,'MappedRow')} }`;
    usesMap=true;
  }

  let rowsReadList=false;
  function scope(row=false, readList=()=>{}) {
    const seen=new Set();
    const s={
      fields, locals:row?new Map([[loop.item,scalar(output,'item')]]):new Map(),
      array(e) {
        const isSource=same(deref(e),input), isEach=same(deref(e),each);
        if (!isSource && !isEach) return;
        readList();
        return {fields:isSource?fields:output,mapped:!isSource&&usesMap};
      },
      read(name) {
        const sig=signals.get(name);
        if (sig) return scalar(sig.value.type,`app.signals.${sig.name}`);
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
        return `let ${it} = ${v.code}`;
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
        return [`if app.by_key.lookup(${v.code}) is .Some { app.input(.Remove(${v.code})) } else { app.pending = .Signals; true }`];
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

  const leaves=new Set(['b','em','i','span','small','code','mark','s','del','ins','strong','label','h1','h2','h3','h4','h5','h6']);
  const groups=new Set(['section','main','article','aside','header','footer','div','nav','p','li','ul','ol']);
  const templates=[], sites=[];
  let range, rangePath;
  function template(view,row) {
    const t={nodes:[],ports:[]};
    templates.push(t);
    function port(n,type,extra={}) {
      const p={local:t.ports.length+1,node:n.at,type,...extra};
      t.ports.push(p); return p;
    }
    function node(parent,name,kind,role) {
      const n={at:t.nodes.length+1,parent,name,kind,role,label:''};
      t.nodes.push(n); return n;
    }
    function put(n,xs) {
      const parts=xs.map(x=>x.value);
      if(parts.every(p=>p?.op==='literal'&&typeof p.value!=='boolean')) n.label=parts.map(p=>p.value).join('');
      else port(n,'Text',{parts});
    }
    function walk(v,parent,name,path) {
      if(v===loop) {
        const n=node(parent,name,'Col',null);
        range=port(n,'Rows');
        rangePath=path;
        return;
      }
      if(v.kind==='for' && v.each?.op==='array' && v.each.items?.length===0) return;
      if(v.kind==='text') { put(node(parent,name,'Text','Label'),[v]); return; }
      need(v.kind==='element' && !v.attrs?.length,`unsupported ordinary For markup ${v.tag??v.kind}`);
      const children=v.children, events=v.events;
      const button=v.tag==='button', leaf=leaves.has(v.tag);
      need(button||leaf||groups.has(v.tag),`unsupported ordinary For element ${v.tag}`);
      const kind=button?'Button':leaf?'Text':'Col';
      const role=button?'Button':leaf?/^h[1-6]$/.test(v.tag)?'Heading':'Label':'Group';
      const n=node(parent,name,kind,role);
      if(button||leaf) {
        need(children.every(c=>c.kind==='text'),`ordinary For ${v.tag} requires text children`);
        put(n,children);
      } else children.forEach((c,i)=>{
        const k=`${c.tag??c.kind}-${i+1}`;
        walk(c,n.at,k,[...path,k]);
      });
      if(events.length) {
        const e=one(events);
        need(button && e?.name==='onClick' && !e.param,'ordinary For supports only button onClick without an event parameter');
        const site={id:sites.length+1,at:n.at,row,steps:e.steps};
        sites.push(site);
        port(n,'Bind',{site:site.id});
      }
    }
    walk(view,0,'',[]);
    return t;
  }
  const root=one(plan.markup), row=one(loop.children);
  need(root?.kind==='element' && row?.kind==='element','ordinary For requires one root element and one row element');
  const top=template(root,false), item=template(row,true);
  need(range,'ordinary For must be a direct markup child of a container (not inside Show)');
  // One ordered run, never a per-child splice list. No implicit viewport:
  // the Col owns the run without changing stock overflow or picking.
  need(top.nodes[range.node-1]?.kind==='Col' && top.ports.filter(p=>p.type==='Rows').length===1 &&
    item.nodes.filter(n=>n.parent===0).length===1,'ordinary For requires a dedicated indexed Rows port and single row root');
  const f32=n=>/[.e]/.test(String(n))?String(n):`${n}.0`;
  const defaults={Text:{h:24,token:1},Button:{h:32,token:2},Col:{token:0}};
  const ids=[false,true].flatMap(wrap=>templates.map(t=>({wrap,t})));
  const proofs=[];
  function emitTemplate({wrap,t},i) {
    const out=['let t = clots.Template {}'];
    for(const n of t.nodes) {
      const {h,token}=sheet.roles[n.role]??defaults[n.kind], fixed=h!==undefined&&!wrap;
      const width=n.kind!=='Col' && sheet.list.leafWidth==='hug'?'w: .Hug, ':'';
      const box=h===undefined?`ui.Box { ${width} }`:
        `ui.Box { ${width}h: ${fixed?`.Fixed(${f32(h)})`:`.Hug, min_h: ${f32(h)}`} }`;
      const role=n.role?`.Some(.${n.role})`:'.None';
      const action=t.ports.some(p=>p.node===n.at&&p.type==='Bind')?'.Press':'.Scope';
      out.push(`let name = literal_node(mut t, ${quote(n.name)})`,
        `let label = literal_node(mut t, ${quote(n.label)})`,
        `t.nodes.push(clots.Spec { parent_local: ${n.parent}, name, label, kind: .${n.kind}${n.kind==='Col'?' { align: .Start }':''}, box: ${box}, style_token: ${token}, role: ${role}, action: ${action}, fixed_y: ${fixed} })`);
      proofs.push({template:i+1, local:n.at, name:n.name, fixedX:false, fixedY:fixed, staticSubtree:false, layoutBoundary:false,
        ...(t===top && n.at===range.node?{rowRun:{port:range.local,template:i+2,key,order:'indexed',scroll:false}}:{})});
    }
    for(const p of t.ports) out.push(`t.holes.push(clots.HoleSpec { node: ${p.node}, port: .${p.type} })`);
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
  const emitter=templates.map((t,i)=>{
    const row=!!i, name=row?'row':'root', s=scope(row,()=>{if(row)rowsReadList=true;});
    const ps=t.ports.filter(p=>p.type==='Text');
    const bind=t.ports.filter(p=>p.type==='Bind').map(p=>`t.bind(hole(id, ${p.local}), ${p.site}, ${row?'id.slot.to_u64()':'0'})`);
    const draw=row?['let index = slot.to_u64() - 1','let id = app.rows[index].id',
      `let item = ${usesMap?'project(app.rows[index].value)':'app.rows[index].value'}`]:['let id = ROOT'];
    const cache=row?'app.rows[index].texts':'app.root_texts';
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
    return `priv fn bind_${name}(mut t: clots.Tape, id: clots.Inst) ${block(bind)}
priv fn draw_${name}(mut app: App, mut t: clots.Tape${row?', slot: u32':''}) ${block(draw)}`;
  }).join('\n');
  const dispatch=`priv fn dispatch(mut app: App, b: clots.Binding, local: u32) -> bool {
    match b.site ${block([...sites.map(s=>`${s.id} => ${block([
      `if local != ${s.at} || ${s.row?'b.instance == ROOT':'b.instance != ROOT'} { return false }`,
      ...(s.row?[`let source = app.rows[b.instance.slot.to_u64() - 1].value`, `let item = ${usesMap?'project(source)':'source'}`]:[]),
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
  const constants=`const WRAP: bool = ${options.wrapping??false}
const RANGE: u32 = ${range.local}
const ROWS_READ_LIST: bool = ${rowsReadList}
${ids.map(({wrap,t},i)=>`const ${wrap?'WRAPPED':'FIXED'}_${t===top?'ROOT':'ROW'}: u32 = ${i+1}`).join('\n')}`;
  const mount=emitter, update=read('plain-list.blood').replaceAll('RowKey',rowKeyType)
    .replace('key.clone()',rowKeyType==='str'?'key.clone()':'key');
  return {code:['namespace clots_app',constants,types,catalog,mount,dispatch,update,
    read('order.blood').replace('namespace clots_app','')].join('\n\n'),tier:mapping?'ordinary-map':'ordinary',
    proofs,ir:{root:top,row:item,loop},catalog,mount,update};
}
