export const native = {number:'i64', boolean:'bool', string:'str'};
export function quote(s) {
  return '"' + s.replace(/["\\$\x00-\x1f]/gu, c=>c==='$'?'$$':`\\u{${c.codePointAt(0).toString(16)}}`) + '"';
}
export const block = lines => `{\n${lines.join('\n').split('\n').map(x=>'    '+x).join('\n')}\n}`;
export const same = (a,b) => a===b || !!(a && b && typeof a==='object' && typeof b==='object' &&
  Object.keys(a).length===Object.keys(b).length && Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k])));
const safe=Number.MAX_SAFE_INTEGER;
export const scalar = (type, code, span) => ({type,code,span:type==='number'?span??[-safe,safe]:undefined});
// Locals may alias the current row or a signal. Only Copy scalars may
// cross an owning boundary unchanged; records and strings need snapshots.
export const owned = v => v.type==='number'||v.type==='boolean'?v.code:`(${v.code}).clone()`;

export function fieldsOf(e, need) {
  need(e?.op==='object' && Array.isArray(e.fields) &&
    new Set(e.fields.map(f=>f.key)).size===e.fields.length,'expected a flat record with distinct fields');
  return e.fields;
}

export function literal(e,need) {
  const v=e?.value, t=typeof v;
  need(e?.op==='literal' && (t==='string' && v.isWellFormed() || t==='boolean' || Number.isSafeInteger(v)),
    'ordinary source requires a scalar literal seed');
  return scalar(t,t==='string'?quote(v):t==='number'?`${v}i64`:String(v),[v,v]);
}

// No graph or row allocation in the expression path. Every accepted operation
// has a known native type. Resolving an array/memo is delegated to the site's
// scope, so a pure map can be compiled with neither available.
export function expressions(need) {
  let serial=0;
  const temp=()=>`v${++serial}`;
  function text(v) {
    need(v.type==='string' || v.type==='number','text requires a string or integer');
    return v.type==='string'?owned(v):`"\${${v.code}}"`;
  }
  function expr(e,scope) {
    const sub=x=>expr(x,scope);
    switch(e?.op) {
      case 'literal': return literal(e,need);
      case 'read': {
        const value=scope.read?.(e.source);
        need(value,`unsupported read ${e.source} in ordinary For`);
        return value;
      }
      case 'local': {
        const value=scope.locals?.get(e.name);
        need(value,`unsupported local ${e.name} in ordinary For`);
        return value;
      }
      case 'get': {
        const object=sub(e.object);
        const field=object.type instanceof Map && object.type.get(e.key);
        need(field,`unknown record field ${e.key} in ordinary For`);
        return scalar(field.type,`(${object.code}).${field.name}`);
      }
      case 'length': {
        const source=scope.array?.(e.array,'length');
        need(source,'length requires the ordinary For source list');
        return scalar('number',source.length??'app.order.len().to_i64()',[0,0xffff_ffff]);
      }
      case 'findIndex': {
        const source=scope.array?.(e.array,'findIndex'), i=temp(), row=temp();
        need(source,'findIndex requires the ordinary For source list');
        const pred=expr(e.body,{...scope,locals:new Map(scope.locals).set(e.param,scalar(source.fields??scope.fields,row))});
        need(pred.type==='boolean','findIndex predicate must be boolean');
        const order=source.visible?'app.visible':'app.order';
        const slot=source.slot?.(i)??(source.visible?`view_source(app, ${order}[${i}])`:`${order}[${i}]`);
        return scalar('number',`(for ${i} in 0..${source.count??`${order}.len()`} {
          let ${row} = ${source.mapped?'project(' : ''}app.rows[${slot}.to_u64() - 1].value${source.mapped?')':''}
          if ${pred.code} { break ${i}.to_i64() }
        } else { -1i64 })`,[-1,0xffff_ffff]);
      }
      case 'not': {
        const v=sub(e.value);
        need(v.type==='boolean','not requires a boolean');
        return scalar('boolean',`!(${v.code})`);
      }
      case 'cond': {
        const test=sub(e.test), yes=sub(e.then), no=sub(e.else);
        need(test.type==='boolean' && yes.type===no.type && typeof yes.type==='string',
          'conditional requires a boolean test and equal scalar arm types');
        const span=yes.type==='number'?[Math.min(yes.span[0],no.span[0]),Math.max(yes.span[1],no.span[1])]:undefined;
        return scalar(yes.type,`(if ${test.code} { ${owned(yes)} } else { ${owned(no)} })`,span);
      }
      case 'add': {
        const l=sub(e.left), r=sub(e.right);
        if(l.type==='string'||r.type==='string')
          return scalar('string',`"\${${text(l)}}\${${text(r)}}"`);
        need(l.type==='number'&&r.type==='number','addition requires two integers or text');
        const span=[l.span[0]+r.span[0],l.span[1]+r.span[1]];
        need(span.every(Number.isSafeInteger),'ordinary For addition is not proved to stay in the safe integer range');
        return scalar('number',`(${l.code} + ${r.code})`,span);
      }
      case 'eq': case 'ne': case 'lt': case 'le': case 'gt': case 'ge': case 'and': case 'or': {
        const l=sub(e.left),r=sub(e.right), op={eq:'==',ne:'!=',lt:'<',le:'<=',gt:'>',ge:'>=',and:'&&',or:'||'}[e.op];
        const type=['eq','ne'].includes(e.op)?l.type:['and','or'].includes(e.op)?'boolean':'number';
        need(typeof type==='string' && l.type===type && r.type===type,`unsupported operands for ${e.op}`);
        return scalar('boolean', (e.op==='and'||e.op==='or') && scope.logical
          ?scope.logical(l.code,op,r.code):`(${l.code} ${op} ${r.code})`);
      }
      default: need(false,`unsupported ordinary For expression ${e?.op}`);
    }
  }
  return {expr,text,temp};
}
