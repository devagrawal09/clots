import {readFileSync} from 'node:fs';
export const inputTypes = ['submit','button','radio','number','range','date','color','file','hidden','email'];
export const styles = ['"text"', '7', '[{w: 20}]'];
export const view = body => `export default component Demo() { <main>${body}</main> }`;
export const probes = {
  maxima: readFileSync(new URL('../rules/maxima.rx', import.meta.url), 'utf8'),
  types: view(inputTypes.map(type => `<input type="${type}" />`).join('\n')),
  nested: view('<button>Open<span><input /></span></button>'),
  details: view('<details><summary>More</summary><p>Visible</p></details>'),
  styles: view(styles.map(s => `<p style={${s}}>Label</p>`).join('\n')),
  empty: view('<p>before{null}after</p>'),
};
