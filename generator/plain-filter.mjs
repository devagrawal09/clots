import {same, scalar} from './plain-expr.mjs';
import {proveCountDependencies, provePredicateFacts} from './predicate-facts.mjs';
import {applyHooks} from './apply-hooks.mjs';

// A view filter keeps the source record and business key unchanged. We only
// support filtering the one proven source array, not a pipeline of arrays.
export function filterInput(each, mapping, deref, need) {
  const view=each?.op==='filter'?each:undefined;
  const input=deref(view?.array??mapping?.array??each);
  need(input?.op!=='filter',
    'ordinary For filter requires a membership-aware target over the direct store list');
  return {view,input};
}

const profileFields=['hits','misses','reloads','short_circuits','count_scans'];
const tick=name=>`app.filter_${name}.set(app.filter_${name}.get() + 1)`;

export function filters({view,input,deref,fields,expr,signal,need,profile}) {
  profile=!!(view && profile);
  const counters=[];
  const logical=(left,op,right)=>op==='&&'
    ?`(if ${left} { ${right} } else { ${tick('short_circuits')}; false })`
    :`(if ${left} { ${tick('short_circuits')}; true } else { ${right} })`;
  function predicateScope(filter) {
    need(same(deref(filter.array),input),
      'ordinary For filter requires a membership-aware target over the direct store list');
    // Deliberately no list or outer row scope here. Membership is a pure
    // function of the candidate source row and checked scalar reads.
    const reading=new Set();
    const scope={
      locals:new Map([[filter.param,scalar(fields,'entry')]]),
      ...(profile?{logical}:{}),
      read(name) {
        const value=signal(name);
        if(value) return value;
        const read={op:'read',source:name};
        const memo=deref(read);
        if(same(memo,read)) return;
        need(!reading.has(name),`cyclic filter memo ${name}`);
        reading.add(name);
        const result=expr(memo,{...scope,locals:new Map()});
        reading.delete(name);
        return result;
      },
    };
    return scope;
  }
  function predicate(filter) {
    const scope=predicateScope(filter);
    const value=expr(filter.body,scope);
    need(value.type==='boolean','ordinary For filter predicate must be boolean');
    return value.code;
  }
  const test=view?predicate(view):'true';
  const cached=()=>counters.filter(c=>c.dependencies);
  const shared=()=>cached().map(c=>({
    ...c, proof:provePredicateFacts(view,c.filter,key=>fields.get(key)?.type==='boolean'),
  })).find(c=>c.proof?.usesCount);
  const prefix=active=>active?'priv fn row_visible(app: App, entry: SourceRow, slot: u32)':'priv fn row_visible(app: App, entry: SourceRow)';
  return {
    // A distinct filter can be counted without allocating an array or using
    // the visible order of For (e.g. open count while viewing all tickets).
    count(filter) {
      let i=counters.findIndex(c=>same(c.filter,filter));
      if(i<0) {
        i=counters.length;
        counters.push({i,filter,code:predicate(filter),dependencies:view?proveCountDependencies(filter):undefined});
      }
      return `count_filter_${i}(app)`;
    },
    code() {
      const reuse=shared();
      const scope=reuse && predicateScope(view);
      function render(n) {
        const [left,right]=n.children.map(render);
        switch(n.kind) {
          case 'count': return `read_count_fact_${reuse.i}(app, slot)`;
          case 'field': return `entry.${fields.get(n.data).name}`;
          case 'binary': return profile && (n.data==='&&'||n.data==='||')
            ?logical(left,n.data,right):`(${left} ${n.data} ${right})`;
          case 'not': return `!(${left})`;
          case 'truth': return left;
          case 'value': return expr(n.data,scope).code;
        }
      }
      return [`${prefix(!!reuse)} -> bool { ${reuse?render(reuse.proof.root):test} }`,
        ...counters.map(({i,code,dependencies})=>dependencies
          ?`priv fn count_filter_${i}(app: App) -> i64 { app.filter_totals.answer_${i} }`
          :`priv fn count_filter_${i}(app: App) -> i64 {
${profile?`    ${tick('count_scans')}\n`:''}    let count: i64 = 0
    for slot in app.order {
        let entry = app.rows[slot.to_u64() - 1].value
        if ${code} { count += 1 }
    }
    count
}`),
        ...factsCode(cached(),fields,profile,reuse?.i),
      ].join('\n');
    },
    model(code,kind) {
      if(kind==='full') return filterModel(code,cached(),profile,!!shared(),need);
      return filterWindow(code,cached(),!!shared(),need,kind);
    },
  };
}

