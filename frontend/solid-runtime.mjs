// A renderer and its event registry must come from the same package instance.
// Use resolved input paths, not just versions: two installs can be identical.
export function assertSolidRuntime(inputs, renderer) {
  const roots = new Map(['solid-js', '@solidjs/signals', '@solidjs/web', '@solidjs/universal'].map(name => [name, new Set()]));
  for (const input of inputs) {
    const match = input.replaceAll('\\', '/').match(/^(.*\bnode_modules\/(solid-js|@solidjs\/(?:signals|web|universal)))\//);
    if (match) roots.get(match[2]).add(match[1]);
  }
  for (const [name, paths] of roots) {
    const expected = name === 'solid-js' || name === '@solidjs/signals' || name === renderer ? 1 : 0;
    if (paths.size !== expected) throw Error(`Solid runtime: expected ${expected} copy of ${name}, found ${paths.size}: ${[...paths].join(', ')}`);
  }
}
