// A single enumeration drives the catalog, value projection, mount, delta
// writes and event sites. Local numbers never depend on a row's rank.
export function enumerate(ir) {
  let site=0;
  for(const [name,nodes] of [['root',ir.root],['row',ir.row]]) {
    const ports=[];
    nodes.forEach((node,i)=>{
      for(const p of node.ports) {
        p.node=i+1;
        if(p.port==='Bind') p.site=++site;
        ports.push(p);
      }
    });
    ports.sort((a,b)=>Number(['Disabled','Show'].includes(a.port))-Number(['Disabled','Show'].includes(b.port)));
    ports.forEach((p,i)=>{p.local=i+1;p.field='p'+p.local;});
    ir[name+'Ports']=ports;
  }
}
const types={Text:'str',Style:'bool',Disabled:'bool',Field:'str',Show:'bool'};
export function outputs(ir,ctx,need,windowed=false) {
  const {expr,block,inRow,intern}=ctx;
  const header=[],rows=[],other=[],mount=[],patch=[];
  const body=(fields,owner)=>fields.map(p=>`${p.field}: ${types[p.port]} = ${types[p.port]==='str'?'""':'false'}`).join(', ');
  const code=[];
  for(const isRow of [false,true]) {
    const ports=isRow?ir.rowPorts:ir.rootPorts;
    const fields=ports.filter(p=>types[p.port] && !p.branch);
    const values=isRow?rows:header;
    const type=isRow?'Row':'Head';
    // Blood packs small metadata next to flags. Out-of-range byte counts
    // take the ordinary projection path, never a truncated estimate.
    code.push(`@derive(Eq) struct ${type} { ${isRow?'key: i64 = 0':'dark: bool = false'}${isRow && windowed?', estimated_bytes: u32 = 0, deferred: bool = false':''}${fields.length?', ':''}${body(fields,type)} }`);
    const write=[],update=[],snapshot=[];
    const project=()=>{
      if(isRow) values.push(`let projected = Row { key: record_key(g, ref_id(item)) }`);
      else {
        values.push('let projected = Head {}');
        if(ir.theme) values.push(`projected.dark = text(${expr(ir.theme,values,'0')}) == ${ctx.str(ir.host.theme.dark)}`);
      }
      for(const p of ports) {
        const h=`hole(instance, ${p.local})`;
        if(p.port==='Bind') { write.push(`t.bind(${h}, ${p.site}, ${isRow?'value.key.to_u64()':'0'})`); continue; }
        if(p.port==='Rows' || p.branch) continue;
        const f=p.field, read=`value.${f}`, old=`old.${f}`;
        let result;
        if(p.port==='Text') {
          const parts=p.values.map(e=>`text(${expr(e,values,'0')})`);
          result=parts.length===1?parts[0]:'"'+parts.map(part=>'${'+part+'}').join('')+'"';
        } else {
          const v=expr(p.value,values,'0'); result=p.port==='Field'?`text(${v})`:`truth(${v})`;
        }
        values.push(`projected.${f} = ${result}`);
        snapshot.push(`old.${f} = ${read}${types[p.port]==='str'?'.clone()':''}`);
        if(p.port==='Show') continue;
        const command={Text:`t.text(${h}, ${read})`,Style:`t.style(${h}, if ${read} { ${p.active} } else { ${p.normal} })`,Field:`t.field(${h}, field_rev, ${read})`,Disabled:`t.state(${h}, ${read})`}[p.port];
        need(command,`unsupported port ${p.port}`);
        write.push(command);
        update.push(`if ${read} != ${old}${p.port==='Field'?' || field_changed':''} { ${command} }`);
      }
      if(isRow) values.push('next.rows.push(projected)');
      else {values.push('next.head = move projected');write.push('t.theme(value.dark)');update.push('if old.dark != value.dark { t.theme(value.dark) }');snapshot.push('old.dark = value.dark');}
    };
    if(isRow) inRow(ir.loop.item,project); else project();
    const label=isRow?'row':'head';
    const args=`mut t: clots.Tape, instance: clots.Inst, value: ${type}`;
    mount.push(`fn mount_${label}(${args}, field_rev: u64) ${block(write)}`);
    if(isRow && windowed) {
      // A second accepted host mutation can supersede the previous journal
      // before publication. Refresh values, never bindings or lease identity.
      patch.push(`fn refresh_row(${args}) ${block(write.filter(line=>!line.startsWith('t.bind(')))}`);
    }
    patch.push(`fn patch_${label}(${args}, old: ${type}, field_rev: u64, field_changed: bool) ${block(update)}`);
    if(!isRow) patch.push(`fn save_${label}(mut old: ${type}, value: ${type}) ${block(snapshot)}`);
  }
  return {header,rows,other,types:code.join('\n'),mount:mount.join('\n'),update:patch.join('\n')};
}
