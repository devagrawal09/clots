// The presentation sheet supplies geometry and tokens absent from the RX
// plan. Unsheeted list IR still uses these generic token slots.
const defaults=[
  {}, {bg:'accent'}, {}, {bg:'surface',color:'text',face:'regular'},
  {color:'text',face:'regular'}, {bg:'surface',color:'text',face:'regular'},
  {clip:true}, {color:'text',face:'mono'},
];
const themeColors=new Set(['surface','accent','bg','border','text']);
const faces=new Map([['regular','REGULAR'],['mono','MONO']]);
const kinds=new Set(['Col','Row','Button','Text','Scroll']);
const roles=new Set(['Group','Label','Heading','Button','TextField','ScrollView','List','ListItem']);
const record=o=>o!==null && typeof o==='object' && !Array.isArray(o);
const f32=n=>/[.e]/.test(String(n))?String(n):`${n}.0`;
const points=n=>Number.isFinite(n) && Number.isFinite(Math.fround(n));

// Compile each token once into field expressions. Only actual paint fields
// may be excluded from the measurement proof: e.g. specifying a color also
// installs an explicit font, which must remain part of the signature.
export function resolvedPalettes(host,need) {
  if(host!==undefined) {
    need(record(host) && host.version===1,'catalog sheet version (expected 1)');
    need(record(host.font) && points(host.font.size) && Math.fround(host.font.size)>0,'catalog sheet font.size must be positive finite f32 points');
    need(record(host.tokens) && Array.isArray(host.tokens.light) && Array.isArray(host.tokens.dark),'catalog sheet requires light and dark token arrays');
    need(host.tokens.light.length===host.tokens.dark.length,'catalog sheet palettes must have the same token count');
  }
  const font=f32(host?.font.size??13);
  const light=host?.tokens.light??defaults, dark=host?.tokens.dark??defaults;
  function palette(tokens,scheme) {
    return tokens.map((style,i)=>{
      const where=`catalog ${scheme} token ${i+1}`;
      need(record(style),`${where} must be an object`);
      for(const key of Object.keys(style)) need(['bg','color','face','measure','clip'].includes(key),`unsupported ${where}.${key}`);
      const paint=[], fields=[];
      for(const key of ['bg','color']) if(Object.hasOwn(style,key)) {
        need(themeColors.has(style[key]),`unsupported ${where}.${key}`);
        paint.push(`${key}: .Some(theme.${style[key]})`);
      }
      if(Object.hasOwn(style,'face')) need(faces.has(style.face),`unsupported ${where}.face`);
      if(Object.hasOwn(style,'face') || Object.hasOwn(style,'color') || Object.hasOwn(style,'measure'))
        fields.push(`font: ui.Font.sized(${font}, ui.FACE_${faces.get(style.face)??'REGULAR'})`);
      for(const [key,field,invert] of [['measure','skip_text_measure',true],['clip','clip_children',false]]) {
        if(!Object.hasOwn(style,key)) continue;
        need(typeof style[key]==='boolean',`${where}.${key} must be boolean`);
        fields.push(`${field}: ${invert?!style[key]:style[key]}`);
      }
      const all=[...paint,...fields];
      const code=all.length?`ui.Style { ${all.join(', ')} }`:'ui.Style {}';
      return {code,geometry:fields.join(', ')};
    });
  }
  return {light:palette(light,'light'),dark:palette(dark,'dark')};
}

