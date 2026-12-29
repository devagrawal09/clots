import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const MAX = Number.MAX_SAFE_INTEGER;
const INITIAL = {
  version:2,
  folders:[{id:1,name:'Inbox'},{id:5,name:'Archive'}],
  notes:[
    {id:9,folderId:5,title:'A',body:'é\n',pinned:false,updated:2},
    {id:3,folderId:1,title:'B',body:'',pinned:true,updated:6}
  ],
  nextFolderId:8,nextNoteId:12,clock:10,
};
const clone = structuredClone;
const publicBook = state => ({folders:clone(state.folders),notes:clone(state.notes)});
const result = (ok, value) => [ok,value];
const accepted = v => result(true,v);
const rejected = v => result(false,v);

// Independent reference is a small immutable domain reducer over data and
// operation names. No Fs, generated code, production parser or host invocation.
function spec(previous, op) {
  const [kind,...args] = op;
  const state = clone(previous);
  const [id,title,body] = args;
  const same = value => [previous,accepted(value)];
  const refuse = message => [previous,rejected(message)];
  const note = state.notes.find(n => n.id === id);
  switch(kind) {
    case 'load': return same(publicBook(previous));
    case 'folder': {
      const name = id.trim();
      if (!name) return refuse('A folder needs a name.');
      if (state.nextFolderId > MAX) return refuse('The folder counter is exhausted.');
      const folder = {id:state.nextFolderId++,name};
      state.folders.push(folder);
      return [state,accepted(folder)];
    }
    case 'create': {
      if (!state.folders.some(f => f.id === id)) return refuse('That folder does not exist.');
      if (state.nextNoteId > MAX || state.clock === MAX) return refuse('The note counter is exhausted.');
      const added={id:state.nextNoteId++,folderId:id,title:'',body:'',pinned:false,updated:++state.clock};
      state.notes.push(added);
      return [state,accepted(added)];
    }
    case 'save':
    case 'pin':
    case 'unpin':
    case 'delete': {
      if (!note) return refuse('That note does not exist.');
      if (kind === 'save') {
        if (state.clock === MAX) return refuse('The note update counter is exhausted.');
        const updated = ++state.clock;
        state.notes = state.notes.map(n => n.id === id ? {...n,title,body,updated} : n);
        return [state,accepted(updated)];
      }
      state.notes = kind === 'delete' ? state.notes.filter(n=>n.id !== id)
        : state.notes.map(n=>n.id === id ? {...n,pinned:kind === 'pin'} : n);
      return [state,accepted(null)];
    }
    default: throw Error('unknown model operation '+kind);
  }
}

function compare(actual, expected, context) {
  assert.deepEqual(actual.slice(1),expected,context);
}

// Fixed exhaustive domain, not randomized selection: three indexed operations
// from this alphabet, with all ordered pairs and a deterministic third choice
// used in a compact mixed sequence family. Each step has a known expectation even for absent IDs.
// Test-generated dynamic IDs use only reference state, never actual replies.
const alphabet = [
  s=>['create',1],
  s=>['save',s.notes.at(-1)?.id ?? 999,'new 🦊','a\nβ'],
  s=>['pin',s.notes[0]?.id ?? 999],
  s=>['unpin',s.notes[0]?.id ?? 999],
  s=>['delete',s.notes.at(-1)?.id ?? 999],
  s=>['folder',' Work '],
  s=>['create',999],
  s=>['load'],
];
function makeSequence(index) {
  // 8 * 8 ordered pairs (position 1/2), with fixed lifecycle spine and
  // indexed position 3. This is pair-complete, not all length-3 combinations.
  const first=index>>>3,second=index&7,third=(first+second)%8;
  const fixed = [
    s=>['folder','  Lab  '],
    s=>['create',s.nextFolderId-1],
    s=>['save',s.nextNoteId-1,'draft','line\n'],
    alphabet[first],alphabet[second],
    s=>['pin',s.nextNoteId-1],
    alphabet[third],
    s=>['save',s.nextNoteId-1,'draft','line\n'], // same value when still live
    s=>['delete',s.nextNoteId-1],
    s=>['save',s.nextNoteId-1,'stale','must not resurrect'],
    s=>['create',1],
    s=>['folder','   '],
    s=>['load'],
  ];
  let state=clone(INITIAL);
  return fixed.map(make=>{
    const op=make(state);
    const [next,expect]=spec(state,op);
    state=next;
    return {op,expect,state:clone(state)};
  });
}

