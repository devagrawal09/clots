// Shared by the scripts here: read a component, generate its Blood, and build a Blood program.
import {execFileSync, spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {imageAssets} from './image-assets.mjs';

export const root = resolve(import.meta.dirname, '..');
export const read = file => readFileSync(file, 'utf8');
/** Blood v0.0.25. Its `std` and `pkg` are copied into each build. */
const BLOOD_COMMIT = '427981f4d5a53da52eaa1f70b75170bd23c2de46';

export function checkSetup({blood = true} = {}) {
  if (blood && (!process.env.BLOOD_SRC || !process.env.BLOOD_BIN)) throw Error('set BLOOD_SRC and BLOOD_BIN');
  if (!existsSync(join(root, 'frontend/upstream/ref'))) throw Error('run sh scripts/setup.sh first');
}

/** Read an .rx file (and what it imports) into a checked plan. */
export async function plan(entry) {
  const {readPlan} = await import('../frontend/reader/read.ts');
  return readPlan(resolve(entry), read);
}

export async function generate(entry, options={}) {
  const generator = await import('../generator/engine/generate.mjs');
  return generator.generate(await plan(entry),{...options, assets:imageAssets(entry)});
}

/** The author supplies only ordinary, typed Host methods. Blood checks the
 * exact signatures against the generated calls, including return types. */
export function writeHost(app, entry, hosts, {stream=false}={}) {
  if (!hosts.length) return;
  const source = join(dirname(resolve(entry)), 'host.blood');
  const code = existsSync(source) ? read(source) : '';
  // Discover the optional constructor, never an invocation or a comment.
  // Blood still checks the call, including visibility and result type.
  const tokens = code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"/gu, ' ');
  const open = !hosts.some(h => h.name === 'open') && /\bfn\s+Host\s*\.\s*open\b/u.test(tokens);
  const ordinaryOpen=/\bpub\s+fn\s+Host\s*\.\s*open\s*\(\s*\w+\s*:\s*Option\s*<\s*str\s*>\s*,?\s*\)\s*->\s*Host\b/u;
  const streamOpen=/\bpub\s+fn\s+Host\s*\.\s*open\s*\(\s*\w+\s*:\s*Option\s*<\s*str\s*>\s*,\s*\w+\s*:\s*HostLaunch\s*,?\s*\)\s*->\s*Host\b/u;
  if (open && !(stream?streamOpen:ordinaryOpen).test(tokens)) {
    throw Error(`${source}: expected pub fn Host.open(home: Option<str>${stream?", launch: HostLaunch":""}) -> Host`);
  }
  // Compare against the types chosen by the codecs. Names, whitespace,
  // capabilities and a trailing comma aren't part of the contract.
  const normalize = text => text.replace(/\b\w+\s*:/gu, ':').replace(/\s+/gu,'').replace(/,\)/gu,')');
  for (const {name, params, reply} of hosts) {
    const args = ['mut host: Host', ...params.map((type,i) => `arg${i+1}: ${type}`)];
    const signature = `pub fn Host.${name}(${args.join(', ')}) -> ${reply}`;
    const head = new RegExp(`\\bpub\\s+fn\\s+Host\\s*\\.\\s*${name}\\s*\\([^{}]*?(?=\\bneeds\\b|\\{|$)`, 'u').exec(tokens);
    if (!head || normalize(head[0]) !== normalize(signature)) throw Error(`${source}: expected ${signature}`);
  }
  writeFileSync(join(app, 'host.blood'), code);
  writeFileSync(join(app, 'open-host.blood'), `namespace clots_app
fn open_host(home: Option<str>${stream?", launch: HostLaunch":""}) -> Host needs { std.sys.Fs, std.sys.Clock } {
    ${open ? `Host.open(home${stream?', launch':''})` : 'Host {}'}
}
`);
}

/** Prepare a new Blood workspace in `out`: Blood's own packages plus the clots library. */
export function workspace(out) {
  mkdirSync(join(out, 'apps'), {recursive: true});
  const source = resolve(process.env.BLOOD_SRC);
  if (existsSync(join(source, '.git'))) {
    const tar = execFileSync('git', ['-C', source, 'archive', BLOOD_COMMIT, 'std', 'pkg'],
      {maxBuffer: 256 * 1024 * 1024});
    execFileSync('tar', ['-xf', '-', '-C', out], {input: tar});
  } else {
    // A plain export must already be from the pinned revision.
    for (const dir of ['std', 'pkg']) cpSync(join(source, dir), join(out, dir), {recursive: true});
  }
  cpSync(join(root, 'ui'), join(out, 'pkg/clots'), {recursive: true});
  writeFileSync(join(out, 'workspace.blood'), 'Workspace { members: ["std", "pkg/**", "apps/*"] }\n');
}

export const packageFile = (name, hosted = false) => `Package {
    name: "${name}"
    entry: "${name}.main"
    caps: [.Env, .Stdio${hosted ? ', .Process, .Scheduler, .Clock, .Fs' : ''}]
    deps: [Dep { name: "clots", allow_ffi: true }, Dep { name: "ui", allow_ffi: true },
        Dep { name: "ui.tokens" }, Dep { name: "ui.authority" }]
}
`;

/** Build the app in apps/NAME to `binary`. */
export function build(out, name, binary) {
  // Optional: CLOTS_BUILD_LOCK is a command to run the build through, for example to take turns.
  const lock = process.env.CLOTS_BUILD_LOCK;
  const command = [resolve(process.env.BLOOD_BIN), '--db', join(out, 'db'), 'build', `${name}.main`, '--release', '-o', binary];
  if (lock) command.unshift(lock);
  const {status} = spawnSync(command[0], command.slice(1), {cwd: out, stdio: 'inherit', env: {BLOOD_JOBS: '1', ...process.env}});
  if (status !== 0) throw Error(`Blood build of ${name} failed`);
}
