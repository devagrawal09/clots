import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {generate,packageFile,writeHost} from './blood.mjs';

const title=name=>name[0].toUpperCase()+name.slice(1);
const normalize=text=>text.replace(/\b\w+\s*:/gu,':').replace(/\s+/gu,'').replace(/,\)/gu,')');

export async function generateStreamApp(entry,{network=false}={}) {
  const generated=await generate(entry,{streamWorker:true,network});
  if(!generated.streams?.length)throw Error('standing stream worker requires a checked stream declaration');
  return generated;
}
export function writeStreamHost(app,entry,{hosts,streams}) {
  const source=join(dirname(resolve(entry)),'host.blood');
  const code=readFileSync(source,'utf8');
  const tokens=code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"/gu,' ');
  for(const {name,params} of streams) {
    const args=['launch: HostLaunch',...params.map((type,i)=>`arg${i+1}: ${type}`),`mut out: ${title(name)}StreamSink`,'cancel: std.tasks.CancelSource'];
    const signature=`pub fn produce_${name}(${args.join(', ')}) -> Result<(), str>`;
    const head=new RegExp(`\\bpub\\s+fn\\s+produce_${name}\\s*\\([^{}]*?(?=\\bneeds\\b|\\{|$)`,'u').exec(tokens);
    if(!head || normalize(head[0])!==normalize(signature))throw Error(`${source}: expected ${signature}`);
  }
  if(hosts.length)writeHost(app,entry,hosts,{stream:true});
  else {
    // hostPrelude already emits empty Host for stream-only plans.
    if(/\bstruct\s+Host\b/u.test(tokens))throw Error('stream-only host source must not redeclare generated Host');
    writeFileSync(join(app,'host.blood'),code);
    writeFileSync(join(app,'open-host.blood'),'namespace clots_app\nfn open_host(home: Option<str>, launch: HostLaunch) -> Host { Host {} }\n');
  }
}
export function streamPackageFile({network=false}={}) {
  const raw=packageFile('clots_app',true);
  return network?raw.replace('.Scheduler, .Clock, .Fs','.Scheduler, .Clock, .Fs, .Net, .Random').replace('deps: [','deps: [Dep { name: "http", caps: [.Net, .Clock, .Scheduler, .Fs, .Process, .Random] }, '):raw;
}
export function streamMain({network=false}={}) {
  return `namespace clots_app
pub fn main() -> u8 fails { std.sys.IoError } {
    provide { std.sys.SystemEnv, std.sys.SystemStdio, std.sys.SystemProcess, std.sys.Threads.Live,
        std.sys.SystemFs, std.sys.Clock.Live,${network?' std.sys.Net.Live, std.sys.Poll.Live, http.LiteralLookup,':''}
        ui.WindowHost, clots.AppearanceHost, clots.WindowWakeHost } {
        let launch=capture_launch()
        let pool=start_pool(launch)?
        let (links,thread)=try {start_mailbox(launch,.Some(pool_ready(pool)))?} catch {err=>{drain_pool(pool);fail err}}
        defer {drain_stream_runtime(pool,links,move thread)}
        clots.run_window(StreamWindow {app:App.new(),links,pool},app_catalog())?
    }
}
`;
}
