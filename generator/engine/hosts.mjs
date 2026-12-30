import {block, quote} from './expressions.mjs';
import {HOST_NETWORK_NEEDS} from './stream-worker.mjs';

const title = name => name[0].toUpperCase() + name.slice(1);
const fail = detail => { throw new Error(`clots: host ABI ${detail}`); };
const invalid = 'InvalidHostCall';
const reserved = new Set([
  'as', 'assert', 'break', 'catch', 'const', 'continue', 'defer', 'else', 'enum',
  'fail', 'fails', 'false', 'fn', 'for', 'if', 'impl', 'in', 'is', 'layer', 'let',
  'match', 'move', 'mut', 'namespace', 'needs', 'priv', 'provide', 'pub', 'return',
  'self', 'Self', 'service', 'struct', 'test', 'trait', 'true', 'try', 'type', 'while',
]);
const ident = s => /^[A-Za-z_][A-Za-z_0-9]*$/.test(s) && !reserved.has(s) && s !== '_';
const hex = s => [...s].map(c => c.codePointAt(0).toString(16)).join('_');
const fieldName = key => ident(key) && !key.startsWith('wire_field_') ? key : `wire_field_${hex(key) || 'empty'}`;

// Region bindings and Request.method still use the original .d.rx export
// name. Reimports of that declaration share one ABI operation.
function operations(plan) {
  const ops = new Map();
  const variants = new Set([invalid]);
  for (const [d, bindings] of plan.hosts ?? []) {
    for (const [alias, type] of bindings) {
      const name = d.names.find(n => n.alias === alias)?.name;
      if (!name || !ident(name)) fail(`unsupported method name ${name ?? alias}`);
      if (type.kind !== 'fn') fail(`expected function signature for ${name}`);
      const source = d.declared ?? d.from;
      if (ops.has(name)) {
        if (ops.get(name).source !== source) fail(`ambiguous method ${name}: ${ops.get(name).source} and ${source}`);
        continue;
      }
      const variant = title(name);
      if (variants.has(variant)) fail(`duplicate method variant ${variant} (${name})`);
      variants.add(variant);
      ops.set(name, {name, variant, source, type});
    }
  }
  return [...ops.values()].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

// Serializable values have no arena references on the native side. A record
// is named from its method + position: e.g. LoadNotesResultItem; within a
// record append its field name, in an Option append Some, in a Vec append Item.
function codecs(emit) {
  const types = [];
  const funcs = [];
  const names = new Set();
  let serial = 0;
  const scalars = new Map();
  function make(t, prefix, input) {
    const id = ++serial;
    const helper = `host_${input ? 'decode' : 'encode'}_${id}`;
    let blood;
    let lines;
    let owned = false;
    const primitive = { number: 'f64', boolean: 'bool', string: 'str', void: '()' };
    if (Object.hasOwn(primitive, t.kind)) {
      const known = scalars.get(`${t.kind}/${input}`);
      if (known) return known;
      blood = primitive[t.kind];
      owned = t.kind === 'string';
      const decode = {
        number: ['assert v.tag is .Number', 'v.d'],
        boolean: ['assert v.tag is .Flag', 'v.n != 0'],
        string: ['assert v.tag is .String', 'h.objects[v.ref_id].string.clone()'],
        void: ['assert v.tag is .Missing', '()'],
      };
      const encode = { number: 'number(v)', boolean: 'flag(v)', string: 'string_value(mut h, v)', void: 'Value {}' };
      lines = input ? decode[t.kind] : [encode[t.kind]];
      scalars.set(`${t.kind}/${input}`, {blood, helper, owned});
    } else if (t.kind === 'record') {
      blood = prefix;
      for (let suffix = 2; names.has(blood); suffix++) blood = `${prefix}_${suffix}`;
      names.add(blood);
      owned = true;
      const fields = Object.entries(t.fields).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
        .map(([key, type], i) => {
          const field = fieldName(key);
          return {field, id: emit.key(key), x: `f${i}`, ...make(type, blood + title(field), input)};
        });
      types.push(`pub struct ${blood} ${block(fields.map(f => `pub ${f.field}: ${f.blood}`))}`);
      lines = input ? [
        'assert v.tag is .Record',
        ...fields.flatMap(f => [
          `let ${f.x}_value = host_member(mut h, v, ${f.id}u64)`,
          `let ${f.x} = ${f.helper}(mut h, ${f.x}_value)`,
        ]),
        `${blood} { ${fields.map(f => `${f.field}: ${argument(f, f.x)}`).join(', ')} }`,
      ] : [
        'let out = allocate(mut h, .Record)',
        ...fields.flatMap(f => [
          `let ${f.x} = ${f.helper}(mut h, v.${f.field})`,
          `put(mut h, out, ${f.id}u64, ${f.x})`,
        ]),
        'out',
      ];
    } else if (t.kind === 'array') {
      const item = make(t.item, `${prefix}Item`, input);
      blood = `Vec<${item.blood}>`;
      owned = true;
      lines = input ? [
        'assert v.tag is .List',
        `let out: ${blood} = []`,
        `for i in 0..size(h, v) ${block([
          'let item = fetch(mut h, offset(v, i), false)',
          `out.push(${item.helper}(mut h, item))`,
        ])}`,
        'move out',
      ] : [
        'let out = allocate(mut h, .List)',
        `for item in v ${block([
          `let next = ${item.helper}(mut h, item)`,
          'put(mut h, out, 0, next)',
        ])}`,
        'out',
      ];
    } else if (t.kind === 'optional') {
      const item = make(t.item, `${prefix}Some`, input);
      blood = `Option<${item.blood}>`;
      owned = true;
      lines = input ? [
        'if v.tag is .Missing || v.tag is .Null { return .None }',
        `.Some(${item.helper}(mut h, v))`,
      ] : [
        `match v { .None => Value {}, .Some(item) => ${item.helper}(mut h, item) }`,
      ];
    } else {
      fail(`unsupported ${t.kind} at ${prefix}`);
    }
    funcs.push(input
      ? `priv fn ${helper}(mut h: Heap, v: Value) -> ${blood} ${block(lines)}`
      : `priv fn ${helper}(mut h: Heap, v: ${blood}) -> Value ${block(lines)}`);
    return {blood, helper, owned};
  }
  return {make, types, funcs};
}

const argument = (type, value) => type.owned ? `move ${value}` : value;

export function hostPrelude(plan, emit, {network=false}={}) {
  const {make, types, funcs} = codecs(emit);
  const all = operations(plan).map(({name, variant, type}) => {
    const params = type.params.map((t, i) => make(t, `${variant}Arg${i + 1}`, true));
    const result = make(type.result, `${variant}${type.mode === "stream" ? "StreamItem" : "Result"}`, false);
    const reply = `Result<${result.blood}, str>`;
    const args = params.map((_, i) => `a${i}`);
    const call = params.length ? `${variant}(${params.map(p => p.blood).join(', ')})` : variant;
    const pattern = params.length ? `.${variant}(${args.join(', ')})` : `.${variant}`;
    return {name, variant, mode:type.mode, params, result, reply, args, call, pattern};
  });
  const methods = all.filter(m => m.mode !== "stream");
  const streams = all.filter(m => m.mode === "stream");
  const declarations = [
    ...(!methods.length ? ['pub struct Host {}'] : []),
    ...types,
    `pub enum HostCall ${block([...methods.map(m => m.call), `${invalid}(str)`])}`,
    `pub enum HostReply ${block([...methods.map(m => `${m.variant}(${m.reply})`), `${invalid}(str)`])}`,
    ...(funcs.length ? [`priv fn host_member(mut h: Heap, v: Value, key: u64) -> Value ${block([
      'let at = member(h, v, key)',
      'fetch(mut h, at, false)',
    ])}`] : []),
    ...funcs,
  ];
  const toCall = methods.map(m => `${quote(m.name)} => ${block([
    `if req.args.len() != ${m.params.length}u64 { return .${invalid}(${quote(`${m.name}: wrong number of arguments`)}) }`,
    ...m.params.map((p, i) => `let ${m.args[i]} = ${p.helper}(mut h, req.args[${i}u64])`),
    m.params.length ? `.${m.variant}(${m.params.map((p, i) => argument(p, m.args[i])).join(', ')})` : `.${m.variant}`,
  ])}`);
  const dispatch = methods.map(m => `${m.pattern} => ${block([
    `let answer: ${m.reply} = Host.${m.name}(mut host${m.args.length ? ', ' + m.args.join(', ') : ''})`,
    `.${m.variant}(move answer)`,
  ])}`);
  const fromReply = methods.map(m => `.${m.variant}(answer) => match move answer ${block([
    `.Ok(result) => (true, ${m.result.helper}(mut h, result))`,
    '.Err(error) => (false, string_value(mut h, error))',
  ])}`);
  const hosts = methods.map(({name, params, reply}) => ({name, params:params.map(p => p.blood), reply}));
  const streamCode = streams.length ? [
    `pub enum HostStreamCall ${block([...streams.map(m=>m.call), `${invalid}(str)`])}`,
    "pub enum StreamPacket<T> { Item(T), End, Failure(str) }",
    `pub enum HostStreamReply ${block([...streams.map(m=>`${m.variant}(StreamPacket<${m.result.blood}>)`), `${invalid}(str)`])}`,
    `priv fn to_stream_call(mut h: Heap, stream: Stream) -> HostStreamCall ${block([
      `match stream.method ${block([...streams.map(m=>`${quote(m.name)} => ${block([
        `if stream.args.len() != ${m.params.length}u64 { return .${invalid}(${quote(`${m.name}: wrong number of arguments`)}) }`,
        ...m.params.map((p,i)=>`let ${m.args[i]} = ${p.helper}(mut h, stream.args[${i}u64])`),
        m.params.length ? `.${m.variant}(${m.params.map((p,i)=>argument(p,m.args[i])).join(', ')})` : `.${m.variant}`
      ])}`), `_ => .${invalid}("unknown stream method")`])}`
    ])}`,
    `priv fn stream_reply_method(reply: HostStreamReply) -> str ${block([
      `match reply ${block([...streams.map(m=>`.${m.variant}(_) => ${quote(m.name)}`), `.${invalid}(_) => ""`])}`
    ])}`,
    `priv fn from_stream_reply(mut h: Heap, move reply: HostStreamReply) -> StreamLanding ${block([
      `match move reply ${block([...streams.map(m=>`.${m.variant}(packet) => match move packet ${block([
        `.Item(item) => .Item(${m.result.helper}(mut h, item))`,
        ".End => .End",
        ".Failure(error) => .Failure(string_value(mut h, error))"
      ])}`), `.${invalid}(error) => .Failure(string_value(mut h,error))`])}`
    ])}`,
  ].join("\n\n") : "";
  const code = [...declarations,
    `priv fn to_call(mut h: Heap, req: Request) -> HostCall ${block([
      `match req.method ${block([...toCall, `_ => .${invalid}("unknown host method \${req.method}")`])}`,
    ])}`,
    `pub fn run_host(mut host: Host, move call: HostCall) -> HostReply needs { std.sys.Fs, std.sys.Clock${network?HOST_NETWORK_NEEDS:""} } ${block([
      `match move call ${block([...dispatch, `.${invalid}(error) => .${invalid}(move error)`])}`,
    ])}`,
    `priv fn host_failure(method: str, message: str) -> HostReply ${block([
      `match method ${block([...methods.map(m => `${quote(m.name)} => .${m.variant}(.Err(message.clone()))`), `_ => .${invalid}(message.clone())`])}`,
    ])}`,
    `priv fn reply_method(reply: HostReply) -> str ${block([
      `match reply ${block([...methods.map(m => `.${m.variant}(_) => ${quote(m.name)}`), `.${invalid}(_) => ""`])}`,
    ])}`,
    `priv fn from_reply(mut h: Heap, move reply: HostReply) -> (bool, Value) ${block([
      `match move reply ${block([...fromReply, `.${invalid}(error) => (false, string_value(mut h, error))`])}`,
    ])}`,
  ].join('\n\n');
  return {hosts, streams:streams.map(({name,params,result})=>({name,params:params.map(p=>p.blood),item:result.blood})),
    code: streamCode ? code + "\n\n" + streamCode : code};
}
