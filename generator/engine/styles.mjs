const theme = ['bg', 'surface', 'border', 'text', 'muted', 'subtle', 'accent'];
const keys = [
  'w', 'h', 'gap', 'align', 'justify', 'pad', 'minW', 'minH', 'maxW', 'maxH', 'direction', 'scroll',
  'bg', 'hoverBg', 'pressedBg', 'border', 'borderWidth', 'radius', 'color', 'font', 'opacity',
  'left', 'top', 'right', 'bottom', 'r', 'g', 'b', 'a', 'size', 'face',
];
const constant = name => 'STYLE_' + name.replace(/[A-Z]/g, c => '_' + c).toUpperCase();

// Concatenate with styles.blood in the generated app's namespace. Reserve
// keys through the ordinary expression emitter, never a second key space.
export function stylePrelude(emit) {
  const fields = keys.map(name => `priv const ${constant(name)}: u64 = ${emit.key(name)}u64`);
  const palette = theme.flatMap((name, index) => [
    `    let c${index} = theme_record(mut h, ${index}i64)`,
    `    put(mut h, palette, ${emit.key(name)}u64, c${index})`,
  ]);
  const select = theme.map((name, index) => `        ${index} => palette.${name}`);
  return [
    ...fields,
    'priv fn theme_values(mut h: Heap) -> Value {',
    '    let palette = allocate(mut h, .Record)',
    ...palette,
    '    palette',
    '}',
    'priv fn theme_color(palette: ui.Theme, slot: i64) -> ui.Color {',
    '    match slot {',
    ...select,
    '        _ => { assert false; ui.Color.clear() }',
    '    }',
    '}',
  ].join('\n');
}

export function styleCode(port, emit, out, boxCode = 'ui.Box {}') {
  const value = emit.expr(port.e, port.env, out);
  const result = `native_style_${out.length}`;
  out.push(`let ${result} = native_style(mut app.heap, ${value}, ${boxCode})`);
  return result;
}