function factsCode(cached,fields,profile,shared) {
  const profileCode=profile?[`pub fn filter_profile(app: App) -> (u64, u64, u64, u64, u64) {
    (${profileFields.map(name=>`app.filter_${name}.get()`).join(', ')})
}`]:[];
  if(!cached.length) return profileCode;
  const evals=cached.map(({i,code})=>`priv fn count_answer_${i}(app: App, entry: SourceRow) -> bool { ${code} }`);
  const init=cached.map(({i})=>`    let answer_${i} = count_answer_${i}(app, entry)
${profile?`    ${tick('misses')}\n`:''}    if answer_${i} { app.filter_totals.answer_${i} += 1 }`).join('\n');
  const updates=cached.filter(c=>c.dependencies.length).map(({i,dependencies})=>`    if ${
    dependencies.map(key=>`app.rows[at].value.${fields.get(key).name} != entry.${fields.get(key).name}`).join(' || ')} {
${profile?`        ${tick('misses')}\n        ${tick('reloads')}\n`:''}        let answer = count_answer_${i}(app, entry)
        if answer != app.rows[at].count_facts.answer_${i} {
            if answer { app.filter_totals.answer_${i} += 1 } else { app.filter_totals.answer_${i} -= 1 }
            app.rows[at].count_facts.answer_${i} = answer
        }
    }`).join('\n');
  const removal=cached.map(({i})=>`    if app.rows[at].count_facts.answer_${i} { app.filter_totals.answer_${i} -= 1 }`).join('\n');
  return [
    `priv struct CountFacts { ${cached.map(({i})=>`answer_${i}: bool = false`).join(', ')} }`,
    `priv struct CountTotals { ${cached.map(({i})=>`answer_${i}: i64 = 0`).join(', ')} }`,
    ...evals,
    `priv fn new_count_facts(mut app: App, entry: SourceRow) -> CountFacts {
${init}
    CountFacts { ${cached.map(({i})=>`answer_${i}`).join(', ')} }
}`,
    `priv fn update_count_facts(mut app: App, slot: u32, entry: SourceRow) {
${updates?`    let at = slot.to_u64() - 1\n${updates}\n`:''}}`,
    `priv fn remove_count_facts(mut app: App, at: u64) {
${removal}
}`,
    ...(shared===undefined?[]:[`priv fn read_count_fact_${shared}(app: App, slot: u32) -> bool {
${profile?`    ${tick('hits')}\n`:''}    app.rows[slot.to_u64() - 1].count_facts.answer_${shared}
}`]),
    ...profileCode,
  ];
}

function filterModel(code,cached,profile,shared,need) {
  const edits=[];
  if(profile) edits.push(['pub struct App {',`pub struct App {
${profileFields.map(name=>`    priv filter_${name}: std.cell.Cell<u64> = std.cell.Cell.new(0u64)`).join('\n')}`]);
  if(cached.length) edits.push(
    ['priv struct LiveRow {','priv struct LiveRow {\n    count_facts: CountFacts = CountFacts {}'],
    ['    priv wrapping: bool','    priv wrapping: bool\n    priv filter_totals: CountTotals = CountTotals {}'],
    ['    let live = LiveRow { id, value: move row }',
      '    let count_facts = new_count_facts(mut app, row)\n    let live = LiveRow { id, value: move row, count_facts }'],
    ['    // Keep the generation only; never keep removed source values/labels alive.',
      '    remove_count_facts(mut app, i)\n    // Keep the generation only; never keep removed source values/labels alive.'],
    // Both replace helpers share the same retained-key write. The generic
    // publisher after the filtered early return is unreachable for this App.
    ['            app.rows[slot.to_u64() - 1].value = move row',
      '            update_count_facts(mut app, slot, row)\n            app.rows[slot.to_u64() - 1].value = move row',2],
    ['                app.rows[slot.to_u64() - 1].value = move row',
      '                update_count_facts(mut app, slot, row)\n                app.rows[slot.to_u64() - 1].value = move row'],
  );
  if(shared) edits.push(
    ['    let show = row_visible(app, app.rows[i].value)','    let show = row_visible(app, app.rows[i].value, slot)'],
    ['        if row_visible(app, app.rows[slot.to_u64() - 1].value) {',
      '        if row_visible(app, app.rows[slot.to_u64() - 1].value, slot) {'],
  );
  return edits.length?applyHooks(code,edits,need):code;
}

function filterWindow(code,cached,shared,need,kind) {
  if(!cached.length) return code;
  if(kind==='window-occurrences') return applyHooks(code,[
    ['priv fn window_membership_changed(app: App, pending: Pending, structural: bool) -> bool {',
      'priv fn window_membership_changed(mut app: App, pending: Pending, structural: bool) -> bool {'],
    // Stage the patch's fact once, while the old occurrence order can still
    // anchor the viewport. The pending row itself is committed by window_edit.
    ['        return row_visible(app, row) != (window_key(app, slot) != 0)',
      `        update_count_facts(mut app, slot, row)\n        return row_visible(app, row${shared?', slot':''}) != (window_key(app, slot) != 0)`],
    ...(shared?[['        if !row_visible(app, app.rows[i].value) {',
      '        if !row_visible(app, app.rows[i].value, slot) {']]:[]),
  ],need);
  return applyHooks(code,[
    ['    let row = LiveRow { id, value: move value }',
      '    let count_facts = new_count_facts(mut app, value)\n    let row = LiveRow { id, value: move value, count_facts }'],
    ['    app.rows[i] = LiveRow { id, value: SourceRow {} }',
      '    remove_count_facts(mut app, i)\n    app.rows[i] = LiveRow { id, value: SourceRow {} }'],
    ['            app.rows[slot.to_u64()-1].value = move row',
      '            update_count_facts(mut app, slot, row)\n            app.rows[slot.to_u64()-1].value = move row'],
    ['    let view_changed = window_membership_changed(app, pending, structural)',
      '    let view_changed = window_membership_changed(mut app, pending, structural)'],
    ['    window_refresh(mut scratch, true)',`    for slot in scratch.order {
        let i = slot.to_u64() - 1
        let entry = scratch.rows[i].value.clone()
        scratch.rows[i].count_facts = new_count_facts(mut scratch, entry)
    }
    window_refresh(mut scratch, true)`],
  ],need);
}
