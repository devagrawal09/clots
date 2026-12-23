import {identifier} from './identifiers.mjs';
import {readFileSync} from 'node:fs';
import {claimAction} from './validate.mjs';

const template=readFileSync(new URL('requests.blood',import.meta.url),'utf8');
const named=s=>typeof s==='string' && s.length>0 && s.isWellFormed();
const fields=(x,...keys)=>x && typeof x==='object' && !Array.isArray(x) &&
  Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k));
const length=(x,n)=>Array.isArray(x) && x.length===n;
const local=(x,name)=>fields(x,'op','name') && x.op==='local' && x.name===name;
const write=x=>fields(x,'op','source','value') && x.op==='write' && named(x.source);
const types=new Map([['number','i64'],['string','str'],['boolean','bool']]);

// The tag space is the import table, including unused imports. Continuations
// belong to try actions, not to host ordinals: two actions may await one host.
export function requestPlan(plan,ir,need) {
  const hosts=new Map(),tags=new Set(),actions=new Map();
  for(const host of plan.hosts) {
    need(fields(host,'name','params','returns') && named(host.name) && !hosts.has(host.name),'invalid or duplicate request host');
    const tag=host.name[0].toUpperCase()+host.name.slice(1);
    need(/^[A-Z][A-Za-z0-9_]*$/.test(tag) && !tags.has(tag),`invalid or colliding request tag ${tag}`);
    need(Array.isArray(host.params) && host.params.every(t=>types.has(t)) && types.has(host.returns),`unsupported signature for ${host.name}`);
    hosts.set(host.name,{host,tag:identifier(tag,need,'variant')}); tags.add(tag);
  }
  const claim=claimAction(plan), wait=claim.steps[1]?.body?.[0];
  const assignment=hosts.get(wait?.host);
  need(assignment && wait.op==='await' && ['number','string'].includes(assignment.host.returns),
    'unsupported reply host type: expected one number or string host for the optimistic action');
  const row=plan.sources.find(s=>s.kind==='store').seed.fields[0].value.items[0];
  const keyType=typeof row?.fields.find(f=>f.key==='id')?.value.value==='string'?'string':'number';
  need(new Set(plan.actions.map(a=>a.name)).size===plan.actions.length,'duplicate action name');
  for(const action of plan.actions) {
    if(action===claim) continue;
    const where=`host request action ${action.name}`;
    if(action.steps[0]?.op!=='try') {
      need(action.steps.every(s=>s.op==='write'),`${where}: expected scalar writes or a single try`);
      continue;
    }
    need(ir.hosted && fields(action,'name','params','steps') && named(action.name) &&
      Array.isArray(action.params) && action.params.every(named) && length(action.steps,1),`${where}: expected a single try action`);
    const [attempt]=action.steps;
    need(fields(attempt,'op','body','catch') && length(attempt.body,2) && length(attempt.catch,1),
      `${where}: expected await then success write, and one catch write`);
    const [wait,success]=attempt.body, [failure]=attempt.catch;
    need(fields(wait,'op','host','args','bind') && wait.op==='await' && named(wait.bind) &&
      !action.params.includes(wait.bind) && length(wait.args,action.params.length) &&
      wait.args.every((arg,i)=>local(arg,action.params[i])),`${where}: expected await with the unchanged action arguments`);
    const entry=hosts.get(wait.host);
    need(entry && entry!==assignment && entry.host.returns==='string' && length(entry.host.params,wait.args.length),
      `${where}: expected a declared string-returning host distinct from the optimistic host`);
    need(write(success) && local(success.value,wait.bind),`${where}: success must write the awaited string to a signal`);
    need(write(failure) && failure.source===success.source && fields(failure.value,'op','value') && failure.value.op==='literal' &&
      typeof failure.value.value==='string' && failure.value.value.isWellFormed(),`${where}: catch must write a literal string to the same signal`);
    const signal=plan.sources.find(s=>s.name===success.source);
    need(signal?.kind==='signal' && signal.seed?.op==='literal' && typeof signal.seed.value==='string',`${where}: expected a string status signal`);
    actions.set(action.name,{code:actions.size+1,entry,bind:wait.bind,success,failure});
  }
  // A source call's argument and location select the checked edit protocol.
  // Never infer it from the import spelling or the button label.
  function site(step,effect) {
    const slot=actions.get(step.action), entry=slot?.entry;
    const params=effect==='Front'?[keyType]:effect==='Membership'?['string']:[];
    need(entry && length(entry.host.params,params.length) && params.every((t,i)=>entry.host.params[i]===t),
      `unsupported ${effect} request arguments for ${step.action}`);
    need(!entry.effect || entry.effect===effect,`ambiguous host effects for ${entry.host.name}: ${entry.effect} and ${effect}`);
    entry.effect=effect;
    return slot.code;
  }
  return {hosts,claim,assignment,keyType,actions,site,hosted:ir.hosted};
}

export function requests(abi,ctx,sheet) {
  const {assignment,hosts,keyType,actions,hosted}=abi;
  const variants=[],names=[],continuations=[],dispatch=[];
  for(const entry of hosts.values()) {
    const args=entry===assignment?[types.get(keyType),'u64']:entry.host.params.map(t=>types.get(t));
    variants.push(ctx.identifier(entry.tag)+(args.length?`(${args.join(', ')})`:''));
  }
  for(const {code,entry,bind,success,failure} of actions.values()) {
    if(!entry.effect) continue; // declared but unreachable from markup
    names.push(`${code} => ${ctx.str(entry.host.name)}`);
    const yes=['let result = Value.Text(reply.clone())'], no=[];
    ctx.write(success,yes,new Map([[bind,'result']]));
    ctx.write(failure,no);
    continuations.push(`${code} => ${ctx.block([`if value is .Some(reply) ${ctx.block(yes)} else ${ctx.block(no)}`])}`);
    const arg=entry.effect==='Front'?'(request_key(s, s.pending.occurrence))':entry.effect==='Membership'?'(s.pending.argument.clone())':'';
    dispatch.push(`${code} => HostRequest.${ctx.identifier(entry.tag)}${arg}`);
  }
  const arms=(lines,otherwise)=>ctx.block([...lines,`_ => { assert false; ${otherwise} }`]).replaceAll('\n','\n    ');
  const substitutions={VARIANTS:variants.join(', '),ASSIGN:ctx.identifier(assignment.tag),KEY_TYPE:types.get(keyType),
    KEY_VALUE:'business(s.graph.keys, occurrence)',
    NEXT_PENDING:keyType==='string'?'':`if s.graph.host_order {
        if s.graph.host_reset_keys { last = s.graph.host_high }
        let list = setter_list(s.graph)
        for i in 0..setter_len(s.graph, list) { last = std.num.max(last, setter_key(s.graph, setter_row(s.graph, list, i))) }
    }`,
    FILTER:hosted?ctx.slot(sheet.bindings.filter):0,HOSTS:arms(names,'""'),CONTINUATIONS:arms(continuations,''),
    DISPATCH:arms(dispatch,'return')};
  return template.replace(/@HOSTED@([^]*?)@END@/g,(_,s)=>hosted?s:'').replace(/@(\w+)@/g,(_,k)=>substitutions[k]);
}
