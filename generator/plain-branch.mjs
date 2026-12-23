import {block,quote} from './plain-expr.mjs';

export const templateName=(t,wrap)=>`${wrap?'WRAPPED':'FIXED'}_${t.arm?`ARM_${t.arm.slot}_${t.arm.tag}`:t.row?'ROW':'ROOT'}`;
export const functionName=t=>t.arm?`arm_${t.arm.slot}_${t.arm.tag}`:t.row?'row':'root';

export function drawBranches(branches,s,expr,need) {
  return branches.map(({when,slots})=>{
    const test=expr(when,s);
    need(test.type==='boolean','ordinary row Show requires a boolean condition');
    function arm(i) {
      return slots.flatMap(({slot,hole,arms})=>{
        const t=arms[i];
        if(!t) return [`clear_branch(mut app, mut t, index, ${slot}, ${hole.local})`];
        const {path,tag}=t.arm, name=functionName(t);
        const suffix=path.map(k=>`.child(${quote(k)})`).join('');
        const template=`if app.wrapping { ${templateName(t,true)} } else { ${templateName(t,false)} }`;
        return [`let child = if app.rows[index].branches[${slot}].arm == ${tag} {
        app.rows[index].branches[${slot}].id
    } else {
        let key = row_id(row_key(app.rows[index].value))${suffix}
        let child = mount_branch(mut app, mut t, index, ${slot}, ${hole.local}, ${tag}, ${template}, key)
        bind_${name}(mut t, child, slot.to_u64())
        child
    }`,`draw_${name}(mut app, mut t, child, item)`];
      });
    }
    // A multi-root arm uses one position per root, with the same static
    // anchor. All positions change in order together, or none of them do.
    return `if ${test.code} ${block(arm(0))} else ${block(arm(1))}`;
  });
}

export function branchGuard(site,windowShow=false) {
  if(!site.row) return ['if b.instance != ROOT { return false }'];
  if(!site.arm) return ['if b.instance == ROOT || b.occurrence != b.instance.slot.to_u64() { return false }'];
  const {slot,tag}=site.arm;
  const full=[
    `let branch = app.rows[b.occurrence - 1].branches[${slot}]`,
    `if branch.id != b.instance || branch.arm != ${tag} { return false }`,
  ];
  // Window has already checked this site against the live physical arm
  // before rewriting the binding to name the source row for the handler.
  return ['if b.instance == ROOT { return false }',
    ...(windowShow?[`if !app.windowed ${block(full)}`]:full)];
}

export function branchRuntime(base,{branchSlots,filtered},read) {
  const replace=(source,name,value)=>{
    const marker=`// @${name}@`;
    if(source.split(marker).length!==2) throw new Error(`ordinary branch runtime expected one ${marker}`);
    return source.replace(marker,value);
  };
  let source=replace(base,'ROW_BRANCHES',branchSlots
    ?`branches: [RowBranch; ${branchSlots}] = [${Array(branchSlots).fill('RowBranch {}').join(', ')}]`:'');
  source=replace(source,'VIEW_FIELDS',filtered
    ?`priv visible: Vec<clots.Inst> = []
    priv view_slots: Vec<ViewSlot> = []
    priv free_view: Vec<u32> = []`:'');
  source=replace(source,'INIT_VIEW',filtered?'app.view_slots.push(ViewSlot { generation: ROOT.generation })':'');
  source=replace(source,'PUBLISH_FILTER',filtered
    ?`if FILTERED {
        publish_filter(mut app, mut t)
        draw_root(mut app, mut t)
        t.commit()
        return true
    }`:'');
  source=replace(source,'RETIRE_BRANCHES',branchSlots?'retire_row_branches(mut app, i)':'');
  source=replace(source,'ROUTE_ROW_SLOT',filtered
    ?`if b.occurrence != b.instance.slot.to_u64() { return false }
        let slot = b.owner.to_u32()`
    :branchSlots
    ?`if b.occurrence < 2 || b.occurrence > app.rows.len() { return false }
        let slot = b.occurrence.to_u32()`
    :`if b.occurrence != b.instance.slot.to_u64() { return false }
        let slot = b.instance.slot`);
  return source+(branchSlots?'\n'+read('plain-branch.blood'):'');
}
