# Generated App root-enumeration contract

Run `node --conditions=browser tests/native-verify-app-roots/check.mjs`
with pinned Blood setup. The Node condition selects a package export
condition; the native test does not start a browser. Optional arguments
`baseline` and `mutant` build only that variant.

The ordinary checked RX fixture allocates one local record with a nested
list in an action, and suspends the action using a typed host request.
Only the independent scalar action argument is sent to the host; the
local record is captured by the continuation. A different live owner
has a cleanup that captures a second detached record/list.

The actual generated application runs through native headless
`Loop.event` accessibility activation, `App.route`, real typed host
codec and `Host.save`, `App.accept`, bounded settled native tape turns,
and actual retained native screen strings. The oracle is the authored
expected captured values, host results, unchanged peers and exact
cleanup text. Supplemental root evidence comes from actual generated
capture layout (source checked by runner), physical vacancy, and free
slots observed nonvacant after separate subsequent published events.
This does not infer allocation reuse from object count.

Blood 0.0.25 Linux release receipt: both baseline and mutant compiled on
the first attempt, runner exit 0. All four baseline histories passed,
including one request, two concurrent requests with both reply orders,
success and error continuations, and two actual effect owner retirements
after churn. Before first reply each reports 34 reused free slots, and
the captured action record remains nonvacant. Complete histories report
55 or 76 reused slots (count of actual observed reuse at checkpoints,
not necessarily distinct slots).

The separate actual generated mutant removes only:

    for local in request.saved { app.heap.roots.push(local.ref_id) }

It receives a successful accepted host reply with the action record
observed vacant before delivery and 34 free-slot reuses. The direct
native screen reports:

    ROOT_CAPTURE_MISMATCH expected=[A:local-1:second-1:ok:10] actual=[A:undefined:undefined:ok:10]

The untouched peer and scratch display remain correct. This positive
incorrect value, rather than a compiler error, trap or timeout, is
required for the mutant gate to pass. The production generator and
collector remain unchanged; mutation is local to a temporary generated
program.

Scope: four finite native histories, not universal proof of application
root enumeration. Request args/target, memo reads, forecasts, current
draft/guess fields, newly staged owners, other cleanup captures and
arbitrary async histories remain separate contracts. This directly
exercises request.saved and detached cleanup capture; tests of the
collector's individual reference edges are complementary. No actual
worker scheduling, browser parity or paint claim.