const bytes = book => Buffer.from(JSON.stringify(book,null,2)+'\n\n');
function malformedCases() {
  const each = [];
  const add=(name,change,msg)=> {
    const b=clone(INITIAL);
    change(b);
    each.push({name,buf:bytes(b),msg});
  };
  const schema='The notes file is damaged.';
  const counters='The notebook contains invalid counters.';
  const folder='The notebook contains invalid folders.';
  const notes='The notebook contains invalid notes.';
  add('unknown root property',b=>{b.extra=0},schema);
  add('unknown folder property',b=>{b.folders[0].extra=0},schema);
  add('unknown note property',b=>{b.notes[0].extra=0},schema);
  add('absent mandatory note property',b=>{delete b.notes[0].body},schema);
  add('wrong note boolean type',b=>{b.notes[0].pinned='false'},schema);
  add('wrong root list type',b=>{b.notes={}},schema);
  add('unknown version',b=>{b.version=99},'Unsupported notes file version.');
  add('zero next note counter',b=>{b.nextNoteId=0},counters);
  add('zero next folder counter',b=>{b.nextFolderId=0},counters);
  add('clock beyond safe maximum',b=>{b.clock=MAX+1},counters);
  add('next note beyond allowed sentinel',b=>{b.nextNoteId=MAX+3},counters);
  add('next folder beyond allowed sentinel',b=>{b.nextFolderId=MAX+3},counters);
  add('duplicate folder id',b=>{b.folders.push({...b.folders[1]})},folder);
  add('folder zero id',b=>{b.folders[1].id=0},folder);
  add('folder at next id',b=>{b.folders[1].id=b.nextFolderId},folder);
  add('blank folder name',b=>{b.folders[1].name='   '},folder);
  add('missing Inbox',b=>{b.folders=b.folders.filter(f=>f.id!==1)},'The notebook is missing its Inbox folder.');
  add('duplicate note id',b=>{b.notes.push({...b.notes[0]})},notes);
  add('note zero id',b=>{b.notes[0].id=0},notes);
  add('note at next id',b=>{b.notes[0].id=b.nextNoteId},notes);
  add('dangling folder reference',b=>{b.notes[0].folderId=99},notes);
  add('note updated after clock',b=>{b.notes[0].updated=b.clock+1},notes);
  // Negative, fractional and exponent form are parser-level questions; only
  // explicit invalid u64 integer examples here, not assumed lexical policy.
  add('negative integer id',b=>{b.notes[0].id=-1},schema);
  each.push({name:'malformed JSON syntax',buf:Buffer.from('{"version":2, "notes":[\n'),msg:schema});
  return each;
}

