// Authored RX expectations, not evaluations of JS/DOM or generated Blood.
// Values are explicit for both input vectors. A row may witness more than one
// admitted operation; IDs are invariant screen labels, not source lookup keys.
const row = (name, expression, before, after = before) => ({name,expression,expected:[before,after]});
export const rows = [
  row("string.trim","s.trim()","AbAB","xyX"),
  row("string.trimStart","s.trimStart()","AbAB ","xyX "),
  row("string.trimEnd","s.trimEnd()"," AbAB"," xyX"),
  row("string.toLowerCase","s.toLowerCase()"," abab "," xyx "),
  row("string.toUpperCase","s.toUpperCase()"," ABAB "," XYX "),
  row("string.includes","s.includes(\"Ab\",1)","true","false"),
  row("string.slice","s.slice(1,-1)","AbAB","xyX"),
  row("string.charAt","s.charAt(1)","A","x"),
  row("string.at","s.at(-2)","B","X"),
  row("string.startsWith","s.startsWith(\"Ab\",1)","true","false"),
  row("string.endsWith","s.endsWith(\"AB\",5)","true","false"),
  row("string.substring","s.substring(4,1)","AbA","xyX"),
  row("string.indexOf","s.indexOf(\"B\",1)","4","-1"),
  row("string.lastIndexOf","s.lastIndexOf(\"A\",4)","3","-1"),
  row("string.concat","s.concat(\"!\",\"?\")"," AbAB !?"," xyX !?"),
  row("string.length","s.length","6","5"),
  row("string.index","s[1]","A","x"),
  row("slice clamps","s.slice(-99,99)"," AbAB "," xyX "),
  row("slice inverted","s.slice(4,1)",""),
  row("charAt absent","s.charAt(99)",""),
  row("at absent","s.at(99)","undefined"),
  row("at negative outside","s.at(-99)","undefined"),
  row("text empty needle","s.indexOf(\"\",99)","6","5"),
  row("text search starting past","s.includes(\"A\",99)","false"),
  row("utf16 length","unicode.length","4"),
  row("utf16 reassemble","unicode.charAt(1)+unicode.charAt(2)","😀"),
  row("utf16 search","unicode.indexOf(\"Z\")","3"),
  row("unicode full case","sharp.toUpperCase()","STRASSE"),
  row("unicode trim","whitespace.trim()","x"),
  row("list.find","xs.find(item=>item>1)","2","4"),
  row("list.findIndex","xs.findIndex(item=>item>1)","0"),
  row("list.findLast","xs.findLast(item=>item>1)","2","4"),
  // Distinct first/last values; first and last of xs happen to be equal!
  row("findLast distinct","ys.findLast(item=>item>1)","3"),
  row("list.find absent","xs.find(item=>item>99)","undefined"),
  row("findIndex absent","xs.findIndex(item=>item>99)","-1"),
  row("findLast absent","xs.findLast(item=>item>99)","undefined"),
  row("list.filter","xs.filter(item=>item>1)","[2,3,2]","[4,4]"),
  row("list.map","xs.map((item,i,all)=>item+i+all.length)","[6,6,9,9]","[8,9,6,6]"),
  row("list.some","xs.some(item=>item<0)","false","true"),
  row("list.every","xs.every(item=>item>0)","true","false"),
  row("empty.some","empty.some(item=>item>0)","false"),
  row("empty.every","empty.every(item=>item>0)","true"),
  row("empty.find","empty.find(item=>item>0)","undefined"),
  row("list.slice","xs.slice(1,-1)","[1,3]","[4,0]"),
  row("list.slice outside","xs.slice(99,101)","[]"),
  row("list.toSorted","xs.toSorted((a,b)=>a-b)","[1,2,2,3]","[-1,0,4,4]"),
  row("list.toReversed","xs.toReversed()","[2,3,1,2]","[-1,0,4,4]"),
  row("list original","xs","[2,1,3,2]","[4,4,0,-1]"),
  row("list.includes","xs.includes(2,1)","true","false"),
  row("list.indexOf","xs.indexOf(2,1)","3","-1"),
  row("list.lastIndexOf","xs.lastIndexOf(2,2)","0","-1"),
  row("list negative start","xs.indexOf(2,-2)","3","-1"),
  row("list.at","xs.at(-1)","2","-1"),
  row("list.at absent","xs.at(99)","undefined"),
  row("list.join","xs.join(\" / \")","2 / 1 / 3 / 2","4 / 4 / 0 / -1"),
  row("empty.join","empty.join(\" / \")",""),
  row("list.length","xs.length","4"),
  row("list.index","xs[1]","1","4"),
  row("prelude.str","str(n)","2.5","-2.5"),
  row("prelude.len","len(xs)","4"),
  row("prelude.map","map(xs,(item,i,all)=>item+i+all.length)","[6,6,9,9]","[8,9,6,6]"),
  row("prelude.filter","filter(xs,(item,i,all)=>i<all.length-1 && item>1)","[2,3]","[4,4]"),
  row("prelude.indexOf","indexOf(xs,(item,i,all)=>i>0 && item==all[0])","3","1"),
  row("stable sorted ties","records.toSorted((a,b)=>a.score-b.score).map(item=>item.id).join(\",\")","b,a,c"),
  row("original records","records.map(item=>item.id).join(\",\")","a,b,c"),
  row("selected record identity","records.filter(item=>item.score==2)[0]==records[0]","true"),
  row("mapped identity","records.map(item=>item)[0]==records[0]","true"),
  row("fresh record identity","records.map(item=>({...item}))[0]==records[0]","false"),
  row("list result identity","xs.toReversed()==xs","false"),
  row("number.-","n-1","1.5","-3.5"),
  row("number.*","n*2","5","-5"),
  row("number./","n/2","1.25","-1.25"),
  row("number.%","n%2","0.5","-0.5"),
  row("number.negate","-n","-2.5","2.5"),
  row("division zero","str(1/0)","null"),
  row("zero division zero","str(0/0)","null"),
  row("NaN self equality","(0/0)==(0/0)","false"),
  row("list includes NaN","nanValues.includes(0/0)","true"),
  row("list indexOf NaN","nanValues.indexOf(0/0)","-1"),
  row("value.+","n+1","3.5","-1.5"),
  row("value.+ string","s+\"!\""," AbAB !"," xyX !"),
  row("value.==","n==2.5","true","false"),
  row("value.!=","n!=2.5","false","true"),
  row("value.<","n<0","false","true"),
  row("value.<=","n<=2.5","true"),
  row("value.>","n>0","true","false"),
  row("value.>=","n>=2.5","true","false"),
  row("value.&&","b && n>0","true","false"),
  row("value.||","b || n<0","true"),
  row("value.not","!b","false","true"),
  row("value.conditional","b?\"one\":\"two\"","one","two"),
  row("value.template","`count ${n}`","count 2.5","count -2.5"),
  row("optional.??","optText??\"none\"","none"," x "),
  row("optional.member","optRecord?.quantity","undefined","8"),
  row("optional.index","optList?.[0]","undefined","9"),
  row("optional.method","optText?.trim()","undefined","x"),
  row("coalesce zero","optZero??9","9","0"),
  row("coalesce false","optFlag??true","true","false"),
  row("record.field","record.quantity","2"),
  row("record.index","record[key]","2"),
  row("record.length field","record.length","7"),
  row("list.literal","[n,3]","[2.5,3]","[-2.5,3]"),
  row("list.spread","[...xs,9]","[2,1,3,2,9]","[4,4,0,-1,9]"),
  row("record.literal","{quantity:n}","{\"quantity\":2.5}","{\"quantity\":-2.5}"),
  row("record.spread","{...record,quantity:9}","{\"quantity\":9,\"length\":7}"),
  row("record shallow spread identity","({...outer}).child==outer.child","true"),
  row("list shallow spread identity","[...records][0]==records[0]","true"),
];

