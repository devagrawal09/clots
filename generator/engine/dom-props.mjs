import {createRequire, SourceMap} from 'node:module';
import {compileModules} from '../../frontend/tsx/rx/compiler.ts';
import {webViews} from '../../frontend/web-views.mjs';
import {need} from './expressions.mjs';

const frontend = createRequire(new URL('../../frontend/package.json', import.meta.url));
const ignored = a => a.name === 'ref' || a.name === 'style' || /^on[A-Z:]/.test(a.name);

function visit(ts, node, f) {
  f(node);
  ts.forEachChild(node, child => visit(ts, child, f));
}

// This is metadata only: the authored expressions execute in Blood. Static
// marker attributes identify RX nodes in the JSX; they do not participate in
// binding effects. The Solid compiler's own source map identifies which
// original attributes it actually grouped in each DOM binding effect.
export function domPropPlan(plan) {
  const tags = [], attributes = new Set();
  let needed = false;
  function mark(node) {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(mark);
    const out = Object.fromEntries(Object.entries(node).map(([k,v]) => [k,mark(v)]));
    if (node.k === 'el' && /^[a-z]/.test(node.tag)) {
      const id = tags.push(node);
      out.attrs.push(marker(id));
      for (const a of node.attrs) attributes.add(a.name);
      const checked = node.attrs.find(a => a.name === 'checked');
      const value = node.attrs.find(a => a.name === 'value');
      if ((node.tag === 'textarea' || node.tag === 'input') &&
        (checked && checked.e.k !== 'lit' || value && value.e.k !== 'lit' && !node.attrs.some(a => a.name === 'onInput'))) needed = true;
    }
    return out;
  }
  const marker = id => ({name:'', e:{k:'lit',v:String(id)}});
  const programs = new Map([...plan.modules].map(([path,p]) => [path,mark(p)]));
  const groups = new Map(), placed = new Set();
  if (!needed) return {groups,placed};
  let name = 'data-clots-form-probe';
  while (attributes.has(name)) name += '-x';
  function nameMarkers(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const child of node) nameMarkers(child); return; }
    if (node.k === 'el' && /^[a-z]/.test(node.tag)) node.attrs.at(-1).name = name;
    for (const child of Object.values(node)) nameMarkers(child);
  }
  for (const p of programs.values()) nameMarkers(p);
  const {transform} = frontend('@solidjs/compiler');
  const ts = frontend('typescript');
  const {files} = compileModules(webViews({entry:plan.entry, programs, order:[...programs.keys()], diags:[]}));
  let id = 0;
  for (const [file, jsx] of files) {
    const filename = file.replace(/\.mjs$/, '.jsx');
    const original = ts.createSourceFile(filename, jsx, ts.ScriptTarget.ESNext, true);
    const spans = [];
    visit(ts, original, node => {
      if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) return;
      const attrs = node.attributes.properties.filter(ts.isJsxAttribute);
      const mark = attrs.find(a => a.name.getText(original) === name);
      if (!mark) return;
      const entry = tags[Number(mark.initializer.expression.text)-1];
      for (const attr of attrs) {
        const source = entry.attrs.find(a => a.name === attr.name.getText(original));
        if (source && !ignored(source)) spans.push({start:attr.getStart(original), end:attr.end, source});
      }
    });
    if (!spans.length) continue;
    spans.sort((a,b) => a.start-b.start);
    let output;
    try {
      output = transform(jsx,{filename, generate:'dom', moduleName:'@solidjs/web', sourceMap:true});
    } catch (error) {
      need(false, `DOM prop template in ${file}: ${error.message}`);
    }
    need(output.map, `DOM prop source map in ${file}`);
    const map = new SourceMap(JSON.parse(output.map));
    const lowered = ts.createSourceFile(file, output.code, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS);
    const effects = new Set(), templates = new Set();
    const lineStarts = original.getLineStarts();
    function sourceAt(node) {
      const {line, character} = lowered.getLineAndCharacterOfPosition(node.getStart(lowered));
      const m = map.findEntry(line,character);
      // An unmapped generated node must not be assigned to a preceding prop.
      if (line !== m.generatedLine || character !== m.generatedColumn || m.originalLine == null) return;
      const offset = lineStarts[m.originalLine] + m.originalColumn;
      let lo = 0, hi = spans.length;
      while (lo < hi) {
        const mid = (lo+hi) >>> 1;
        if (spans[mid].start <= offset) lo = mid+1;
        else hi = mid;
      }
      const span = spans[lo-1];
      if (offset < span?.end) return span.source;
    }
    for (const stmt of lowered.statements) {
      if (!ts.isImportDeclaration(stmt) || stmt.moduleSpecifier.text !== '@solidjs/web') continue;
      const bindings = stmt.importClause?.namedBindings;
      if (!bindings || !ts.isNamedImports(bindings)) continue;
      for (const binding of bindings.elements) {
        const imported = (binding.propertyName ?? binding.name).text;
        if (imported === 'effect') effects.add(binding.name.text);
        if (imported === 'template') templates.add(binding.name.text);
      }
    }
    visit(ts, lowered, node => {
      const source = sourceAt(node);
      if (source) placed.add(source);
      if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return;
      if (templates.has(node.expression.text)) {
        // Solid can fold an authored value expression into the static HTML
        // template instead of leaving a source-mapped property assignment.
        const html = node.arguments[0];
        if (html && (ts.isNoSubstitutionTemplateLiteral(html) || ts.isStringLiteral(html))) {
          for (const tag of html.text.matchAll(/<(input|textarea)\b((?:[^"'<>]|"[^"]*"|'[^']*')*)>/gi)) {
            const attrs = new Map([...tag[2].matchAll(/([^\s=]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s]+)))?/g)]
              .map(([,key,dq,sq,bare]) => [key,dq ?? sq ?? bare ?? '']));
            const original = tags[Number(attrs.get(name))-1];
            if (!original) continue;
            const value = original.attrs.find(a => a.name === 'value');
            const content = html.text[tag.index+tag[0].length];
            if (value && (attrs.has('value') || tag[1] === 'textarea' && content && content !== '<')) placed.add(value);
          }
        }
      }
      if (!effects.has(node.expression.text)) return;
      const group = ++id;
      for (const arg of node.arguments.slice(0,2)) visit(ts, arg, part => {
        const attr = sourceAt(part);
        if (!attr) return;
        need(!groups.has(attr) || groups.get(attr) === group, `DOM prop ${attr.name} in multiple effects in ${file}`);
        groups.set(attr,group);
      });
    });
  }
  return {groups,placed};
}