// Reuse the actual native-disk shell, one prebuilt binary. maxPairs can limit
// smoke execution explicitly; report achieved pair coverage, never silently pass
// less than 64 in the full case.
export function checkNotebookModel({verify,tempHome,stageBook,fileOf,request},maxPairs=64) {
  assert.ok(Number.isInteger(maxPairs)&&maxPairs>=1&&maxPairs<=64);
  verify(`independent Notes operation model: ${maxPairs}/64 ordered pairs across same process and restart schedules`,()=>{
    for(let i=0;i<maxPairs;i++) {
      const steps=makeSequence(i);
      for(const schedule of ['one-session','restart-every-step']) {
        const home=tempHome(`model-${i}-${schedule}`);
        stageBook(home,bytes(INITIAL));
        const context=`pair=${i} schedule=${schedule}`;
        if(schedule==='one-session') {
          const actual=request(home,...steps.map(s=>s.op));
          assert.equal(actual.length,steps.length,context);
          for(let j=0;j<steps.length;j++) compare(actual[j],steps[j].expect,`${context} step=${j}`);
          assert.deepEqual(JSON.parse(readFileSync(fileOf(home),'utf8')),steps.at(-1).state,context);
        } else {
          for(let j=0;j<steps.length;j++) {
            const step=steps[j];
            const before=readFileSync(fileOf(home));
            const actual=request(home,step.op);
            compare(actual[0],step.expect,`${context} step=${j}`);
            if(!step.expect[0]||step.op[0]==='load')
              assert.deepEqual(readFileSync(fileOf(home)),before,`${context} rejected/read-only exact bytes step=${j}`);
            assert.deepEqual(JSON.parse(readFileSync(fileOf(home),'utf8')),step.state,`${context} disk step=${j}`);
          }
        }
        compare(request(home,['load'])[0],accepted(publicBook(steps.at(-1).state)),`${context} fresh process final load`);
      }
    }
  });

  verify('isolated malformed v2 schema and semantic invariants reject all validly formed operations, retain bytes',()=>{
    for(const row of malformedCases()) {
      const home=tempHome('bad-v2');
      stageBook(home,row.buf);
      const ops=[['load'],['create',1],['save',9,'new','new'],['pin',9],['unpin',9],['delete',9],['folder','valid']];
      // Same process all operations see same invalid bytes; then restart.
      const replies=request(home,...ops);
      for(const reply of replies) compare(reply,rejected(row.msg),row.name);
      assert.deepEqual(readFileSync(fileOf(home)),row.buf,row.name);
      compare(request(home,['load'])[0],rejected(row.msg),row.name+' restart');
      assert.deepEqual(readFileSync(fileOf(home)),row.buf,row.name+' restart bytes');
    }
  });

  verify('valid counter boundaries, last safe IDs, exhausted IDs and clocks',()=>{
    const seeds=[
      {book:{...clone(INITIAL),nextNoteId:MAX,nextFolderId:MAX},ops:[
        ['create',1],['create',1],['folder','last'],['folder','exhausted'],
        ['save',MAX,'last note','safe'],['pin',MAX],['delete',MAX],['create',1],['load']]},
      {book:{...clone(INITIAL),clock:MAX-1},ops:[
        ['save',9,'same','same'],['save',9,'must not change',''],['create',1],['pin',9],['delete',9],['folder','clock independent'],['load']]},
      {book:{...clone(INITIAL),notes:[],nextNoteId:MAX+1,nextFolderId:MAX+1,clock:MAX},ops:[
        ['load'],['create',1],['folder','exhausted'],['save',9,'missing',''],['load']]},
      // Noncontiguous IDs, duplicate folder names, zero updated and empty notes
      // are permitted by the schema; test them as positive not malformed.
      {book:{version:2,folders:[{id:1,name:'Same'},{id:9,name:'Same'}],
        notes:[{id:77,folderId:9,title:'',body:'',pinned:false,updated:0}],
        nextNoteId:100,nextFolderId:17,clock:51},ops:[['load'],['folder','Same'],['save',77,'',''],['delete',77],['create',9],['load']]},
    ];
    for(const {book,ops} of seeds) {
      const home=tempHome('boundary');
      stageBook(home,bytes(book));
      let state=book;
      for(const op of ops) {
        const before=readFileSync(fileOf(home));
        const [next,expected]=spec(state,op);
        compare(request(home,op)[0],expected,JSON.stringify(op));
        if(!expected[0]||op[0]==='load') assert.deepEqual(readFileSync(fileOf(home)),before);
        assert.deepEqual(JSON.parse(readFileSync(fileOf(home),'utf8')),next);
        state=next;
      }
      compare(request(home,['load'])[0],accepted(publicBook(state)),'boundary restart');
    }
  });

  verify('oracle sensitivity: wrong saved revision and recycled deleted ID disagree with actual persisted results',()=>{
    const home=tempHome('model-oracle-negative');
    stageBook(home,bytes(INITIAL));
    const saved=request(home,['save',9,'edit','body'])[0];
    compare(saved,accepted(11),'actual expected save');
    // This is a deliberate incorrect model expectation, not a mutated native
    // binary. Test only whether the comparison would actually detect the error.
    assert.throws(()=>compare(saved,accepted(10),'incorrect stale clock'),{name:'AssertionError'});
    compare(request(home,['delete',9])[0],accepted(null),'actual delete');
    const created=request(home,['create',1])[0];
    compare(created,accepted({id:12,folderId:1,title:'',body:'',pinned:false,updated:12}),'actual monotonic identity');
    assert.throws(()=>compare(created,accepted({id:9,folderId:1,title:'',body:'',pinned:false,updated:12}),'incorrect recycled identity'),{name:'AssertionError'});
    assert.equal(JSON.parse(readFileSync(fileOf(home),'utf8')).nextNoteId,13);
  });
}