const setup = `source phase := false
s = phase ? " xyX " : " AbAB "
n = phase ? -2.5 : 2.5
b = !phase
xs = phase ? [4,4,0,-1] : [2,1,3,2]
source ys := [2,1,3,0]
source empty: number[] := []
source unicode := "A😀Z"
source sharp := "straße"
source whitespace := " x "
source nanValues := [0/0]
source records := [{id:"a",score:2},{id:"b",score:1},{id:"c",score:2}]
source record := {quantity:2,length:7}
source outer := {child:{quantity:2}}
source key: "quantity" := "quantity"
source optText: string | undefined := undefined
source optRecord: {quantity:number} | undefined := undefined
source optList: number[] | undefined := undefined
source optZero: number | undefined := undefined
source optFlag: boolean | undefined := undefined
action flip() {
 if (phase) {
   phase := false
   optText := undefined
   optRecord := undefined
   optList := undefined
   optZero := undefined
   optFlag := undefined
 } else {
   phase := true
   optText := " x "
   optRecord := {quantity:8}
   optList := [9]
   optZero := 0
   optFlag := false
 }
}`;

export function fixture({mutant=false}={}) {
  // Actual checked source and lowering differ, not a corrupted comparison.
  // The distinct findLast row must select 3, not the first matching 2.
  const view = rows.map((r,i) => {
    const expr = mutant && r.name==="findLast distinct" ? "ys.find(item=>item>1)" : r.expression;
    return `<text value={${JSON.stringify(i+":"+r.name+"=")}+str(${expr})}/>`;
  }).join("\n");
  return `export default component App(){\n${setup}\n<box><button label="Flip inputs" onActivate={()=>{flip()}}/>\n${view}\n</box>\n}\n`;
}
