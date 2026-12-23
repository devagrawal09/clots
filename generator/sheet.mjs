// Dependency-free: stock and retained targets accept the same sheet vocabulary.
const record=x=>x!==null && typeof x==='object' &&
  (Object.getPrototypeOf(x)===Object.prototype || Object.getPrototypeOf(x)===null);
const has=(x,k)=>Object.hasOwn(x,k);
const name=x=>typeof x==='string' && x.length>0;
const points=(x,min)=>Number.isFinite(x) && Number.isFinite(Math.fround(x)) && Math.fround(x)>=min;
const roles=['Group','Label','Heading','Button','TextField','ScrollView','List','ListItem'];
const kinds=['Col','Row','Button','Text','Scroll'];
const labels=['b','em','i','span','label','h1','h2','h3','h4','h5','h6'];
const group=x=>['Col','Row'].includes(x.kind) && (['Group','List','ListItem'].includes(x.role) || x.decorative===true && x.role===null);
const label=x=>x.kind==='Text' && ['Label','Heading'].includes(x.role);
const press=x=>['Button','Text'].includes(x.kind) && x.role==='Button';
const firstStep=el=>(el.attrs??el.events)?.find(a=>a.name==='onClick')?.steps?.[0];

// The earlier composed vocabulary owns an indexed append in RX. Extra
// imports and scalar actions do not select a different presentation.
export const hostedList=plan=>plan.version===2.3 && !plan.actions.some(a=>
  a.steps[0]?.op==='write' && a.steps[0].path?.[1]?.index?.op==='length');

export function matchRowRule(rules,el,plan,id) {
  const step=firstStep(el);
  return rules.find(rule=>has(rule,'write')?
    step?.op==='write' && step.source===rule.write && JSON.stringify(step.value)===JSON.stringify(id) &&
      (!rule.field || el.children[0]?.value?.key===rule.field):
    step?.op==='call' && step.action===plan.actions[rule.call]?.name);
}

