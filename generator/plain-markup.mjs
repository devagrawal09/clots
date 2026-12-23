const one=xs=>Array.isArray(xs) && xs.length===1?xs[0]:undefined;
const leaves=new Set(['b','em','i','span','small','code','mark','s','del','ins','strong','label','h1','h2','h3','h4','h5','h6']);
const groups=new Set(['section','main','article','aside','header','footer','div','nav','p','li','ul','ol']);
const deadLoop=v=>v.kind==='for' && v.each?.op==='array' && v.each.items?.length===0;

// Static siblings retain their source-index names whether a branch is live
// or not. Each arm root gets a distinct name directly under the real parent,
// with no box, accessibility group or hit target standing in for the range.
export function plainMarkup(plan,loop,need,{filtered}) {
  const templates=[], sites=[], branches=[];
  let range,rangePath,branchSlots=0;
  function template(view,row,arm) {
    const t={nodes:[],ports:[],row,arm};
    templates.push(t);
    function port(n,type,extra={}) {
      const p={local:t.ports.length+1,node:n.at,type,...extra};
      t.ports.push(p); return p;
    }
    function node(parent,name,kind,role) {
      const n={at:t.nodes.length+1,parent,name,kind,role,label:''};
      t.nodes.push(n); return n;
    }
    function put(n,xs) {
      const parts=xs.map(x=>x.value);
      if(parts.every(p=>p?.op==='literal'&&typeof p.value!=='boolean')) n.label=parts.map(p=>p.value).join('');
      else port(n,'Text',{parts});
    }
    function walk(v,parent,name,path) {
      if(v===loop) {
        const n=node(parent,name,'Col',null);
        range=port(n,'Rows');
        rangePath=path;
        return;
      }
      if(deadLoop(v)) return;
      if(v.kind==='text') { put(node(parent,name,'Text','Label'),[v]); return; }
      need(v.kind==='element' && !v.attrs?.length,`unsupported ordinary For markup ${v.tag??v.kind}`);
      const {children,events}=v;
      const button=v.tag==='button', leaf=leaves.has(v.tag);
      need(button||leaf||groups.has(v.tag),`unsupported ordinary For element ${v.tag}`);
      const kind=button?'Button':leaf?'Text':'Col';
      const role=button?'Button':leaf?/^h[1-6]$/.test(v.tag)?'Heading':'Label':'Group';
      const n=node(parent,name,kind,role);
      if(button||leaf) {
        need(children.every(c=>c.kind==='text'),`ordinary For ${v.tag} requires text children`);
        put(n,children);
      } else {
        let pending;
        for(const [i,c] of children.entries()) {
          const k=`${c.tag??c.kind}-${i+1}`;
          if(deadLoop(c)) continue;
          if(c.kind==='show' && row) {
            need(!filtered,'ordinary For filter with row Show is unsupported');
            need(!arm,'nested ordinary row Show is unsupported');
            const then=c.children.filter(v=>!deadLoop(v)), otherwise=(c.fallback??[]).filter(v=>!deadLoop(v));
            if(!then.length && !otherwise.length) continue;
            need(!pending,'adjacent ordinary row Shows require a distinct static sibling anchor');
            pending={when:c.when,slots:[]};
            branches.push(pending);
            for(let j=0;j<Math.max(then.length,otherwise.length);j++) {
              const slot=branchSlots++;
              const hole=port(n,'Show',{before:0});
              const arms=[then[j],otherwise[j]].map((v,i)=>{
                if(!v) return;
                need(v.kind!=='show','nested ordinary row Show is unsupported');
                need(v.kind==='element','ordinary row Show arms require host element roots');
                return template(v,true,{slot,tag:i+1,path:[...path,`${k}-${i===0?'then':'else'}-${j+1}`]});
              });
              pending.slots.push({slot,hole,arms});
            }
          } else {
            if(pending) for(const {hole} of pending.slots) hole.before=t.nodes.length+1;
            pending=undefined;
            walk(c,n.at,k,[...path,k]);
          }
        }
      }
      if(events.length) {
        const e=one(events);
        need(button && e?.name==='onClick' && !e.param,'ordinary For supports only button onClick without an event parameter');
        const site={id:sites.length+1,at:n.at,row,arm,steps:e.steps};
        sites.push(site);
        port(n,'Bind',{site:site.id});
      }
    }
    walk(view,0,'',[]);
    return t;
  }
  const root=one(plan.markup), row=one(loop.children);
  need(root?.kind==='element' && row?.kind==='element','ordinary For requires one root element and one row element');
  const top=template(root,false), item=template(row,true);
  need(range,'ordinary For must be a direct markup child of a container (not inside Show)');
  // One ordered run, never a per-child splice list. No implicit viewport:
  // the Col owns the run without changing stock overflow or picking.
  need(top.nodes[range.node-1]?.kind==='Col' && top.ports.filter(p=>p.type==='Rows').length===1 &&
    item.nodes.filter(n=>n.parent===0).length===1,'ordinary For requires a dedicated indexed Rows port and single row root');
  return {templates,sites,branches,branchSlots,range,rangePath,top,item};
}
