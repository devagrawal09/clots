import {readFileSync} from 'node:fs';
export const inputTypes = ['submit','button','radio','number','range','date','color','file','hidden','email'];
export const styles = ['"text"', '7', '[{w: 20}]'];
export const view = body => `export default component Demo() { <main>${body}</main> }`;
export const probes = {
  buttonLoop: view('<button>{for digit in [1, 2] { <span>{digit}</span> }}</button>'),
  buttonIf: view('<button>{if true { <span>Read</span> } else { <span>Edit</span> }}</button>'),
  buttonChild: `component Caption() { <span>Choose</span> }
${view('<button><Caption /></button>')}`,
  mixedText: `export default component Mixture() {
    source ready := true
    <main><p>Start{null}/{undefined}/{ready ? "On" : null}</p></main>
  }`,
  maxima: readFileSync(new URL('../rules/maxima.rx', import.meta.url), 'utf8'),
  types: view(inputTypes.map(type => `<input type="${type}" />`).join('\n')),
  nested: view('<button>Open<span><input /></span></button>'),
  details: view('<details><summary>More</summary><p>Visible</p></details>'),
  styles: view(styles.map(s => `<p style={${s}}>Label</p>`).join('\n')),
  empty: view('<p>before{null}after</p>'),
};