// Separate mutation-only mode. Use ordinary spec and comparison unchanged.
// Prefix is exactly the full model's first three operations from pair 0.
export function checkNotebookMutation({verify,tempHome,stageBook,fileOf,request}) {
  verify('real Host.saveNote missing-clock-increment mutation caught by persisted model',()=>{
    const home=tempHome('mutant-save-clock');
    stageBook(home,bytes(INITIAL));
    const steps=makeSequence(0).slice(0,3);
    assert.deepEqual(steps.map(s=>s.op),[
      ['folder','  Lab  '],['create',8],['save',12,'draft','line\n']
    ]);
    const receipts=request(home,...steps.map(s=>s.op));
    assert.equal(receipts.length,3);
    for(let i=0;i<2;i++) compare(receipts[i],steps[i].expect,`mutation prefix step=${i}`);
    // A load must actually succeed from the real, changed file in a new process.
    // Require edits persisted, not a generic thrown error or failed save.
    assert.deepEqual(receipts[2],[3,true,11],'mutated save returned its stale clock');
    assert.deepEqual(steps[2].expect,[true,12],'independent model requires fresh clock');
    const observed=JSON.parse(readFileSync(fileOf(home),'utf8'));
    const prior=steps[1].state;
    assert.equal(prior.clock,11);
    const onlyStaleClock={
      ...clone(steps[2].state),
      clock:prior.clock,
      notes:steps[2].state.notes.map(n=>n.id===12?{...n,updated:prior.clock}:n),
    };
    assert.deepEqual(observed,onlyStaleClock,'real host still wrote exactly the intended data, but stale revision');
    compare(request(home,['load'])[0],accepted(publicBook(onlyStaleClock)),
      'fresh process really reads mutated file');
    // Require the *existing independent model comparator* to fail with precise
    // mismatch classification, after actual worker and disk positive endpoints.
    assert.throws(
      ()=>compare(receipts[2],steps[2].expect,'MODEL_RECEIPT_MISMATCH save clock step=2'),
      error=>error?.code==='ERR_ASSERTION' &&
        error.operator==='deepStrictEqual' &&
        error.message.includes('MODEL_RECEIPT_MISMATCH save clock step=2') &&
        JSON.stringify(error.actual)===JSON.stringify([true,11]) &&
        JSON.stringify(error.expected)===JSON.stringify([true,12]),
      'expected precise stale-clock receipt failure, not any exception',
    );
    console.log(JSON.stringify({
      mutation:'omit Host.saveNote clock increment',
      request:steps[2].op,actual:receipts[2],expected:[3,...steps[2].expect],
      actualClock:observed.clock,expectedClock:steps[2].state.clock,
      persistedTitle:observed.notes.find(n=>n.id===12)?.title,
      restarted:true,failure:'MODEL_RECEIPT_MISMATCH save clock step=2'
    }));
  });
}
