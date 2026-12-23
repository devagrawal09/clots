import {identifier} from './identifiers.mjs';
import {fieldsOf, literal, native, same} from './plain-expr.mjs';

export function ordinaryListSource(store,input,need,sourceError='For over a non-keyed value: expected one ordinary store array or list field') {
  const read={op:'read',source:store?.name};
  const arrayRoot=store?.seed?.op==='array' && same(input,read);
  const matches=store?.seed?.op==='object'?store.seed.fields.filter(f=>
    same(input,{op:'get',object:read,key:f.key})):[];
  const list=arrayRoot?{value:store.seed}:matches.length===1?matches[0]:undefined;
  need(list?.value?.op==='array',sourceError);
  const path=arrayRoot?store.name:`${store.name}.${list.key}`;
  const declaration=arrayRoot && Object.hasOwn(store,'elementType')?{path,type:store.elementType}:undefined;
  // Do not infer a missing declaration from a write, a markup use or the sheet.
  need(list.value.items.length || declaration,
    `ordinary For cannot prove row and key types for empty store list ${path}: verified plan has no declared row type`);
  need(declaration || list.value.items.every(item=>item?.op==='object'),
    `For over a non-keyed value: expected record seeds in ${path}`);
  return {arrayRoot,list,declaration};
}

export function checkElementTypePlacement(sources,need) {
  for(const s of sources) if(Object.hasOwn(s,'elementType')) need(s.kind==='store' && s.seed?.op==='array',
    `ordinary For declared elementType for ${s.name} requires a root array store`);
}

export const newSchema=(fields,values,need)=>new Map(fields.map((f,i)=>[
  f.key,{name:identifier(f.key,need), type:values[i].type},
]));

export function checkNames(schema,need) {
  // Escaped keyword and ordinary identifier spellings name the same field.
  const names=[...schema.values()].map(f=>f.name.replace(/^r#/,''));
  need(new Set(names).size===names.length,'ambiguous exported row fields');
}

export const structOf=schema=>[...schema.values()].map(f=>
  `${f.name}: ${native[f.type]} = ${f.type==='string'?'""':f.type==='boolean'?'false':'0'}`).join(', ');

function declarationSchema({path,type},need) {
  const check=(test,why)=>need(test,`ordinary For declared elementType for ${path}: ${why}`);
  // The frontend schema has already checked the declaration's structure.
  check(type.k==='record','expected a flat record');
  const schema=new Map();
  for(const [name,t] of type.fields) {
    check(!schema.has(name),`duplicate field ${name}`);
    schema.set(name,{name:identifier(name,check),type:t.k});
  }
  return schema;
}

export function seedSchema(items,key,need,declaration) {
  const seedNeed=declaration?(test,why)=>need(test,
    `ordinary For seed does not match declared elementType for ${declaration.path}: ${why}`):need;
  let schema;
  if(declaration) schema=declarationSchema(declaration,need);
  else {
    const first=fieldsOf(items[0],need);
    schema=newSchema(first,first.map(f=>literal(f.value,need)),need);
  }
  need(['string','number'].includes(schema.get(key)?.type),
    `For over a non-keyed value: list.key ${key} is not a string or integer field`);
  checkNames(schema,need);
  const seen=new Set();
  for(const row of items) {
    const fields=fieldsOf(row,seedNeed);
    const k=fields.find(f=>f.key===key)?.value?.value;
    seedNeed(k!==undefined,`duplicate or missing seed key ${key}`);
    need(!seen.has(k),`duplicate or missing seed key ${key}`);
    seen.add(k);
    seedNeed(fields.length===schema.size,'ordinary list seed must preserve the record shape');
    for(const f of fields) seedNeed(schema.get(f.key)?.type===literal(f.value,seedNeed).type,
      `ordinary list seed must preserve the type of field ${f.key}`);
  }
  return schema;
}
