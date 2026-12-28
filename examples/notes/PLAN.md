# Notes plan checklist

This describes what the source needs, not what the pinned frontend can already emit.

- **Modules:** an entry component, three imported components, shared types, and a
  typed host declaration. Load returns a list of records; save takes three
  scalars and returns the update order.
- **State:** scalar sources, lists of records, an async question source, an
  optimistic source, ordinary derived values, and a projection keyed by note ID.
- **Views:** `element`, `text`, `component`, `show` (with and without a
  fallback), `loading`, `errored`, and two `for` sites. Folder rows use record
  identity; note rows use a keyed projection over filtered, sorted records.
- **Elements:** `main`, `h1`, `aside`, `h2`, `nav`, `section`, `ul`, `li`, `div`,
  `p`, `span`, `strong`, `form`, `label`, `button`, `input`, and `textarea`.
  Static and dynamic attributes: `class`, `id`, `for`, `type`, `role`,
  `aria-label`, `aria-pressed`, `placeholder`, `data-folder`, `data-note`,
  `value`, `checked`, and `disabled`. The plain CSS file supplies layout and
  theme; it is not authored as a generator sheet.
- **Events and props:** click, submit with `preventDefault`, input and checkbox
  change. Read `currentTarget.value` and `currentTarget.checked`. Component
  sites pass reactive getters and action callbacks; children call those props
  with arguments. Input and textarea values are live DOM properties.
- **Steps:** writes (direct and functional), action calls (including through
  props), `let`, conditional `if`, early `return`, `preventDefault`,
  `refresh`, `optimistic`, host `await`, and `try`/`catch`.
- **Expressions:** scalar literals, reads, locals, prop and record access,
  list and record literals, array and record spread, `length`, `trim`,
  `toLowerCase`, string `includes`, `slice`, `filter`, `find`, `some`, `map`,
  `toSorted` (two-parameter comparator), a pure local helper call, `+`, `-`,
  unary `-`, `==`, `!=`, `!`, `&&`, `||`, `?:`, and optional record values
  (`find` returns `undefined` if nothing matches).
- **Observable behavior:** keyed row movement and removal/reappearance;
  focus through edits and selection; logical submit by Enter; optimistic
  text separate from durable notes, and drafts that survive save failure
  and folder switches.
