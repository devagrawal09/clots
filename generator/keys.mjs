import {readFileSync} from 'node:fs';
import {visit} from './markup.mjs';
const template=readFileSync(new URL('keys.blood',import.meta.url),'utf8');

// Normalize the checked key selector for shared keyed lowering only. The
// external record and value expressions keep the original business data.
export function keyPlan(input,sheet,need) {
  const name=sheet?.bindings?.id??'id';
  const plan=structuredClone(input);
  const rows=plan.sources.find(s=>s.kind==='store')?.seed.fields?.find(f=>f.key==='list')?.value.items;
  need(rows?.length,'keyed list needs a nonempty seed to prove record and key types');
  const raw=rows.map(r=>r.fields?.find(f=>f.key===name)?.value);
  const string=typeof raw[0]?.value==='string';
  need(raw.every(v=>v?.op==='literal' && (string?typeof v.value==='string':Number.isSafeInteger(v.value))),`expected uniform string or integer keys in ${name}`);
  need(new Set(raw.map(v=>v.value)).size===rows.length,`duplicate live key in ${name}`);
  if(name!=='id') {
    need(!rows.some(r=>r.fields.some(f=>f.key==='id')),'ambiguous key alias id');
    visit(plan,x=>{if(x.key===name) x.key='id';});
    sheet=structuredClone(sheet);
    sheet.bindings.id='id';
  }
  // The core list projection is a filter. Direct reads and pure identity
  // maps are equivalent to admitting every item, not to matching a mask.
  const list=plan.memos[0];
  let direct=false;
  if(list && (list.value.op==='read'||(list.value.op==='map' && list.value.body.op==='local' && list.value.body.name===list.value.param))) {
    const array=list.value.op==='read'?list.value:list.value.array;
    if(plan.sources.some(s=>s.kind==='optimistic' && s.name===array.source)) {
      list.value={op:'filter',array,param:'__item',body:{op:'literal',value:true}};
      direct=true;
    }
  }
  return {plan,sheet,key:{name,string,direct}};
}

export function keyRuntime(code,key,ctx,need) {
  const {externalName,string}=key;
  const name=ctx.identifier(externalName);
  const type=string?'str':'i64',tag=string?'Text':'Num',extract=string?'text':'number';
  const tokens={TYPE:type,ID:name,CLONE:string?'.clone()':'',COPY:string?'id.clone()':'id',
    PREFIX_LOOKUP:string?'':'if id > 0 && id <= keys.prefix { return id }',
    PREFIX_ADD:string?'':'if keys.values.is_empty() && id == keys.prefix + 1 { keys.prefix = id; return id }',
    PREFIX_RETURN:string?'':'if token <= keys.prefix { return token }',
    FAST:string?'':`if s.graph.keys.values.is_empty() {
        let last = if replace { 0i64 } else { s.graph.keys.prefix }
        let consecutive = for row in rows {
            if row.${name} != last + 1 { break false }
            last += 1
        } else { true }
        if consecutive { return true }
    }`};
  const id=ctx.intern('id');
  const sub=(from,to)=>{need(code.includes(from),'missing key hook '+from);code=code.replaceAll(from,to);};
  sub('priv struct Graph {','priv struct Graph {\n    keys: Keys = Keys {}');
  sub(`number(g.nodes[field(g, .Ref(record), ${id})].value)`,`occurrence(g.keys, ${extract}(g.nodes[field(g, .Ref(record), ${id})].value))`);
  sub('    s.high_key = n.to_i64()',`    if s.graph.keys.prefix == 0 && s.graph.keys.values.is_empty() {
        for i in 0..n {
            let record = record_at(s.graph, list, i)
            let raw = ${extract}(s.graph.nodes[field(s.graph, .Ref(record), ${id})].value)
            let _ = remember(mut s.graph.keys, raw)
            ${string?'':'s.high_key = std.num.max(s.high_key, raw)'}
        }
    }`);
  sub('    let key = row.id',`    let key = remember(mut g.keys, row.${name})`);
  sub('row_offset(s, row.id)',`row_offset(s, occurrence(s.graph.keys, row.${name}))`);
  sub('row_offset(s, id)','row_offset(s, occurrence(s.graph.keys, id))');
  sub('host_front(mut s, id)','host_front(mut s, occurrence(s.graph.keys, id))');
  sub('Front(i64)',`Front(${type})`);
  const a=code.indexOf('    let last: i64 = 0',code.indexOf('priv fn new_list('));
  const b=code.indexOf('    begin_update(mut s)',a);
  need(a>0&&b>a,'missing external validation');
  code=code.slice(0,a)+`    if !validate_rows(s, rows, replace) { return false }
    let last: i64 = if replace { 0 } else { s.high_key }
    ${string?'':`for row in rows { last = std.num.max(last, row.${name}) }`}
`+code.slice(b);
  code=code.replaceAll('.Num(old_key) { touch(mut g, old_key)',`.${tag}(old_key) { touch(mut g, occurrence(g.keys, old_key))`)
    .replaceAll('.Num(new_key) { touch(mut g, new_key)',`.${tag}(new_key) { touch(mut g, occurrence(g.keys, new_key))`)
    .replace('Membership(str,Vec<i64>)',`Membership(str,Vec<${type}>)`)
    .replace('            let last: i64 = 0\n            let selected',`            let last: Option<${type}> = .None\n            let selected`)
    .replace('if id <= last || i == source_length(s) { return false }','if last is .Some(prev) { if id <= prev { return false } }\n                if i == source_length(s) { return false }')
    .replace('                last = id\n','                last = .Some('+tokens.COPY+')\n');
  if(!string) code=code.replace('        g.heap.data[list].cells.push(entry)', `        let raw = number(g.nodes[field(g, g.nodes[entry].value, ${id})].value)
        let _ = remember(mut g.keys, raw)
        g.heap.data[list].cells.push(entry)`);
  if(key.direct) {
    const start=code.indexOf('        .Membership(query, ids) => {');
    const end=code.indexOf('        _ => return false',start);
    if(start>=0) code=code.slice(0,start)+'        .Membership(_, _) => return false\n'+code.slice(end);
  }
  return code+`
pub fn source_occurrence(s: State, id: ${type}) -> u64 { occurrence(s.graph.keys, id).to_u64() }
pub fn source_key(s: State, i: u64) -> ${type} { business(s.graph.keys, s.page.rows[i].key) }
`+template.replace(/@(\w+)@/g,(_,k)=>tokens[k]);
}
