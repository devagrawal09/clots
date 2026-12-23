import {visit} from './markup.mjs';
import {dense} from './dense.mjs';
import {identifier} from './identifiers.mjs';

function readsField(tree, param, field, parent) {
  if(!tree || typeof tree!=='object') return false;
  if(tree.op==='local' && tree.name===param) {
    // An expression that consumes a whole row may observe all its fields.
    return !(parent?.op==='get' && parent.object===tree) || parent.key===field;
  }
  return Object.values(tree).some(value=>readsField(value,param,field,tree));
}

// The transport is structural. Rows are flat records of the same checked
// scalar types as the store. The sheet may alias a field to a public role.
export function external(code, template, items, ir, ctx, mask, keyed, need, geometry, facts) {
  const types={string:['str','Text','text'],boolean:['bool','Flag','truth'],number:['i64','Num','number']};
  const fields=items[0]?.fields??[];
  need(fields.length && fields.every(({key,value})=>value.op==='literal' && types[typeof value.value] &&
    items.every(item=>item.fields.length===fields.length && item.fields.some(f=>f.key===key && f.value.op==='literal' && typeof f.value.value===typeof value.value))), 'external list requires a uniform scalar record shape');
  const names=new Set();
  const attrs=fields.map(({key,value},i)=>{
    const [type,tag,read]=types[typeof value.value];
    // Use the same raw ABI spelling as ordinary lists. A legal RX field
    // can be a Blood keyword, including future additions to the language.
    const name=identifier(key==='id'?ir.keySpec.name:key===ir.host?.bindings.owner?'owner':key,need);
    const publicName=name.startsWith('r#')?name.slice(2):name;
    if(key==='id') ir.keySpec.externalName=name;
    need(!names.has(publicName),'ambiguous external row field '+publicName);
    names.add(publicName);
    let domains=0;
    for(const [bit,filter] of keyed.filters.entries()) {
      if(readsField(filter.body,filter.param,key)) domains|=1<<bit;
    }
    if(readsField(ir.rowPorts.filter(p=>p.port!=='Bind'),ir.loop.item,key)) domains|=4;
    if(geometry && readsField(geometry,ir.loop.item,key)) domains|=16;
    // Only cached leaves can invalidate facts. Other visibility fields
    // (including text used by the count) still keep their ordinary domains.
    if(facts?.has(key)) domains|=32;
    return {name:ctx.identifier(name),tag,type,read,key,id:ctx.intern(key),domains,i};
  });
  const dirty=[];
  for(const [tree,domain] of [[keyed.filters[1].body,'count'],[ir.rowPorts,'row']]) {
    let reads=false;
    visit(tree,e=>{if(e.op==='get' && e.key===mask) reads=true;});
    if(reads) dirty.push(`s.graph.all_${domain} = true`);
  }
  const values={
    MASK_DIRTY:dirty.join('\n            '),
    SHAPE:attrs.map(f=>`${f.name}: ${f.type}`).join(', '),
    FIELDS:attrs.map(f=>`${f.name}: ${f.read}(t.graph.nodes[if first != 0 { first + ${f.i} } else { field(t.graph, item, ${f.id}) }].value)`).join(',\n        '),
    CELLS:attrs.map(f=>`g.nodes.push(Node { data: true, record_key: key, row_mask: ${f.domains}, value: .${f.tag}(${f.type==='str'?'move ':''}row.${f.name}) })`).join('\n        '),
    PATCH:attrs.filter(f=>f.key!=='id').map(f=>{
      const value=`.${f.tag}(${f.type==='str'?'move ':''}row.${f.name})`;
      return `if first != 0 { stage(mut s.graph, first + ${f.i}, ${value}) }
                else { stage(mut s.graph, field(s.graph, item, ${f.id}), ${value}, ${f.domains}) }`;
    }).join('\n                '),
    WIDTH:attrs.length+1,
    CLEAR:ir.composed?`stage(mut s.graph, SELECTION, ${ir.keySpec.string?'.Text("")':'.Num(0)'})`:'',
    ALLOCATOR:ir.composed && !ir.hosted?`stage(mut s.graph, ${ctx.slot(ir.host.bindings.allocator)}, .Num(last + 1))`:'',
  };
  const body=template.replace(/@HOSTED@([^]*?)@END@/g,(_,s)=>ir.hosted?s:'').replace(/@(\w+)@/g,(_,k)=>values[k]);
  return dense(code,attrs.map(f=>f.id),need)+'\n'+body;
}
