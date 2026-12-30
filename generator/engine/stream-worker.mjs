import {readFileSync} from 'node:fs';
import {block,quote} from './expressions.mjs';

const src=name=>readFileSync(new URL(name,import.meta.url),'utf8').replace(/^namespace clots_app\n/,'');
const variant=name=>name[0].toUpperCase()+name.slice(1);
export const HOST_NETWORK_NEEDS=', std.sys.Net, std.sys.Poll, http.HostLookup';

// The ordinary mailbox is one serial implementation. Only the optional
// cross-worker readiness signal is compiled in for a stream-capable app.
export function mailboxSource({streamWorker=false,network=false}={}) {
  return src('mailbox.blood').split('\n').flatMap(line=>{
    if(line.startsWith('// @stream '))return streamWorker?[line.slice(11)]:[];
    if(line.startsWith('// @ordinary '))return streamWorker?[]:[line.slice(13)];
    return [line];
  }).join('\n').replaceAll('std.sys.Fs, std.sys.Clock }',`std.sys.Fs, std.sys.Clock${network?HOST_NETWORK_NEEDS:''} }`);
}

export function streamWorkerSource(streams,{network=false}={}) {
  const needs='clots.WindowWakeHost, std.sys.Fs, std.sys.Clock'+(network?HOST_NETWORK_NEEDS:'');
  const typed=streams.map(({name,item})=>{
    const v=variant(name);
    return `pub linear struct ${v}StreamSink { priv out:StreamOutput }
pub fn ${v}StreamSink.send(mut sink:${v}StreamSink,move item:${item})->bool needs {clots.WindowWakeHost} {
    sink.out.send(.${v}(.Item(move item)))
}`;
  });
  // A dispatch owns the original output. Move into exact typed sink, borrow
  // for the entire author call, emit terminal if current, release once.
  const dispatch=streams.map(({name,params})=>{
    const v=variant(name),args=params.map((_,i)=>'p'+i),pattern='.'+v+(args.length?'('+args.join(', ')+')':'');
    return `${pattern} => ${block([
      `let sink=${v}StreamSink {out:move out}`,
      `let result=produce_${name}(${['launch',...args,'mut sink','cancel'].join(', ')})`,
      `if !cancel.is_cancelled() { let _=sink.out.send(.${v}(match move result { .Ok(_)=>.End, .Err(error)=>.Failure(move error) })) }`,
      `let ${v}StreamSink {out:finished}=move sink`,
      'finished.release()'
    ])}`;
  });
  const run=`priv fn run_stream(launch:HostLaunch,move call:HostStreamCall,move out:StreamOutput,cancel:std.tasks.CancelSource)->() needs {${needs}} ${block([
    `match move call ${block([...dispatch,'.InvalidHostCall(_) => {out.release();assert false}'])}`
  ])}`;
  const fail=`priv fn stream_failure(method:str,message:str)->HostStreamReply ${block([
    `match method ${block([...streams.map(({name})=>`${quote(name)} => .${variant(name)}(.Failure(message.clone()))`),'_ => .InvalidHostCall(message.clone())'])}`
  ])}`;
  return [...typed,run,fail,src('stream-mailbox.blood')
    .replaceAll('std.sys.Fs, std.sys.Clock}',`std.sys.Fs, std.sys.Clock${network?HOST_NETWORK_NEEDS:''}}`)
    .replaceAll('std.sys.Fs,std.sys.Clock}',`std.sys.Fs,std.sys.Clock${network?HOST_NETWORK_NEEDS:''}}`)
    .replaceAll('std.sys.Fs,std.sys.Clock,std.sys.Process',`std.sys.Fs,std.sys.Clock${network?HOST_NETWORK_NEEDS:''},std.sys.Process`)].join('\n\n');
}
