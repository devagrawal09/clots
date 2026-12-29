# The RX generator

```js
import {generate} from './scripts/blood.mjs';
const {code} = await generate('examples/todo/todo.rx');
```

The reader checks RX and maps the TypeScript projection back to its expressions. The
[engine](engine.md) generates one native `clots_app` file. No style sheet or list profile is needed.
Create `App {}` and `app_catalog()`. Call `app.start(mut tape)` once and use
`app.click(records, target, mut tape)` on an activation. A successful call produces a sealed tape;
pass it to `Loop.turn` before the next event. See the [window](../examples/window/main.blood).

The issue tracker uses that same generator. Local state and actions own its list,
and one typed asynchronous host function performs assignment. Its labels,
filters, search, ordering and edits are native RX primitives and ordinary list
operations, not a separate presentation sheet or host-controlled row ABI.

```sh
node scripts/build-app.mjs examples/tracker/tracker.rx build/tracker
node examples/tracker/check.mjs build/tracker-check
```

The native check runs the generated app and its actual typed host without a
window. See [Tracker](../examples/tracker/README.md).
