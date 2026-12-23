# clots

**Efficient, Reactive, Native UI, Written in Blood**

clots turns a small UI component into a native desktop app. You describe the screen and what each
button does. clots generates the program that draws it and keeps it up to date, changing only what
a click touched.

**Status: experimental.** macOS only. It handles a limited set of app shapes and refuses the rest
by name.

## What it is

Three things are involved. You don't need to know any of them to read on.

- **[Blood](https://github.com/anomalyco/blood)** is a compiled programming language. Programs
  build to native binaries, and the language ships with its own UI toolkit for opening windows,
  drawing, text and accessibility.
- **[ReactiveScript](https://github.com/ryansolid/reactivescript)** (RX) is a small language for
  writing UI components, from the Solid.js world. It looks like JavaScript with HTML-like markup.
  You declare state with `source`, change it with `:=`, and anything on screen that reads the state
  follows it.
- **clots** joins the two. It has two parts:
  - a **generator** that reads an RX component and writes Blood code for it;
  - a **UI library**, written in Blood, that the generated code drives. It remembers everything on
    screen between updates.

There is no JavaScript engine, browser or web view in the result. The output is one native program.

## A todo list

[`examples/todo/todo.rx`](examples/todo/todo.rx):

```jsx
export default component Todo() {
  source state := {
    todos: [
      { id: 1, title: "Buy milk", done: false },
      { id: 2, title: "Water the plants", done: true },
      { id: 3, title: "Call the bank", done: false },
    ],
  };

  <section>
    <b>Todo</b>
    {for todo in state.todos {
      <p>
        <span>{todo.title}</span>
        <button onClick={() => {
          state.todos[indexOf(state.todos, t => t.id == todo.id)].done := !todo.done
        }}>{todo.done ? "Undo" : "Done"}</button>
        <button onClick={() => {
          state.todos := filter(state.todos, t => t.id != todo.id)
        }}>Remove</button>
      </p>
    }}
  </section>
}
```

clots turns that into this Blood. It is the generator's real output, with cuts marked:

```blood
// … 10 lines omitted …
pub struct SourceRow { r#id: i64 = 0, r#title: str = "", r#done: bool = false }
priv struct Signals {  }
priv fn signals() -> Signals { Signals {  } }
priv fn seed() -> Vec<SourceRow> { [SourceRow { r#id: 1i64, r#title: ("Buy milk").clone(), r#done: false }, SourceRow { r#id: 2i64, r#title: ("Water the plants").clone(), r#done: true }, SourceRow { r#id: 3i64, r#title: ("Call the bank").clone(), r#done: false }] }
// … 99 lines omitted …
priv fn draw_row(mut app: App, mut t: clots.Tape, slot: u32) {
    let index = slot.to_u64() - 1
    let id = app.rows[index].id
    let item = app.rows[index].value
    let label = ((item).r#title).clone()
    if app.rows[index].texts.len() == 0 {
          t.text(hole(id, 1), label)
          app.rows[index].texts.push(move label)
      } else if app.rows[index].texts[0] != label {
          t.text(hole(id, 1), label)
          app.rows[index].texts[0] = move label
      }
    let label = ((if (item).r#done { "Undo" } else { "Done" })).clone()
    if app.rows[index].texts.len() == 1 {
          t.text(hole(id, 2), label)
          app.rows[index].texts.push(move label)
      } else if app.rows[index].texts[1] != label {
          t.text(hole(id, 2), label)
          app.rows[index].texts[1] = move label
      }
}

priv fn dispatch(mut app: App, b: clots.Binding, local: u32) -> bool {
    match b.site {
    1 => {
        if local != 3 || b.instance == ROOT { return false }
        let source = app.rows[b.instance.slot.to_u64() - 1].value
        let item = source
        let v1 = (app.by_key.lookup((item).r#id) ?? 0u32)
        if v1 == 0 { return false }
        let value = app.rows[v1.to_u64() - 1].value.clone()
        value.r#done = !((item).r#done)
        app.input(.Patch(move value))
    }
// … 89 lines omitted …
priv fn allocate(mut app: App, move row: SourceRow, mut t: clots.Tape) -> u32 {
    let id = if app.free.try_pop() is .Some(slot) {
        let generation = row_at(app, slot).generation
        assert generation < 0xffff_ffffu32
        clots.Inst { slot, generation: generation + 1 }
    } else {
        let slot = (app.rows.len() + 1).to_u32()
        clots.Inst { slot, generation: 1 }
    }
    let key = row_key(row)
    app.by_key.insert(key, id.slot)
    let live = LiveRow { id, value: move row }
    if id.slot.to_u64() > app.rows.len() { app.rows.push(move live) }
    else { app.rows[id.slot.to_u64() - 1] = move live }
    t.mount(id, if app.wrapping { WRAPPED_ROW } else { FIXED_ROW }, id.slot.to_u64(), row_id(key))
    bind_row(mut t, id)
    id.slot
}
// … 39 lines omitted …
pub fn App.emit(mut app: App, mut t: clots.Tape) -> bool {
// … 10 lines omitted …
    let changed: u32 = 0
    let all = false
    let pending = std.mem.replace(mut app.pending, Pending.Idle)
    match move pending {
// … 4 lines omitted …
            .Patch(row) => {
                changed = app.by_key.lookup(row_key(row)) ?? 0
                assert changed != 0
                app.rows[changed.to_u64() - 1].value = move row
            }
// … 16 lines omitted …
    if all || ROWS_READ_LIST {
        for i in 0..app.order.len() {
            let slot = app.order[i]
            draw_row(mut app, mut t, slot)
        }
    } else if changed != 0 { draw_row(mut app, mut t, changed) }
    draw_root(mut app, mut t)
    t.commit()
    true
}
// … 137 lines omitted …
```

`source state` became `SourceRow` and `seed()`, each `<p>` is created by `allocate`, and `draw_row`
fills in `{todo.title}` and the "Undo"/"Done" label. The first `onClick` is case `1` in `dispatch`:
it changes one row, then `App.emit` calls `draw_row` for that row and sends only the text that
changed. What is not there is a re-render of the whole list on a toggle: the loop over every row
in `App.emit` is skipped.

The [full file](examples/todo/generated.blood) is 480 lines. A small style sheet next to `todo.rx`,
[`todo.json`](examples/todo/todo.json), gives the font size, the row heights and the key field
(`id`).

## How it works

```
todo.rx ──▶ checked plan ──▶ generated Blood ──▶ clots UI library ──▶ Blood window
 (yours)     (frontend)        (generator)         (runtime)          (macOS)
```

1. **Read the component.** The frontend parses the RX source and writes a *plan*: the state, the
   markup, and for every handler the exact writes it makes. RX is a closed language, so every read
   and every write of state is visible in the source. Anything the frontend cannot pin down is an
   error here, with a name.
2. **Generate Blood.** For each kind of row the generator writes a fixed template, with holes where
   the data goes. For each handler it writes code that makes the change and records what kind of
   change it was: one row by key, an insert, a remove, a reorder, or everything.
3. **Send edits.** After a click, the generated code re-runs the expressions of the affected rows,
   compares each result with the value it last sent, and writes only the differences to a *tape*:
   a short list of edits such as "mount this row", "set this text", "remove that row".
4. **Apply them.** The library keeps a record of every element between updates. It applies the
   tape and then brings four things up to date, each only where the edits reach: layout, drawing,
   hit-testing (which element is under the pointer), and the accessibility tree that screen readers
   use.
5. **Show the frame.** The finished frame goes to Blood's window. clots reuses Blood's window, its
   drawing backend, its text and its bridge to the system's accessibility API.

Rows have identity. Each row is tied to its key (`id` above), so a row that moves is moved, not
destroyed and rebuilt, and it keeps its focus and hover state.

## Why it's fast

- **The compiler does the tracking.** A reactive UI normally finds out at run time which parts of
  the screen depend on which state, by building a graph of subscriptions as the app runs. clots
  works this out while generating the code. The running app has no dependency graph, no
  subscriptions and no tree to compare.
- **Work follows the change.** Toggling one todo re-runs that row's two expressions and sends one
  text edit. The other rows are not visited, however long the list is.
- **Nothing is rebuilt.** Layout, drawing commands, hit-testing data and accessibility nodes are
  kept between updates and patched in place.
- **Templates are fixed up front.** The structure of a row is decided when the code is generated.
  At run time only the holes are filled in.
- **Long lists can be virtualized.** The library can build only the rows on screen and keep the
  rest as data. The generator can use this for a narrow set of apps today.
- **It is native code.** The generated app is ordinary compiled Blood.

Changes that touch every row, such as the first load or clearing a filter, still cost a pass over
every row.

## How it differs from Blood's stock UI

Blood's own UI toolkit is the general, supported way to build a Blood app. clots is a different
bet on how updates should work, and it is much narrower.

| | Blood's stock UI | clots |
|---|---|---|
| What you write | Blood: a `draw` function that describes the whole window from your state, and an `on` function that handles messages | RX: a component with state, markup and handlers. The Blood is generated |
| After a change | `draw` runs again, and the toolkit works out the new layout, drawing and accessibility for the scene, reusing what it can | the generated code sends a few edits for the rows that changed |
| Who knows what changed | the toolkit finds out by running your `draw` again | the generator knew before the app started |
| What is kept between updates | the toolkit's scene | every element, with its layout, drawing and accessibility records |
| What you can build | anything the toolkit offers, on desktop, iOS and the web | lists of rows with text, buttons and inputs, on macOS, in the shapes listed below |
| If it can't do something | you write more Blood | it stops and names the problem |

This repository checks clots against the stock toolkit with an [issue tracker](examples/tracker) and
four [small lists](tests/lists), each also written by hand with the stock toolkit. After every action
the drawing commands, hit-test results and accessibility tree must be the same in both versions.
[docs/layout.md](docs/layout.md#checks) has the commands.

## Try it

You need:

- a Mac with Xcode
- Blood 0.0.19, and a git checkout of Blood at tag v0.0.19 (`2d107f1`)
- Node 22.18 or newer, with npm, and git

```sh
export BLOOD_SRC=/path/to/blood-checkout
export BLOOD_BIN="$HOME/.local/share/blood/0.0.19/blood"
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer

sh scripts/setup.sh     # fetch the RX compiler and npm packages
node --conditions=browser scripts/build-app.mjs examples/todo/todo.rx build/todo
build/todo/app          # opens a window
build/todo/app check    # no window: presses each button and prints the text on screen
```

The generated Blood is in `build/todo/apps/clots_app/generated.blood`. To print it without building:

```sh
node --conditions=browser scripts/build-app.mjs examples/todo/todo.rx --print
```

The [window code](examples/window/main.blood) for the example is a bare demo. It has no hover effect,
no scrolling, and no new layout when you resize.

[docs/layout.md](docs/layout.md) explains the directories.

## What works

clots handles one list per component and a limited set of shapes. We wrote 25 small list apps to
see how far it goes. The build in this repository generates 6 of them, and 4 of those compile and
match. A newer generator, not in this repository yet, generates 10. [GAPS.md](GAPS.md) lists the 25
apps and what is missing.

When clots cannot handle something, it stops and names it. It does not guess. We think of that as
a feature. The build here refuses, among others:

- two live lists in one component, or a list inside a list
- rows, or a component, with more than one root element
- a filter on an ordinary list, or a conditional part inside a row
- virtualizing an ordinary list
- a list that starts empty, because its field types are unknown
- lists that are the whole store, not a field of it (use `state.todos`, as above)
- text search, sorting, paging, spread, and mapping a list into new records
- `if` inside an action
- some arithmetic it cannot prove stays within safe whole numbers

## Known defects in this build

1. **A second action can be ignored while a save is pending.** If one row is waiting for a reply
   from the host and you change another row before the reply arrives, the second change is
   dropped. Solid would apply it. A fix is in progress.
2. **Memory grows slowly as rows are added and removed.** Each row that is added and later removed
   leaves a little bookkeeping behind that is never released. It affects apps whose rows come from
   the host, and the per-row bookkeeping when every row is built. With text keys, or number keys
   that skip values, the key of every deleted row is kept too. A fix is in progress.
3. **Removing a row whose key is text generates Blood that does not compile.** Use number keys,
   as above. The fix is reviewed but is not in this build.
4. **Bad input can slip through.** A malformed or unknown step in an action that is never used
   may be accepted without an error.
5. **One frame can differ.** When a dialog opens over a button, the button can lose its hover
   color one frame earlier than in Blood's stock UI.
6. **Virtualized lists can hold on to memory** for pages you have visited, even after the list
   is cleared.
7. **Virtualized lists can drop focus.** If a visible row is removed and put back in the same
   update, it can lose focus, hover and half-typed text where the stock UI keeps them.
8. **An optional accessibility mode gets the order wrong** when rows move and hide in the same
   update. It is off by default.

## Status

clots is an experiment. It is not affiliated with or endorsed by Blood, Solid or ReactiveScript.
It is built against Blood v0.0.19 and a November 2026 snapshot of the RX compiler. RX has moved on
since then, so current RX code may not work.

## Licence

MIT, see [LICENSE](LICENSE). Third-party licences are in [LICENSES.md](LICENSES.md).