export function validateSheet(sheet,plan,need) {
  function shape(x,path,required,optional=[]) {
    need(record(x),`presentation ${path} must be an object`);
    for(const k of Object.keys(x)) need(required.includes(k) || optional.includes(k),`unknown presentation field ${path}.${k}`);
    for(const k of required) need(has(x,k),`missing presentation field ${path}.${k}`);
  }
  const str=(x,path)=>need(name(x),`presentation ${path} must be a nonempty string`);
  const array=(x,path)=>need(Array.isArray(x),`presentation ${path} must be an array`);
  const positive=(x,path)=>need(points(x,Number.MIN_VALUE),`presentation ${path} must be positive finite points`);
  need(record(sheet),'presentation sheet must be an object');
  need(sheet.version===1,'presentation sheet version (expected 1)');
  const composed=has(sheet,'profile');
  if(composed) need(sheet.profile==='composed-list',`unsupported presentation profile ${sheet.profile}`);
  shape(sheet,'sheet',composed?
    ['version','profile','font','classes','row','theme','elements','bindings','rowRules','profiles','tokens','groups','scope']:
    ['version','font','roles'],composed?['legacyGroups','narrowWidth','window']:['list','window']);
  shape(sheet.font,'font',['size']);
  positive(sheet.font.size,'font.size');
  const store=plan.sources.find(s=>s.kind==='store');
  if(!composed) {
    if (has(sheet,'list')) {
      need(store && [2,2.3].includes(plan.version) && !plan.sources.some(s=>s.kind==='optimistic'),
        'ordinary-list presentation requires an ordinary v2 or v2.3 store');
      shape(sheet.list,'list',['key'],['leafWidth']);
      str(sheet.list.key,'list.key');
      if(has(sheet.list,'leafWidth')) need(['fill','hug'].includes(sheet.list.leafWidth),
        'presentation list.leafWidth must be fill or hug');
    } else need(!store,'scalar presentation sheet cannot be used with a list source; declare list.key for an ordinary For');
    if(has(sheet,'window')) {
      const w=sheet.window;
      shape(w,'window',['site','profile','realization','extent','accessibility','edges','h','overscan']);
      need(has(sheet,'list') && w.site===sheet.list.key,'ordinary window.site must match list.key');
      let count=0;
      function visit(nodes) {
        for(const node of nodes??[]) {
          if(node.kind==='for') {
            need(node.key==='identity','ordinary window requires an identity For');
            count++;
          }
          visit(node.children);
          visit(node.fallback);
        }
      }
      visit(plan.markup);
      need(count===1,'ordinary window requires exactly one For (no multiple or nested lists)');
      need(w.profile==='fixed' && w.realization==='window' && w.extent==='exact' &&
        w.accessibility==='visible' && w.edges==='ListAt','ordinary window requires fixed window/exact/visible ListAt');
      positive(w.h,'window.h');
      need(points(w.overscan,0) && w.overscan>=0,'window.overscan must be finite nonnegative points');
    }
    shape(sheet.roles,'roles',[],['Button','Label','Group','Heading']);
    for(const [role,rule] of Object.entries(sheet.roles)) {
      const path=`roles.${role}`;
      shape(rule,path,['h','token']);
      positive(rule.h,`${path}.h`);
      need(Number.isInteger(rule.token) && rule.token>=0 && rule.token<=2,`invalid presentation token ${path}.token`);
    }
    return;
  }
  need(store && plan.version===2.3,'composed-list presentation sheet requires a v2.3 list source');
  if(has(sheet,'narrowWidth')) positive(sheet.narrowWidth,'narrowWidth');

  const {classes,row,theme,elements,bindings,rowRules,profiles,tokens,scope}=sheet;
  shape(tokens,'tokens',['light','dark']);
  for(const mode of ['light','dark']) array(tokens[mode],`tokens.${mode}`);
  need(tokens.light.length===tokens.dark.length,'presentation token palettes must have the same length');
  for(const mode of ['light','dark']) for(const [i,style] of tokens[mode].entries()) {
    const path=`tokens.${mode}[${i}]`;
    shape(style,path,[],['bg','color','face','measure','clip']);
    for(const key of ['bg','color']) if(has(style,key))
      need(['surface','accent','bg','border','text'].includes(style[key]),`invalid presentation theme color ${path}.${key}`);
    if(has(style,'face')) need(['regular','mono'].includes(style.face),`invalid presentation face ${path}.face`);
    for(const key of ['measure','clip']) if(has(style,key))
      need(typeof style[key]==='boolean',`presentation ${path}.${key} must be boolean`);
  }
  function token(value,path,min=0) {
    need(Number.isSafeInteger(value) && value>=min && value<=tokens.light.length,`invalid presentation token ${path} (outside palette)`);
  }
  shape(row,'row',['normalClass','selectedClass','key']);
  for(const key of ['normalClass','selectedClass','key']) str(row[key],`row.${key}`);
  need(row.normalClass!==row.selectedClass,'duplicate presentation row classes');
  shape(classes,'classes',[row.normalClass,row.selectedClass]);
  for(const [key,value] of Object.entries(classes)) token(value,`classes.${key}`,1);
  shape(theme,'theme',['light','dark']);
  str(theme.light,'theme.light');
  str(theme.dark,'theme.dark');
  need(theme.light!==theme.dark,'duplicate presentation theme values');

  need(record(elements),'presentation elements must be an object');
  for(const [key,el] of Object.entries(elements)) {
    const path=`elements.${key}`;
    str(key,'element key');
    if(record(el) && has(el,'decorative')) {
      need(typeof el.decorative==='boolean',`presentation ${path}.decorative must be boolean`);
      if(el.decorative) {
        need(el.role===null,`${path}.decorative cannot hide role ${el.role}`);
        need(['Col','Row'].includes(el.kind) && !['label','labelledBy','focusable','action'].some(k=>has(el,k)),
          `${path}.decorative requires a purely visual group without a label, focus or action`);
      }
    }
    shape(el,path,['name','kind','role','w','h','token'],['minus','labelledBy','decorative']);
    need(typeof el.name==='string',`presentation ${path}.name must be a string`);
    need(kinds.includes(el.kind),`invalid presentation kind ${path}.kind`);
    need(el.decorative===true || roles.includes(el.role),`invalid presentation role ${path}.role`);
    positive(el.w,`${path}.w`);
    positive(el.h,`${path}.h`);
    if(has(el,'minus')) need(points(el.minus,0) && el.minus>=0,`presentation ${path}.minus must be nonnegative finite points`);
    token(el.token,`${path}.token`);
  }
  const referenced=new Set();
  function element(key,path,test=()=>true) {
    need(name(key) && has(elements,key),`unknown presentation element ${path}: ${key}`);
    need(test(elements[key]),`incompatible presentation element ${path}: ${key}${elements[key].decorative?".decorative":""}`);
    referenced.add(key);
    return elements[key];
  }
  shape(scope,'scope',['root','row','action'],['notice']);
  for(const key of [scope.root,scope.row]) {
    const spec=element(key,key===scope.root?'scope.root':'scope.row',group);
    need(!spec.decorative,`elements.${key}.decorative cannot hide the source section or row subtree`);
  }
  element(scope.action,'scope.action',press);
  if(has(scope,'notice')) element(scope.notice,'scope.notice',label);
  for(const [key,rule] of Object.entries(elements)) if(has(rule,'labelledBy')) {
    const path=`elements.${key}.labelledBy`;
    need(rule.role==='TextField',`unused presentation label reference ${path} (requires TextField)`);
    need(name(rule.labelledBy) && has(elements,rule.labelledBy),`unknown presentation label target ${path}: ${rule.labelledBy}`);
    need(!elements[rule.labelledBy].decorative,`elements.${rule.labelledBy}.decorative cannot hide the caption referenced by ${path}`);
    need(label(elements[rule.labelledBy]),`invalid presentation label target ${path}: ${rule.labelledBy}`);
  }

  function siblings() {
    const names=new Set();
    return (value,path)=>{
      str(value,`${path} node name`);
      need(!names.has(value),`duplicate presentation node key ${value} at ${path}`);
      names.add(value);
    };
  }
  function groups(list,path) {
    const leaves=[];
    const ancestors=new Set();
    function walk(items,where,visual) {
      array(items,where);
      need(items.length>0 || visual!==undefined,`empty presentation group ${where}`);
      need(!ancestors.has(items),`cyclic presentation group ${where}`);
      ancestors.add(items);
      const keyCheck=siblings();
      for(const [i,rule] of items.entries()) {
        const p=`${where}[${i}]`;
        const leaf=typeof rule==='string';
        if(!leaf) shape(rule,p,['element','children']);
        const key=leaf?rule:rule.element;
        // Source-mapped leaves always carry semantics. An empty grouping
        // rule consumes no source node; it may paint a purely visual divider.
        if(visual!==undefined) need(!leaf && has(elements,key) && elements[key].decorative===true,
          `elements.${visual}.decorative cannot hide semantic descendant ${key} at ${p}`);
        if(leaf && has(elements,key)) need(!elements[key].decorative,
          `elements.${key}.decorative cannot hide a source label, action or field at ${p}`);
        const spec=element(key,p,leaf?x=>!group(x):group);
        keyCheck(spec.name,p);
        if(leaf) leaves.push({key,path:p,spec});
        else walk(rule.children,`${p}.children`,spec.decorative?key:undefined);
      }
      ancestors.delete(items);
    }
    walk(list,path);
    return leaves;
  }
  const common=groups(sheet.groups,'groups');
  const legacy=has(sheet,'legacyGroups')?groups(sheet.legacyGroups,'legacyGroups'):common;
  const hosted=hostedList(plan);
  const active=hosted?common:legacy, inactive=hosted?legacy:common;
  const activeGroups=hosted?sheet.groups:sheet.legacyGroups??sheet.groups;
  const roleKeys=new Set([scope.action]);
  const selectors=new Set(), writes=new Set();
  array(rowRules,'rowRules');
  for(const [i,rule] of rowRules.entries()) {
    const path=`rowRules[${i}]`;
    need(record(rule),`presentation ${path} must be an object`);
    const write=has(rule,'write');
    shape(rule,path,[write?'write':'call','element'],write?['field']:[]);
    const spec=element(rule.element,`${path}.element`,press);
    str(spec.name,`elements.${rule.element}.name`);
    need(rule.element!==scope.action && !roleKeys.has(rule.element),`duplicate presentation row element ${rule.element} at ${path}`);
    roleKeys.add(rule.element);
    if(write) {
      str(rule.write,`${path}.write`);
      if(has(rule,'field')) str(rule.field,`${path}.field`);
      need(!writes.has(rule.write),`shadowed presentation row selector at ${path}`);
      if(!has(rule,'field')) writes.add(rule.write);
    } else {
      // The dual-source sheet reserves action index 3 for the hosted layout.
      need(Number.isSafeInteger(rule.call) && rule.call>=0 &&
        (rule.call<plan.actions.length || (!hosted && has(sheet,'legacyGroups') && rule.call===3)),
        `unknown source action ${path}.call: ${rule.call}`);
    }
    const selector=JSON.stringify(write?['write',rule.write,rule.field]:['call',rule.call]);
    need(!selectors.has(selector),`duplicate presentation row selector at ${path}`);
    selectors.add(selector);
  }
  for(const key of Object.keys(elements)) need(referenced.has(key),`unused presentation element ${key}`);
  shape(profiles,'profiles',['fixed','wrapping']);
  need(record(profiles.fixed),'presentation profiles.fixed must be an object');
  for(const key of Object.keys(profiles.fixed)) need(false,`unsupported presentation fixed override profiles.fixed.${key}`);
  need(record(profiles.wrapping),'presentation profiles.wrapping must be an object');
  let textHug;
  for(const [key,rule] of Object.entries(profiles.wrapping)) {
    const path=`profiles.wrapping.${key}`;
    need(has(elements,key),`unknown presentation override ${path}`);
    need(key===scope.row || roleKeys.has(key),`unused presentation override ${path} (only row templates wrap)`);
    shape(rule,path,['height'],['minH','token']);
    need(rule.height==='hug',`invalid presentation height ${path}.height (expected hug)`);
    if(has(rule,'minH')) need(points(rule.minH,0) && rule.minH>=0,`presentation ${path}.minH must be nonnegative finite points`);
    if(has(rule,'token')) token(rule.token,`${path}.token`);
    if(roleKeys.has(key) && elements[key].kind==='Text' && key!==scope.action) {
      need(!textHug,`multiple presentation wrapping stretch elements: ${textHug}, ${key}`);
      textHug=key;
    }
  }

  shape(bindings,'bindings',['selected','id','title','owner','allocator','alternating','count','filter','theme']);
  const sources=new Map(plan.sources.map(s=>[s.name,s]));
  const memos=new Set(plan.memos.map(m=>m.name));
  const rows=store.seed?.fields?.find(f=>f.key==='list')?.value?.items;
  const field=k=>rows?.length && rows.every(r=>r.fields?.some(f=>f.key===k));
  for(const [key,value] of Object.entries(bindings)) {
    const path=`bindings.${key}`;
    str(value,path);
    if(['id','title','owner'].includes(key)) need(field(value),`unknown source field ${path}: ${value}`);
    else if(key==='count') need(memos.has(value),`unknown source memo ${path}: ${value}`);
    else if(!(hosted && ['allocator','alternating'].includes(key) && has(sheet,'legacyGroups')))
      need(sources.get(value)?.kind==='signal',`unknown source signal ${path}: ${value}`);
  }
  for(const [i,rule] of rowRules.entries()) if(has(rule,'write')) {
    need(sources.get(rule.write)?.kind==='signal',`unknown source signal rowRules[${i}].write: ${rule.write}`);
    if(has(rule,'field')) need(field(rule.field),`unknown source field rowRules[${i}].field: ${rule.field}`);
  }

  const [section]=plan.markup;
  need(section?.tag==='section','presentation source requires a section root');
  const sectionClass=section.attrs?.find(a=>a.name==='class')?.value;
  need(sectionClass?.op==='read' && sectionClass.source===bindings.theme,
    `presentation bindings.theme does not match the source section class: ${bindings.theme}`);
  const byKey=new Map();
  let loop, listShow;
  for(const [i,{key,spec,path}] of active.entries()) {
    const el=section.children[i];
    need(el,`missing source node for presentation ${path}: ${key}`);
    if(!byKey.has(key)) byKey.set(key,[]);
    byKey.get(key).push(el);
    if(el.kind==='show' && el.children.some(c=>c.kind==='for')) {
      need(spec.kind==='Scroll' && spec.role==='ScrollView',`presentation ${path}: ${key} must be a ScrollView for the source For`);
      need(!loop,`duplicate presentation range ${path}: ${key}`);
      listShow=el;
      loop=el.children.find(c=>c.kind==='for');
    } else if(el.tag==='button') need(press(spec),`presentation ${path}: ${key} must be a Button for the source button`);
    else if(el.tag==='input') need(spec.kind==='Button' && spec.role==='TextField',`presentation ${path}: ${key} must be a TextField for the source input`);
    else need(labels.includes(el.tag) && label(spec),`incompatible source node for presentation ${path}: ${key}`);
  }
  need(loop,'missing source range in presentation groups');
  if(has(sheet,'window')) {
    const w=sheet.window;
    shape(w,'window',['site','profile','realization','extent','accessibility','edges','overscan','estimate']);
    need(byKey.get(w.site)?.includes(listShow),'window.site must identify the active Rows port');
    need(w.profile==='wrapping' && w.realization==='window' && w.extent==='estimated' &&
      w.accessibility==='visible' && w.edges==='VList','window requires wrapping window/estimated/visible VList');
    need(points(w.overscan,0) && w.overscan>=0,'window.overscan must be finite nonnegative points');
    const e=w.estimate;
    if(e?.kind==='constant') {
      shape(e,'window.estimate',['kind','points']);
      positive(e.points,'window.estimate.points');
    } else {
      shape(e,'window.estimate',['kind','element','advance','lineHeight','minimum']);
      need(e.kind==='monospace' && e.element===textHug && name(e.element),'window.estimate requires a declared monospace wrapping text port');
      const token=profiles.wrapping[e.element].token??elements[e.element].token;
      need([tokens.light,tokens.dark].every(p=>p[token-1]?.face==='mono' && p[token-1]?.measure!==false),
        'window.estimate requires a measured monospace face in both palettes');
      for(const key of ['advance','lineHeight','minimum']) positive(e[key],`window.estimate.${key}`);
    }
  }
  const remainder=section.children.slice(active.length);
  const notice=listShow.fallback?.length || (remainder.length===1 && remainder[0].kind==='show');
  need(remainder.length===(notice && !listShow.fallback?.length?1:0),'unmapped source nodes in presentation groups');
  if(notice) {
    need(has(scope,'notice'),'missing presentation scope.notice for source notice');
    need(!activeGroups.some(r=>elements[typeof r==='string'?r:r.element].name==='notice'),
      'duplicate presentation node key notice at scope.notice');
  }
  for(const {key,spec} of active) if(has(spec,'labelledBy')) {
    const targets=byKey.get(spec.labelledBy);
    const p=`elements.${key}.labelledBy: ${spec.labelledBy}`;
    need(targets,`missing source label target ${p}`);
    need(targets.length===1,`ambiguous source label target ${p}`);
    const [target]=targets;
    need(labels.includes(target.tag) && target.children?.length &&
      target.children.every(c=>c.kind==='text' && c.value?.op==='literal'),
    `presentation label target must be static source text ${p}`);
  }
  for(const {key,spec} of inactive) if(has(spec,'labelledBy'))
    need(active.some(r=>r.key===spec.labelledBy) || inactive.some(r=>r.key===spec.labelledBy),
      `missing source label target elements.${key}.labelledBy: ${spec.labelledBy}`);

  const id={op:'get',object:{op:'local',name:loop.item},key:bindings.id};
  need(loop.children[0]?.tag==='p',`unsupported row wrapper ${loop.children[0]?.tag}`);
  for(const child of loop.children[0].children) {
    need(child.kind!=='show','Show inside a row is unsupported');
    need(child.tag==='button',`unsupported row component ${child.tag}`);
    need(child.children.every(c=>c.kind==='text'),'unsupported nested component or span in row button');
  }
  const rowClass=loop.children[0]?.attrs?.find(a=>a.name==='class')?.value;
  const selected=rowClass?.test;
  need(rowClass?.op==='cond' && selected?.op==='eq' && selected.left?.op==='read' &&
    selected.left.source===bindings.selected && JSON.stringify(selected.right)===JSON.stringify(id) &&
    rowClass.then?.op==='literal' && rowClass.then.value===row.selectedClass &&
    rowClass.else?.op==='literal' && rowClass.else.value===row.normalClass,
  `presentation row class must test ${bindings.selected} == ${loop.item}.${bindings.id}`);
  const rowKeys=siblings(), usedRoles=new Set();
  const mounted=new Set([scope.row]);
  for(const [i,el] of (loop.children[0]?.children??[]).entries()) {
    const rule=matchRowRule(rowRules,el,plan,id);
    const extra=!rule || usedRoles.has(rule.element);
    if(rule) usedRoles.add(rule.element);
    const key=extra?scope.action:rule.element;
    mounted.add(key);
    rowKeys(elements[key].name+(extra?i+1:''),`row ${key}`);
  }
  for(const key of Object.keys(profiles.wrapping))
    need(mounted.has(key) || (!hosted && rowRules.some(rule=>rule.element===key && rule.call===3 && rule.call>=plan.actions.length)),
      `unused presentation override profiles.wrapping.${key} (no source row node)`);
}
