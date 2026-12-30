// The native view contract. One operation per native primitive; there is no
// HTML tag table, DOM event object, or inferred accessibility relationship.
type ElementSpec = {
  kind: 'Col' | 'Text' | 'Button' | 'Field' | 'Check' | 'DragHandle' | 'DropTarget';
  role: 'Group' | 'Label' | 'Button' | 'TextField' | 'Switch';
  attrs: Record<string, string>;
  required: readonly string[];
  children?: true;
};
const style = {style: 'unknown'};
const control = {...style, disabled: 'boolean', label: 'string'};
export const elements = new Map<string, ElementSpec>(Object.entries({
  box: {kind:'Col', role:'Group', attrs:{...style, disabled:'boolean', label:'string'}, required:[], children:true},
  text: {kind:'Text', role:'Label', attrs:{...style, value:'string'}, required:['value']},
  button: {kind:'Button', role:'Button', attrs:{...control, onActivate:'() => void'}, required:['label','onActivate']},
  field: {kind:'Field', role:'TextField', attrs:{...control, value:'string', multiline:'boolean', onEdit:'(value: string) => void'}, required:['label','value','onEdit']},
  toggle: {kind:'Check', role:'Switch', attrs:{...control, checked:'boolean', onToggle:'(checked: boolean) => void'}, required:['label','checked','onToggle']},
  dragHandle: {kind:'DragHandle', role:'Label', attrs:{...control, payload:'string'}, required:['label','payload']},
  dropTarget: {kind:'DropTarget', role:'Label', attrs:{...control, onDrop:'(payload: string) => void'}, required:['label','onDrop']},
} satisfies Record<string, ElementSpec>));

// RX's upstream TSX projection is a checking representation only. Its JSX
// vocabulary and View type are supplied here, not by a browser framework.
export const nativeJSX = `
declare namespace JSX {
  interface Element { readonly __clotsView: unique symbol }
  interface ElementChildrenAttribute { children: {} }
  type Children = Element | null | undefined | readonly Children[];
  interface IntrinsicElements {
    ${[...elements].map(([tag, spec]) => `${tag}: { ${Object.entries(spec.attrs)
      .map(([name,type]) => `${name}${spec.required.includes(name) ? '' : '?'}: ${type}`).join('; ')}
      ${spec.children ? '; children?: Children' : ''} };`).join('\n')}
  }
}
`;