export function catalog({root,row,host},str,need) {
  const styles=resolvedPalettes(host,need);
  const lightStyles=styles.light.map(s=>s.code), darkStyles=styles.dark.map(s=>s.code);
  const validToken=n=>Number.isInteger(n) && n>=0 && n<=lightStyles.length;
  // Nodes are preorder; holes are numbered in node, then port order.
  const masks={Text:7,Style:2,Bind:16,Field:6,Rows:41,Disabled:22,Show:31};
  const proofs=[];
  function template(nodes,wrap=false) {
    const out=['    {','        let t = clots.Template {}'];
    const hidden=new Set();
    nodes.forEach(({parent,name,kind,w,h,token,role,decorative=false,ports,minus,label='',wrap:mode,wrapToken,minH,rule,hug:alwaysHug},i)=>{
      const where=`catalog node ${rule??name??i+1}`;
      need(typeof decorative==='boolean',`${where}.decorative must be boolean`);
      if(decorative || hidden.has(parent)) {
        const n=nodes[i];
        need(!label && role===null && !n.labelledBy && !n.focusable && !n.action && !ports.length && ['Row','Col'].includes(kind),
          `${where}.decorative cannot hide a role, label, focus, action or dynamic descendant`);
        hidden.add(i+1);
      }
      need(kinds.has(kind) && (roles.has(role) || decorative && role===null),`unsupported ${where} kind or role`);
      need(points(w) && w>=0 && points(h) && h>=0,`${where} requires finite nonnegative width and height`);
      need(minus==null || points(minus) && minus>=0,`${where}.minus must be finite and nonnegative`);
      need(mode===undefined || mode==='container' || mode==='text',`unsupported ${where}.wrap`);
      need(minH===undefined || points(minH) && minH>=0,`${where}.minH must be finite and nonnegative`);
      need(validToken(token),`${where}.token is outside the palette`);
      need(wrapToken===undefined || validToken(wrapToken),`${where}.wrapToken is outside the palette`);
      const profileWrap=wrap && mode!==undefined;
      const style=profileWrap?(wrapToken??token):token;
      const hug=!!alwaysHug || profileWrap;
      const box=hug ? `ui.Box { w: .Fixed(${f32(w)}), h: .Hug${minH===undefined?'':`, min_h: ${f32(minH)}`} }` : `ui.Box.fixed(${f32(w)}, ${f32(h)})`;
      const action={Button:'Press',TextField:'Field',ScrollView:'Scroll'}[role]??'Scope';
      const fixedX=minus==null, fixedY=!hug;
      const leaf=!nodes.some(n=>n.parent===i+1);
      // Dimensions describe the outer box only. A constant style-token number
      // is not static paint: theme lookup and input state still affect it.
      const measured=kind==='Text' || kind==='Button';
      const staticSubtree=leaf && !ports.length && style===0 && action==='Scope' && !measured;
      const layoutBoundary=leaf && fixedX && fixedY && !measured && !ports.length;
      proofs.push({name,fixedX,fixedY,staticSubtree,layoutBoundary,
        holes:ports.map(p=>({local:p.local,port:p.port,mask:masks[p.port]}))});
      out.push(`        let name${i} = literal(mut t, ${str(name)})`,`        let label${i} = literal(mut t, ${str(label)})`,
        `        t.nodes.push(clots.Spec { parent_local: ${parent}, name: name${i}, label: label${i}, kind: .${kind}${['Row','Col'].includes(kind)?' { align: .Start }':''}, box: ${box}, style_token: ${style}, role: ${decorative?'.None, decorative: true':`.Some(.${role})`}, action: .${action}, fixed_x: ${fixedX}, fixed_y: ${fixedY}${fixedX?'':`, viewport_width_minus: .Some(${f32(minus)})`} })`);
    });
    for(const {port,node,before=0} of nodes.flatMap(n=>n.ports).sort((a,b)=>a.local-b.local))
      out.push(`        t.holes.push(clots.HoleSpec { node: ${node}, port: .${port}, before_local: ${before}, extra_dirty: 0 })`);
    return [...out,'        c.templates.push(move t)','    }'].join('\n');
  }
  const templates=[template(root),template(row),template(root),template(row,true)];
  for(const p of root.flatMap(n=>n.ports)) {
    if(p.arm) templates.push(template(p.arm));
    if(p.fallback) templates.push(template(p.fallback));
  }
  return {proofs,code:`priv fn literal(mut t: clots.Template, s: str) -> clots.Span {
    let at = t.bytes.len()
    t.bytes.push_str(s)
    clots.Span { at, len: s.len }
}
priv fn styles_light(theme: ui.Theme) -> Vec<ui.Style> {
    [${lightStyles.join(',\n     ')}]
}
priv fn styles_dark(theme: ui.Theme) -> Vec<ui.Style> {
    [${darkStyles.join(',\n     ')}]
}
pub fn app_catalog() -> clots.Catalog {
    let c = clots.Catalog { light: styles_light(ui.Theme.light()), dark: styles_dark(ui.Theme.dark()) }
${templates.join('\n')}
    move c
}`};
}
