# RX effects and typed refs: Chromium reference

```sh
sh scripts/setup.sh
npm ci --prefix examples/notes
CHROMIUM=/path/to/chrome-headless-shell \
  node --conditions=browser tests/engine/effects/chromium.mjs > effects.json
```

Use the same Chromium executable as the Notes recording. If `CHROMIUM` is
unset the runner uses Playwright's installed Chromium. The runner stages the
fixtures in a temp directory and uses the existing Notes DOM builder, the
pinned RX compiler, and Solid 2.0.6. It never invokes the native generator.

`events.json` has the same positional `mount`/`click`/`input` event shape as the
native replay harness. The JSON output pairs each event with a settled frame.
`focus` is `null` or `{kind, index}` in current DOM button/input order. Each
input has its ID, type, effective disabled state, value, and selection
`{start, end, direction}` (UTF-16 offsets). `outputs` records the visible RX
journal and other source-derived text. `node` is a browser-side identity
number, allocated on first observation, independent of the authored `id`.
For native comparison, compare the identity relationships, not these numbers.
There are no host requests.

## What the assertions cover

- `lifecycle.rx`: `$0`/`$1` are the settled input pair. Changing both inputs
  runs each effect once and exposes a direct source write in that frame.
  Neither a write to an apply-only read nor a same-value input write re-runs
  the effect. The journal checks apply and cleanup order, original arguments
  captured by cleanup, and `effect ()` mount/unmount behavior. The turn that
  changes an input **and** removes the child runs its cleanup, not the new
  apply. Moving equal-input rows preserves their owners; removing a row runs
  only its cleanup.
- `focus.rx`: an existing input can be focused or selected; two effects can
  focus/select and then blur it in one turn. An input event can blur its own
  field, or hand focus from the draft textarea to the title without losing
  either the draft's DOM value or its source value. A typed textarea ref
  can later select that preserved draft. A field can be mounted,
  focused and selected from one click. An effect owned by a removed branch
  must not focus a still-live field after disposal. A detached handle retains
  no focus power even after its old DOM ID comes back, and a disabled field
  cannot steal focus. A moved row focuses its original DOM node at the new
  index and keeps its edited value.

Here “no-op” on disabled and detached handles refers to focus and blur.
Chromium will set a range on such a DOM object when calling `select()`,
without giving it focus. The fixtures check selection on live, enabled fields.

The pinned syntax uses `effect (a, b) { ... }`, with `$0` and `$1` in apply and
`return () => { ... }` for cleanup. Apply-only reads do not add dependencies;
direct writes to an input source (also through an input equation) are rejected
by the RX checker. A source initializer that snapshots a reactive prop needs
`peek(props.id)`. `ref={bind}` uses an action with an `HTMLInputElement`
parameter and a source typed `HTMLInputElement | undefined`; the DOM ref is
not called with `undefined` on removal. Both handles in the remount test are
deliberately retained so a stale native slot cannot silently become a new
target.

The logged ordering is the observed pinned Solid order, not a claim of global
lexical order across owners. On mount the root effects precede the conditional
child and rows; in the tested update the row effects precede the child's next
apply.

## Owner disposal

`dispose.rx` changes the order of the writes that close sibling branches, and
removes rows after a move. `unwind.rx` distinguishes clearing the moved list
from tearing down its ancestor. In `@solidjs/signals` 2.0.6, `commitPendingNodes`
visits the pending queue in order. `park` pushes a removed root onto its
creator's pending child chain. `disposeChildren` walks that chain head first
and runs returned cleanup after the children. Removing a row therefore unwinds
the **removal** stack; losing the whole parent instead unwinds the **owner**
stack that survived a move. Both use the same creator ranks as effect mounting.

`twins.rx` retires two branches subscribed to one flag. `length-first.rx`
and `parts.rx` change declaration order and whether the head was edited
before a drop. `property-order.rx` and `slots.rx` check the underlying rule:
`@solidjs/signals` `dev.js` `replace` deletes absent old properties, then
writes new own properties in enumeration order, including array length after
indices. These are separate writes feeding the same subscriber FIFO, not a
special priority for effects that read an index or a length.

## Held queues

`actions/held/overlap-order.rx` interleaves two actions and two joined plain
writes, with a shared memo and both reply orders. `merge.rx`
is the independent-hold control: joining writes in the other order changes
which existing queue enters first. `turns.rx` compares a hold with one plain
flush. `landing.rx` writes from the action continuation itself.

In the pinned signals runtime, `GlobalQueue.settle` appends a parked flush's
runs to its transaction, `merge` appends an adopted transaction's queues,
and `releaseQueues` puts the held runs behind this landing's own runs. Within
each queue the same heap height and FIFO rule applies. The retained generator
keeps queue position on the actual written cell; a derived subscriber inherits
the first notification that reaches it. The full-walk check remains independent
of those ranks.

`reveal.rx` lowers a threshold to create rows in a filtered list. Pinned RX
registers each effect when its declaration executes, before the subsequent
view creates its list observer; their common dependency therefore queues the
existing length effect before the creator that mounts the rows (`ML234`).
This changes on RX `09a772b7` (`234ML`); keep the pin's order until the update.

## Nested projection identity

RX `keyed` passes the declared name into `createProjection`; Solid's
`reconcileTarget` and `merge` pass the same key function down through each
record and list. Pair only within the retained parent. A missing key uses
its position, not another field named `id`. Borrowed store proxies keep
their own identity instead of being mutated as projection-owned copies.

`tree.rx` reverses parents, transfers a child to another parent and reorders
both children and grandchildren. It checks typed drafts and DOM identity at
each depth, including repeated grandchild keys in separate parents.
`positional.rx` uses `key code`, a record wrapper and `id`-only descendants
with an editor component: group reversal preserves the keyed parent, while
reversing these children leaves the child drafts in their prior slots.
