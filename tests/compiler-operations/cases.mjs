// Authored examples and expectations, independent of the admission table.
// Each example is placed in its own checked RX component so the diagnostic
// cannot be produced by another operation in the same component.
const S='source value := " AbAB "';
const X='source value: number[] := [2,1,3,2]';
const N='source value := 2.5';
const B='source value := true';
const R='source value := {quantity:2,length:7}';
const O='source value: {quantity:number} | undefined := undefined';
const OS='source value: string | undefined := undefined';
const OX='source value: number[] | undefined := undefined';

const positive=(setup,expression,result,marker,additional={})=>({setup,expression,result,marker,...additional});
const negative=(setup,expression,additional={})=>({setup,expression,...additional});
const method=(setup,expression,receiver,result,marker)=>positive(setup,expression,result,marker,{receiver});
const badMethod=(setup,expression)=>negative(setup,expression);
const prelude=(setup,expression,result,marker,receiver)=>positive(setup,expression,result,marker,{receiver});
const binary=(setup,expression,result,marker)=>positive(setup,expression,result,marker);
const syntax=(setup,expression,result,marker,receiver)=>positive(setup,expression,result,marker,{receiver});

export const cases={
  'string.trim':method(S,'value.trim()','string','string','trim_text('),
  'string.trimStart':method(S,'value.trimStart()','string','string','trim_text('),
  'string.trimEnd':method(S,'value.trimEnd()','string','string','trim_text('),
  'string.toLowerCase':method(S,'value.toLowerCase()','string','string','change_case('),
  'string.toUpperCase':method(S,'value.toUpperCase()','string','string','change_case('),
  'string.includes':method(S,'value.includes("Ab",1)','string','boolean','text_search('),
  'string.slice':method(S,'value.slice(1,-1)','string','string','slice_text('),
  'string.charAt':method(S,'value.charAt(1)','string','string','relative_item('),
  'string.at':method(S,'value.at(-1)','string','optional(string)','relative_item('),
  'string.startsWith':method(S,'value.startsWith("Ab",1)','string','boolean','text_edge('),
  'string.endsWith':method(S,'value.endsWith("AB",5)','string','boolean','text_edge('),
  'string.substring':method(S,'value.substring(1,4)','string','string','substring('),
  'string.indexOf':method(S,'value.indexOf("B",1)','string','number','text_search('),
  'string.lastIndexOf':method(S,'value.lastIndexOf("A",4)','string','number','text_search('),
  'string.concat':method(S,'value.concat("!","?")','string','string','plus('),
  'string.split':badMethod(S,'value.split(" ")'),
  'string.replace':badMethod(S,'value.replace("A","Z")'),
  'string.replaceAll':badMethod(S,'value.replaceAll("A","Z")'),
  'string.padStart':badMethod(S,'value.padStart(9,".")'),
  'string.padEnd':badMethod(S,'value.padEnd(9,".")'),
  'string.repeat':badMethod(S,'value.repeat(2)'),
  'string.localeCompare':badMethod(S,'value.localeCompare("B")'),
  'list.find':method(X,'value.find(row=>row>1)','array(number)','optional(number)','read_size('),
  'list.findIndex':method(X,'value.findIndex(row=>row>1)','array(number)','number','read_size('),
  'list.findLast':method(X,'value.findLast(row=>row>1)','array(number)','optional(number)','read_size('),
  'list.filter':method(X,'value.filter(row=>row>1)','array(number)','array(number)','put('),
  'list.map':method(X,'value.map(row=>row+1)','array(number)','array(number)','put('),
  'list.some':method(X,'value.some(row=>row>1)','array(number)','boolean','truth('),
  'list.every':method(X,'value.every(row=>row>1)','array(number)','boolean','truth('),
  'list.slice':method(X,'value.slice(1,-1)','array(number)','array(number)','bound('),
  'list.toSorted':method(X,'value.toSorted((a,b)=>a-b)','array(number)','array(number)','.fields.insert('),
  'list.toReversed':method(X,'value.toReversed()','array(number)','array(number)','read_size('),
  'list.includes':method(X,'value.includes(2,1)','array(number)','boolean','list_position('),
  'list.indexOf':method(X,'value.indexOf(2,1)','array(number)','number','list_position('),
  'list.lastIndexOf':method(X,'value.lastIndexOf(2,2)','array(number)','number','list_position('),
  'list.at':method(X,'value.at(-1)','array(number)','optional(number)','relative_item('),
  'list.join':method(X,'value.join(" / ")','array(number)','string','join_list('),
  'list.flatMap':badMethod(X,'value.flatMap(row=>[row])'),
  'list.reduce':badMethod(X,'value.reduce((a,b)=>a+b,0)'),
  'list.concat':badMethod(X,'value.concat([4,5])'),
  'list.with':badMethod(X,'value.with(1,9)'),
  'number.toFixed':badMethod(N,'value.toFixed(2)'),
  'number.toString':badMethod(N,'value.toString(10)'),
  'number.Number':negative(S,'Number(value)'),
  'number.parseInt':negative(S,'parseInt(value,10)'),
  'number.parseFloat':negative(S,'parseFloat(value)'),
  'number.Math.min':negative(N,'Math.min(value,2)'),
  'number.Math.max':negative(N,'Math.max(value,2)'),
  'number.Math.round':negative(N,'Math.round(value)'),
  'number.Math.floor':negative(N,'Math.floor(value)'),
  'number.Math.ceil':negative(N,'Math.ceil(value)'),
  'number.Math.abs':negative(N,'Math.abs(value)'),
  'number.Math.trunc':negative(N,'Math.trunc(value)'),
  'number.isNaN':negative(N,'isNaN(value)'),
  'number.isFinite':negative(N,'isFinite(value)'),
  'string.length':positive(S,'value.length','number','length(',{receiver:'string'}),
  'string.index':positive(S,'value[1]','string','index_value(',{receiver:'string'}),
  'list.length':positive(X,'value.length','number','length(',{receiver:'array(number)'}),
  'list.index':positive(X,'value[1]','number','index_value(',{receiver:'array(number)'}),
  'prelude.str':prelude(N,'str(value)','string','to_text(','number'),
  'prelude.len':prelude(X,'len(value)','number','length(','array(number)'),
  'prelude.map':prelude(X,'map(value,row=>row+1)','array(number)','put(','array(number)'),
  'prelude.filter':prelude(X,'filter(value,row=>row>1)','array(number)','put(','array(number)'),
  'prelude.indexOf':prelude(X,'indexOf(value,row=>row>1)','number','read_size(','array(number)'),
  'prelude.every':negative(X,'every(value,row=>row>1)'),
  'prelude.sum':negative(X,'sum(value)'),
  'prelude.fail':negative('', 'fail("synthetic")',{body:'<button label="Go" onActivate={()=>{fail("synthetic")}} />'}),
  'prelude.fetch':negative('','await fetch("synthetic")',{declaration:'source answer: string = await fetch("synthetic")',body:'{errored fallback {<text value="Unavailable"/>} {{loading fallback {<text value="Loading"/>} {<text value={answer}/>}}}}'}),
  'prelude.log':negative(N,'log(value)',{body:'<button label="Go" onActivate={()=>{log(value)}} />'}),
  'prelude.until':negative(B,'await until(()=>value)',{declaration:'source answer := false; action waitFor() { let found = await until(()=>value); answer := found }',body:'<button label="Go" onActivate={()=>{waitFor()}} />'}),
  'prelude.onSettled':negative(N,'onSettled(()=>{})',{body:'<button label="Go" onActivate={()=>{onSettled(()=>{})}} />'}),
  'prelude.onFlush':negative(N,'onFlush(()=>{})',{body:'<button label="Go" onActivate={()=>{onFlush(()=>{})}} />'}),
  'number.-':binary(N,'value-1','number','numeric('),
  'number.*':binary(N,'value*2','number','numeric('),
  'number./':binary(N,'value/2','number','divide('),
  'number.%':binary(N,'value%2','number','remainder('),
  'value.+':binary(N,'value+1','number','plus('),
  'value.==':binary(N,'value==1','boolean','same('),
  'value.!=':binary(N,'value!=1','boolean','!same('),
  'value.<':binary(N,'value<3','boolean','compare_values('),
  'value.<=':binary(N,'value<=3','boolean','compare_values('),
  'value.>':binary(N,'value>3','boolean','compare_values('),
  'value.>=':binary(N,'value>=3','boolean','compare_values('),
  'value.&&':binary(B,'value&&false','boolean','truth('),
  'value.||':binary(B,'value||false','boolean','truth('),
  'optional.??':binary(OS,'value??"none"','string','.tag is .Missing ||'),
  'number.negate':syntax(N,'-value','number','number(-numeric('),
  'value.not':syntax(B,'!value','boolean','flag(!truth('),
  'value.conditional':syntax(B,'value?"one":"two"','string','truth('),
  'value.template':syntax(N,'`count ${value}`','string','to_text('),
  'optional.member':syntax(O,'value?.quantity','optional(number)','.tag is .Missing | .Null','optional(record)'),
  'optional.index':syntax(OX,'value?.[0]','optional(number)','.tag is .Missing | .Null','optional(array(number))'),
  'optional.method':syntax(OS,'value?.trim()','optional(string)','trim_text(','optional(string)'),
  'record.field':positive(R,'value.quantity','number','member(',{receiver:'record'}),
  'record.index':positive(R+'\nsource key: "quantity" := "quantity"','value[key]','number','record_item(',{receiver:'record'}),
  'list.literal':syntax(N,'[value,3]','array(number)','.List'),
  'list.spread':syntax(X,'[...value,9]','array(number)','spread('),
  'record.literal':syntax(N,'{quantity:value}','record','.Record'),
  'record.spread':syntax(R,'{...value,quantity:9}','record','spread('),
};

