// Exact lexical alpha-renaming, not a textual rewrite keyed by source spelling.
const baseline = { C:'Editor', P:'props', local:'count', A:'App', outer:'count', peer:'second',
  name:'caption', x:'v', fun:'increment', tmp:'nextCount', shown:'showA' };
const renamed = { C:'Panel', P:'p', local:'shadow', A:'Start', outer:'global', peer:'other',
  name:'summary', x:'next', fun:'bump', tmp:'after', shown:'visible' };
export function fixture({alpha=false,mutant=false}={}) {
  const {C,P,local,A,outer,peer,name,x,fun,tmp,shown}=alpha?renamed:baseline;
  const aCaller=mutant?peer:outer;
  return `
component ${C}(${P}: {label:string,onAdvance:()=>void,children:View}) {
  source ${local} := 0
  <box>
    <text value={${P}.label + ":" + str(${local})} />
    <button label={${P}.label + " local"} onActivate={() => { ${local} := (${local} + 1)%3 }} />
    <button label={${P}.label + " caller"} onActivate={${P}.onAdvance} />
    {${P}.children}
  </box>
}
export default component ${A}(){
  source ${outer} := 0
  source ${peer} := 0
  source ${shown} := true
  ${name} = "Root:" + str(${outer}) + ":" + str(${peer})
  action ${fun}() {
    let ${tmp} = (${outer}+1)%3
    ${outer} := ${tmp}
    ${outer} := (${tmp}+1)%3
  }
  <box>
    <text value={${name}}/>
    <button label="Local next" onActivate={()=>{${fun}()}} />
    <button label="Draft" onActivate={()=>{${outer}:=${x}=>(${x}+1)%3; ${outer}:=${x}=>(${x}+1)%3}}/>
    <button label="Toggle A" onActivate={()=>{${shown}:=!${shown}}}/>
    {if ${shown} {
      <${C} label="A" onAdvance={()=>{${aCaller}:=(${aCaller}+1)%3}}>
        <button label="Slot A" onActivate={()=>{${peer}:=(${peer}+1)%3}}/>
      </${C}>
    }}
    <${C} label="B" onAdvance={()=>{${outer}:=(${outer}+1)%3}}>
      <button label="Slot B" onActivate={()=>{${peer}:=(${peer}+2)%3}}/>
    </${C}>
  </box>
}
`;
}
