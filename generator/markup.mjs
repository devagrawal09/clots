// Element rules supply presentation. The native grouping
// is declared separately in sheet.groups, and must consume every source child.
import {hostedList,matchRowRule} from './sheet.mjs';

export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const read=source=>({op:'read',source}), lit=value=>({op:'literal',value});
const eq=(left,right)=>({op:'eq',left,right});
const cond=(test,yes,no)=>({op:'cond',test,then:yes,else:no});
export function visit(x,fn) {
  if(!x || typeof x!=='object') return;
  fn(x);
  for(const v of Object.values(x)) visit(v,fn);
}
export function composedIR(plan,need,host) {
  need(host?.profile==='composed-list','composed list needs a declared presentation sheet');
  const {scope,bindings:b,row:classes}=host;
  const hosted=hostedList(plan);
  const [section]=plan.markup;
  need(section.attrs?.length===1 && section.attrs[0].name==='class' && same(section.attrs[0].value,read(b.theme)),'unsupported section class');
  need(!section.events.length,'unsupported section event');
  const shown=section.children.filter(el=>el.kind==='show' && el.children.some(child=>child.kind==='for'));
  need(shown.length===1,'expected one Show with one For range');
  const [show]=shown;
  need(show.children.length===1 && show.children[0].kind==='for','multiple For ranges in Show');
  const [loop]=show.children, [source]=loop.children;
  need(loop.children.length===1,'For requires a single row root');
  need(source.tag==='p','unsupported row wrapper element '+source?.tag);
  need(show.fallback?.length===0 || (show.fallback?.length===1 && show.fallback[0].tag==='i'),'Show fallback must be one i label');
  const empty=show.fallback[0];
  need((!empty || (!empty.events.length && !empty.attrs)) && !source.events.length,'unsupported row or fallback attributes/events');
  const klass=source.attrs?.[0], id={op:'get',object:{op:'local',name:loop.item},key:b.id};
  need(source.attrs?.length===1 && klass.name==='class' && same(klass.value,cond(eq(read(b.selected),id),lit(classes.selectedClass),lit(classes.normalClass))),`unsupported row class; expected ${b.selected} == ${loop.item}.${b.id}`);
  function node(parent,key,ports=[],label='') {
    const rule=host.elements[key];
    need(rule,`missing sheet element ${key}`);
    const wrap=Object.hasOwn(host.profiles.wrapping,key)?host.profiles.wrapping[key]:undefined;
    return {...rule,rule:key,parent,ports,label,wrap:wrap?(rule.kind==='Text'?'text':'container'):undefined,
      minH:wrap?.minH,wrapToken:wrap?.token};
  }
  function values(el) {
    need(el.children?.length && el.children.every(x=>x.kind==='text'),`nested component or non-text element inside ${el.tag}`);
    return el.children.map(c=>c.value);
  }
  const text=values=>({port:'Text',values});
  function button(el,parent,key) {
    need(el.kind!=='show','Show inside a row is unsupported');
    need(el.tag==='button','unsupported row child '+el.tag);
    const attrs=el.attrs??el.events;
    const event=attrs.find(a=>a.name==='onClick');
    const disabled=attrs.find(a=>a.name==='disabled');
    need(event && event.steps.length===1 && !event.param && attrs.length===(disabled?2:1) && (!el.attrs || !el.events.length),'unsupported button attribute or click handler');
    const parts=values(el);
    const fixed=parts.every(x=>x.op==='literal');
    const ports=fixed?[]:[text(parts)];
    ports.push({port:'Bind',steps:event.steps});
    if(disabled) ports.push({port:'Disabled',value:disabled.value});
    return node(parent,key,ports,fixed?parts.map(x=>x.value).join(''):'');
  }
  const root=[node(0,scope.root)],used=new Set();
  const labels=new Map(), labelledFields=[];
  function group(parent,rule) {
    if(typeof rule!=='string') {
      const next=root.push(node(parent,rule.element));
      for(const child of rule.children) group(next,child);
      return;
    }
    const el=section.children[used.size];
    need(el && !used.has(el),`missing or duplicate source element ${rule}`);
    used.add(el);
    const spec=host.elements[rule];
    need(spec,`sheet element ${rule}`);
    if(el===show && spec.kind==='Scroll') {
      root.push(node(parent,rule,[{port:'Rows'}]));
      if(empty) {
        const parts=values(empty);
        need(parts.every(p=>p.op==='literal'),'dynamic list fallback caption');
        root[parent-1].ports.push({port:'Show',value:{op:'not',value:read('__nonempty')},before:root.length,
          arm:[node(0,scope.notice,[],parts.map(p=>p.value).join(''))]});
      }
    } else if(el.tag==='button' && spec.role==='Button') root.push(button(el,parent,rule));
    else if(el.tag==='input' && spec.role==='TextField') {
      const [field,input]=el.attrs??[], setter=input?.steps?.[0],effect=input?.steps?.[1];
      need(!el.events.length && !el.children.length && el.attrs?.length===2 && field.name==='value' && field.value.op==='read' && input.name==='onInput' && input.steps?.length===(effect?2:1) && setter.op==='write' && setter.source===field.value.source && same(setter.value,{op:'get',object:{op:'get',object:{op:'local',name:input.param},key:'target'},key:'value'}),'unsupported input value or onInput');
      if(effect) need(hosted && effect.op==='call' && same(effect.args,[setter.value]),'unsupported field host request');
      const fieldNode=node(parent,rule,[{port:'Field',value:field.value},{port:'Bind',input:setter.source,effect}]);
      if(Object.hasOwn(spec,'labelledBy')) labelledFields.push(fieldNode);
      root.push(fieldNode);
    } else {
      need(spec.kind==='Text' && ['b','em','i','span','label','h1','h2','h3','h4','h5','h6'].includes(el.tag) && !el.attrs && !el.events.length,`unsupported element or attributes at ${rule}`);
      const parts=values(el);
      if(parts.every(e=>e.op==='literal')) {
        const label=parts.map(e=>e.value).join('');
        labels.set(rule,label);
        root.push(node(parent,rule,[],label));
      } else root.push(node(parent,rule,[text(parts)]));
    }
  }
  for(const rule of hosted?host.groups:host.legacyGroups??host.groups) group(1,rule);
  for(const field of labelledFields) if(labels.has(field.labelledBy)) field.label=labels.get(field.labelledBy);
  for(const notice of section.children) if(!used.has(notice)) {
    const child=notice.children?.[0];
    need(!empty && notice===section.children.at(-1) && notice.kind==='show' && !notice.fallback?.length && notice.children.length===1 && child.tag==='i' && !child.events.length && !child.attrs && values(child).every(e=>e.op==='literal'),'extra Show requires a static i label with no fallback');
    root[0].ports.push({port:'Show',value:notice.when,arm:[node(0,scope.notice,[],values(child).map(e=>e.value).join(''))]});
  }
  const active=host.classes[classes.selectedClass], normal=host.classes[classes.normalClass];
  need([active,normal].every(x=>Number.isSafeInteger(x) && x>0 && x<=host.tokens.light.length),'unmapped row class token');
  const row=[node(0,scope.row,[{port:'Style',value:klass.value.test,active,normal}])];
  const names=new Set();
  for(const el of source.children) {
    need(el.kind!=='show','Show inside a row is unsupported');
    const rule=matchRowRule(host.rowRules,el,plan,id);
    const key=rule?.element??scope.action;
    const extra=names.has(key) || !rule;
    const child=button(el,1,extra?scope.action:key);
    if(extra) child.name+=row.length;
    names.add(key);
    row.push(child);
  }
  const stretch=row.find(n=>n.wrap==='text');
  if(stretch) {
    stretch.minus=row.slice(1).reduce((w,n)=>w+(n===stretch?0:n.w),0);
    stretch.w=row[0].w-stretch.minus;
    need(stretch.w>0,'too many row buttons for the sheet width');
  }
  return {root,row,show,loop,rowSource:source,theme:section.attrs[0].value,host,composed:true,hosted};
}