// Overloads and invalid aliases have independent sources. Some fail at RX's
// semantic checker before operation admission; report that stage honestly.
export const loweringDetails={
  'string.trim': [', true, true)'],
  'string.trimStart': [', true, false)'],
  'string.trimEnd': [', false, true)'],
  'string.toLowerCase': [', false)'],
  'string.toUpperCase': [', true)'],
  'string.charAt': [', true)'],
  'string.at': [', false)'],
  'string.startsWith': ['flag(text_edge(', ', false))'],
  'string.endsWith': ['flag(text_edge(', 'slice_end(', ', true))'],
  'string.includes': ['text_search(', ' >= 0)'],
  'string.indexOf': ['text_search(', ', false)', '.to_f64())'],
  'string.lastIndexOf': ['text_search(', ', true)', '.to_f64())'],
  'list.includes': [', false, true)'],
  'list.indexOf': [', false, false)'],
  'list.lastIndexOf': [', true, false)'],
  'list.find': ['Value {}','; break }'],
  'list.findLast': ['Value {}',' - 1 - ','; break }'],
  'list.findIndex': ['number(-1.0)', '.to_f64()); break }'],
  'list.toReversed': [' - 1 - ','put('],
  'list.some': ['flag(false)', '= flag(true); break }'],
  'list.every': ['flag(true)', 'if !truth(', '= flag(false); break }'],
  'list.filter': ['if truth(', 'put('],
  'list.map': ['plus(', 'put('],
  'prelude.indexOf': ['number(-1.0)', 'truth(', '.to_f64()); break }'],
  'optional.method': ['.tag is .Missing | .Null','trim_text('],
};

