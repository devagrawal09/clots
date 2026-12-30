# Native index-type evidence; policy not selected

Run `node --conditions=browser tests/compiler-index-native/check.mjs`
with pinned Blood setup. This does not run a browser: Node's export
condition selects a package import. It checks the actual RX source,
generates one native application and builds one release; each of ten
cases then starts a fresh process. All observations use real generated
App / native Loop and Records, with actual checked cell references
used only for diagnostic tag/type observation, never to alter data.

Pinned product independently fetched from main f63c481 (frontend,
generator, UI and toolchain helper unchanged). RX fdbcad921, Node
24.24.0 and Blood 0.0.25 (pinned source 427981f4). Generated source
SHA-256 `3502cfffff931a3e0852a7b6c5e22b61c12b3b7ca5ddf515cb67326118ed7adb`.
Native release built on first attempt, all 10/10 child processes
returned status 0 and their diagnostic terminals; four positive
control cases and explicit optional/static-key guards held. No traps
or timeouts. The JSONL receipt is the actual ordered JSON diagnostic
output from this run (without machine-specific build command lines).

## Checked source surface

| Expression | Checked expression | Declaration |
|---|---|---|
| values[index] | number | number |
| word[index] | string | string |
| record[key] (key is a string) | unknown | number |
| values.at(index) | optional(number) | optional(number) |
| word.at(index) | optional(string) | optional(string) |

Upstream RX checker returned no diagnostics for the full fixture.
The specific required assignments using `.at(99)` were refused by
Clots' projected TS check: number/string or undefined not assignable
to required number/string. Upstream RX checker result for each of those
two smaller required-assignment controls was also diagnostics=[].
No assertion that Clots must adopt a particular general indexing policy.

## Actual native results

Every row reached the end of typed-store and typed-call phases.
Names here are **observed runtime Value tags**, not static types.
For NaN, `str` displays null (JSON conversion), while concatenation
displays NaN; the raw numeric tag is Number(NaN). Reflexive equality
for NaN is false in the actual fixture.

| Input/typed destination | Read and stored raw runtime value | Typed native consumer result |
|---|---|---|
| values[1]=20 into number | Number 20 | minus 19, plusThree 23, reflexive true |
| values[99] into number | Missing, screen undefined | minus and plusThree Number(NaN), str null, ordinary display NaN, reflexive false |
| word[1] into string, upper | String b | String B |
| word[99] into string, upper | Missing, direct native text shows undefined | String UNDEFINED |
| word[1] into string, trim | String b | String b |
| word[99] into string, trim | Missing, direct native text shows undefined | String empty |
| record quantity key into number | Number 7 | minus 6, plusThree 10, reflexive true |
| record absent key into number | Missing, screen undefined | minus and plusThree Number(NaN), str null, ordinary display NaN, reflexive false |
| record label key into number | String hello | minus Number(NaN); plusThree **String hello3**, despite declared number return; reflexive false |
| record enabled key into number | Flag true | minus Number 0, plusThree Number 4, reflexive true |

For the out-of-range index, the explicit optional reads are Missing,
and the coalesced values are Number -9 and String none. The static
guarded record branch gives Number 7 at quantity and -9 at every
other key. These are observed successful intended controls, rather
than an inferred fix for unchecked access.

No host-boundary behavior, arbitrary typed consumer safety, upstream
runtime equivalence, mandatory type-policy change, or general proof
claimed. The index policy and whether unknown may enter a declared
number remain decisions for the owner after evidence. This diagnostic
is not a green semantic gate and is not registered as one.

## Current diagnostic scope after checked record admission fix

The original ten-row receipt, original mixed `app.rx` and `main.blood`
remain unchanged as historical evidence on the prior product. Current
`check.mjs --historical` deliberately uses that original app and is
refused before generation, at the required-number recordAnswer (actual
source refusal observed). To replay all ten native observations use the
original pinned pre-change product and original runner.

The current default runner isolates the six bracket-only modes by
substituting the authored checked static field for one unsafe record
read before generation. This current variant generates; native execution
on the new product is unmeasured pending the native slot. It does not
settle list/string bracket policy or replace the prior receipt.

## Current scope after checked bracket optionality

The checked bracket policy now intentionally refuses the required
ordinary array/string index assignments in both the historical mixed app
and the record-fixed bracket-only variant. Neither is a current green
native trial. The original source and native receipt remain unchanged;
replay the historical ten-row native diagnostic with its exact earlier
product and runner, not the new checker. Safe admitted source is checked
by the separate `tests/compiler-bracket-index` and positive native guard
fixture. No unsafe diagnostic is rewritten into a passing test.
