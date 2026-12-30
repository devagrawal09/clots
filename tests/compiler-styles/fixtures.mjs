// Inputs chosen to distinguish authored numeric zero from every invalid class.
export const phases = [
  'missing','negative','NaN','positive infinity','negative infinity','f32 overflow',
  'zero','one half','two (opacity clamps)','missing again',
];
export function fixture({mutant=false}={}) {
  return `import { theme } from "clots"
export default component App(){
  source mode := 0
  sample: number | undefined = mode==0 ? undefined : mode==1 ? -1 :
    mode==2 ? 0/0 : mode==3 ? 1/0 : mode==4 ? -1/0 : mode==5 ? 10000000000000000000000000000000000000000 :
    mode==6 ? 0 : mode==7 ? 0.5 : mode==8 ? 2 : undefined
  source empty: number[] := []
  color = { ...theme.accent, a:0.5 }
  staticStyle = { w:"hug",h:40,gap:3,align:"end",justify:"space-evenly",
    pad:{left:2,top:3,right:4,bottom:5},radius:6,borderWidth:1,
    font:{size:16,face:"bold"},bg:theme.surface,hoverBg:theme.accent,
    pressedBg:color,border:theme.border,color:{r:0.25,g:0.5,b:0.75,a:1} }
  <box style={{w:600,gap:4}}>
    <button label="Next style vector" onActivate={()=>{mode:=mode+1}} />
    <text value="Measurement" style={{w:sample,h:sample,gap:sample,
      minW:sample,minH:sample,maxW:sample,maxH:sample,pad:sample,
      radius:sample,borderWidth:sample,font:sample,
      opacity:${mutant?'mode==8 ? 0.5 : sample':'sample'}}}/>
    <button label="Default dimensions" style={{w:sample,h:sample}} onActivate={()=>{}} />
    <text value="Optional style" style={mode==7 ? {opacity:0} : undefined}/>
    <text value="Missing index style" style={{opacity:empty[0],w:empty[0]}}/>
    <box label="Static style" style={staticStyle}/>
    <box label="Geometry" style={{w:100,h:80,pad:4,gap:6,direction:mode%2==0 ? "row" : "col"}}>
      <box label="First" style={{w:20,h:10}}/>
      <box label="Second" style={{w:20,h:10}}/>
    </box>
    <box label="Scrolling" style={{w:100,h:20,scroll:true}}>
      <box style={{w:80,h:40}}/>
    </box>
  </box>
}
`;
}

const app=(setup,body)=>`export default component App(){\n${setup}\n${body}\n}`;
export const negatives = [
  ['unknown field',app('','<box style={{mystery:1}}/>'),'mystery'],
  ['scalar style',app('','<box style={4}/>'),'style'],
  ['null style',app('','<box style={null}/>'),'style'],
  ['array style',app('','<box style={[1,2]}/>'),'style'],
  ['bad dimension word',app('','<box style={{w:"auto"}}/>'),'w needs'],
  ['bad direction',app('','<box style={{direction:"horizontal"}}/>'),'direction needs'],
  ['bad align',app('','<box style={{align:"left"}}/>'),'align needs'],
  ['bad justify',app('','<box style={{justify:"stretch"}}/>'),'justify needs'],
  ['bad font face',app('','<text value="x" style={{font:{size:12,face:"italic"}}}/>'),'font.face needs'],
  ['wrong numeric field',app('','<box style={{gap:"8"}}/>'),'style'],
  ['wrong scroll field',app('','<box style={{scroll:1}}/>'),'style'],
  ['bad color shape',app('','<box style={{bg:{r:1,g:1,b:1}}}/>'),'style'],
  ['bad padding shape',app('','<box style={{pad:{left:1}}}/>'),'style'],
  ['widened string word',app('source w: string := "fill"','<box style={{w}}/>'),'w needs'],
  ['unknown key through memo',app('styleValue = {mystery:1}','<box style={styleValue}/>'),'mystery'],
  ['unknown key with known field through memo',app('styleValue = {gap:3,mystery:1}','<box style={styleValue}/>'),'mystery'],
  ['unknown key through alias',app('styleValue = {mystery:1}\naliased = styleValue','<box style={aliased}/>'),'mystery'],
  ['unknown key through mutable source',app('source styleValue := {gap:3,mystery:1}','<box style={styleValue}/>'),'mystery'],
  ['unknown key through spread',app('bag = {mystery:1}','<box style={{...bag,gap:3}}/>'),'mystery'],
  ['unknown-only spread',app('bag = {mystery:1}','<box style={{...bag}}/>'),'mystery'],
  ['unknown-only branch',app('source which := true\ngood = {gap:3}\nbad = {mystery:1}\nchoice = which ? good : bad','<box style={choice}/>'),'mystery'],
  ['unknown keys in both branches',app('source which := true\nchoice = which ? {mystery:1} : {another:2}','<box style={choice}/>'),['mystery','another']],
  ['chained alias of unknown-only memo',app('styleValue = {mystery:1}\na = styleValue\nb = a','<box style={b}/>'),'mystery'],
  ['unknown-only spread through memo alias',app('bag = {mystery:1}\nstyleValue = {...bag}\naliased = styleValue','<box style={aliased}/>'),'mystery'],
  ['open string index style',app('styleValue: { [key: string]: number } = {gap:3}','<box style={styleValue}/>'),'index signatures are incompatible'],
  ['open record style',app('styleValue: Record<string, number> = {gap:3}','<box style={styleValue}/>'),'index signatures are incompatible'],
];

export const positives = [
  ['empty style',app('','<box style={{}}/>')],
  ['known field through memo',app('styleValue = {gap:3}','<box style={styleValue}/>')],
  ['known literal through alias',app('styleValue = {w:"fill"}\naliased = styleValue','<box style={aliased}/>')],
  ['optional style branch',app('source which := true\nchoice = which ? {gap:3} : undefined','<box style={choice}/>')],
  ['known union branches',app('source which := true\nchoice = which ? {gap:3} : {w:"hug"}','<box style={choice}/>')],
  ['known spread and override',app('bag = {w:"fill",gap:3}','<box style={{...bag,gap:4}}/>')],
];
