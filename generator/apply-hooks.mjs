// These anchors are complete compiler-owned source lines, not arbitrary text
// in an emitted program. Authored strings are emitted as quoted values on
// one line (the shared compiler escapes newlines, quotes and interpolation).
// Do not search newly inserted fragments, or use JS replacement-string
// syntax: emitted code may contain authored "$&", "$'" or "$$".
export function applyHooks(code, edits, need) {
  const haystack=`\n${code}\n`;
  const splices=[];
  for(const [before,after,count=1] of edits) {
    const needle=`\n${before}\n`;
    let found=0;
    let at=haystack.indexOf(needle);
    while(at!==-1) {
      splices.push({at, end:at+before.length, after});
      found++;
      at=haystack.indexOf(needle,at+needle.length-1);
    }
    need(found===count,`expected ${count} apply hook(s), found ${found}: ${before}`);
  }
  let limit=code.length;
  for(const {at,end,after} of splices.sort((a,b)=>b.at-a.at)) {
    need(end<=limit,'overlapping apply hooks');
    code=code.slice(0,at)+after+code.slice(end);
    limit=at;
  }
  return code;
}
