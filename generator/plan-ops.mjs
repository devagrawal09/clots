import {Unsupported} from './core/lower.mjs';
import {validatePlan} from './plan-check.mjs';
const expressions=new Set(['literal','array','object','read','local','get','length','not',
  'filter','map','findIndex','cond','add','eq','ne','lt','le','gt','ge','and','or']);
const syncSteps=new Set(['write','call']);
const optimisticSteps=new Set(['await','try','optimistic']);
const reorder=new Set(['sort','reverse','reorder']);

// A tuple/array member's immediate owner has no discriminator. Keep the
// nearest operation in the diagnostic by following only the failing path.
function containingOp(plan,path) {
  let node=plan, op;
  for(const key of path.split('/').slice(1)) {
    if(!node || typeof node!=='object') break;
    if(Object.hasOwn(node,'op')) op=node.op;
    node=node[key.replaceAll('~1','/').replaceAll('~0','~')];
  }
  return op;
}

// The shared frontend validator owns JSON shape, fields and scalar types.
// Decide only whether the generator implements each validated operation, during that
// same walk. A known tag still needs its emitter's use-site and type proofs.
export function checkPlanOps(plan) {
  const sources=Array.isArray(plan?.sources)?plan.sources:[];
  const scalar=!sources.some(s=>s?.kind==='store');
  const ordinary=!scalar && !sources.some(s=>s?.kind==='optimistic');
  const keyed=!scalar && !ordinary;
  const label=scalar?'':ordinary?'ordinary For ':'keyed list ';
  const suffix=scalar?' scalar':'';
  function expressionReason(op,path='') {
    // Only a whole ordinary memo can be a projection. projectedFor proves its
    // use by the live For before any code is emitted.
    if(op==='project') return ordinary && /^\/memos\/\d+\/value$/.test(path)?undefined:'keyed memo project is unsupported';
    if(keyed) {
      if(['contains','includes','substring'].includes(op)) return `substring search is not supported (${op})`;
      if(['move','concat'].includes(op) || reorder.has(op)) return `reorder is not supported (${op})`;
      if(op==='eval') return 'eval is not supported';
      if(op==='prop') return 'component expansion is not supported (prop expression)';
    } else if(ordinary && reorder.has(op)) return `ordinary For reorder is unsupported (${op})`;
    else if(scalar && op==='eval') return 'eval';
    if(!expressions.has(op)) return `unsupported ${label}expression ${op}`;
  }
  function fail(reason,{path,op,field,code}) {
    throw Object.assign(new Unsupported(`clots${op==='project'?'':suffix}: ${reason} at ${path||'/'}`),
      {path,op,field,code});
  }
  let refused;
  try {
    validatePlan(plan,(definition,node,path)=>{
      let reason, field, code='unsupported-op';
      if(definition==='Expression') {
        reason=expressionReason(node.op,path);
        field='op';
        if(node.op==='literal' && typeof node.value==='number' && !Number.isSafeInteger(node.value)) {
          reason='literal value: plan numbers are safe integers';
          field='value';
          code='value-domain';
        }
      } else if(definition==='Step' && node.op==='write' && node.inSetter===true) {
        reason='write field inSetter is unsupported';
        field='inSetter';
      } else if(definition==='Step' && !syncSteps.has(node.op) && (ordinary || !optimisticSteps.has(node.op))) {
        reason=`${ordinary?'ordinary For handlers require a synchronous write: ':''}unsupported ${label}step ${node.op}`;
        field='op';
      } else if(definition==='Memo' && node.await) {
        reason=`async memo is unsupported for ${scalar?'a scalar plan':ordinary?'an ordinary For':'a keyed list'}`;
        field='await';
      }
      // Finish the structural walk even if a target-specific refusal is known.
      // An invalid field elsewhere in that plan is still a shape error.
      // Name an unsupported enclosing operation rather than one of its
      // operands (e.g. toSorted rather than the arithmetic in its comparator).
      if(reason && (!refused || node.op==='project' ||
        refused.op!=='project' && refused.path.startsWith(`${path}/`)))
        refused={reason,path:`${path}/${field}`,op:node.op,field,code};
    });
  } catch(error) {
    if(typeof error.path!=='string' || !['unknown-op','missing','extra','type'].includes(error.code)) throw error;
    const {field,code,path}=error;
    const op=error.op??containingOp(plan,path);
    if(code==='unknown-op' && (reorder.has(op) || ['contains','substring','move','concat'].includes(op))) {
      fail(expressionReason(op),error);
    }
    const where=[op!==undefined?`op ${JSON.stringify(op)}`:'',field!==undefined?`field ${JSON.stringify(field)}`:'']
      .filter(Boolean).join(' ');
    const prefix=`Plan ${error.path||'<root>'}: `;
    const why=error.message.startsWith(prefix)?error.message.slice(prefix.length):error.message;
    const context=/\/(?:events|attrs)\/\d+\/param$/.test(path)?' handler parameter':'';
    fail(`invalid plan${context}${where?' '+where:''}: ${why}`,{op,field,code,path});
  }
  if(![2,2.3].includes(plan.version)) fail(`plan version ${plan.version}`,
    {path:'/version',field:'version',code:'unsupported-version'});
  if(refused) fail(refused.reason,refused);
}