export const controls=[
  ['local fn named map is not prelude',positive(N+'\nfn map(x:number): number => x+4','map(value)','number','plus(',{notMarker:'put('})],
  ['local fn named Number is not global',positive(N+'\nfn Number(x:number): number => x+4','Number(value)','number','plus(')],
  ['local fn named reduce is not unsupported list method',positive(N+'\nfn reduce(x:number): number => x+4','reduce(value)','number','plus(')],
  ['string plus',positive(S,'value+"!"','string','plus(')],
  ['record length is not list/string length',positive(R,'value.length','number','member(',{receiver:'record',notMarker:'length('})],
  ['record named method is not native builtin',positive('source value := {indexOf:7}','value.indexOf','number','member(',{receiver:'record',notMarker:'text_search('})],
  ['string search wrong argument type',negative(S,'value.includes(42)')],
  ['list search wrong argument type',negative(X,'value.includes("2")')],
  ['string indexed by string',negative(S,'value["0"]')],
  ['list indexed by string',negative(X,'value["0"]')],
  ['unknown string member',negative(S,'value.noSuchOperation()')],
  ['unknown list member',negative(X,'value.noSuchOperation()')],
  ['unknown record field',negative(R,'value.noSuchField')],
  ['unknown number member',negative(N,'value.noSuchOperation()')],
  ['number operation wrong argument type',negative(N,'value * "2"')],
  ['string first class builtin',negative(S,'value.trim')],
  ['list first class builtin',negative(X,'value.map')],
  ['prelude first class builtin',negative(X,'map')],
  ['optional access without guard',negative(O,'value.quantity')],
  ['invalid record spread',negative(N,'{...value}')],
  ['invalid list spread',negative(N,'[...value]')],
  // Native index_value/fetch return Missing when the requested element is
  // absent, but plain bracket indexing is statically nonoptional today.
  // Keep this a marked gap, not an expected green semantic result.
  ['out-of-range list index type surface',positive(X,'value[99]','optional(number)','index_value(',{receiver:'array(number)',typeGap:'runtime index_value/fetch can return Missing; source-only'} )],
  ['out-of-range string index type surface',positive(S,'value[99]','optional(string)','index_value(',{receiver:'string',typeGap:'runtime index_value returns Missing for out-of-range string index; source-only'} )],
  ['at correctly optional against required number',negative(X,'value.at(99)',{declaration:'answer: number = value.at(99)'})],
  ['at correctly optional against required string',negative(S,'value.at(99)',{declaration:'answer: string = value.at(99)'})],
  ['dynamic record index into explicit number',negative('source value := {quantity:2}\nsource key := "absent"','value[key]',{declaration:'answer: number = value[key]',typeGap:'unknown dynamic record read crosses explicit number declaration; record_item returns Missing for absent key; source-only'})],
  ['dynamic record index unannotated unknown',positive('source value := {quantity:2}\nsource key := "absent"','value[key]','unknown','record_item(',{receiver:'record'})],
  ['explicit any source index',negative('source value: any := [1,2]','value[0]')],
  ['explicit any source method',negative('source value: any := "abc"','value.trim()')],
  ['unrelated unsupported style',negative('','undefined',{body:'<box style={{notNative:true}} />'})],
];

export function source(c) {
  const declaration=c.declaration??(c.body?'':'answer = '+c.expression);
  return 'export default component App(){\n'+[c.setup,declaration,c.body??'<text value={str(answer)} />'].filter(Boolean).join('\n')+'\n}\n';
}
