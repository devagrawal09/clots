import schema from './blood-words.json' with {type:'json'};
// Raw names denote the same host identifiers, not new, escaped ABI names.
// Keep fields raw even when ordinary: this also covers future lexer words.
// Request tags are already checked, upper-cased enum variants; escape only
// fixed words there to preserve familiar spellings in API documentation.
const words=new Set(Object.values(schema.classes).flat());
export function identifier(name,need,kind='field') {
  need(/^[A-Za-z_][A-Za-z_0-9]*$/.test(name) && name.length<=128,
    `unsupported Blood ${kind} identifier ${name}`);
  return kind==='field' || words.has(name)?`r#${name}`:name;
}
