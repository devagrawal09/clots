# clots

**Native UI from ReactiveScript and Blood**

clots turns a small UI component into a native desktop app. You describe the screen and what each
button does. clots generates a program that builds the initial screen, then sends edits to the UI
library as the data changes.

**Status: experimental.** Native windows on macOS; headless native checks on Linux. It handles a [subset of RX](GAPS.md). A passing RX type check alone does not guarantee native support.

## What it is

Three things are involved. You don't need to know any of them to read on.

- **[Blood](https://github.com/anomalyco/blood)** is a compiled programming language. Programs
  build to native binaries, and the language ships with its own UI toolkit for opening windows,
  drawing, text and accessibility.
- **[ReactiveScript](https://github.com/solidjs/reactivescript)** (RX) is a small language for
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

```rx
export default component Todo() {
  source state := {
    todos: [
      { id: 1, title: "Buy milk", done: false },
      { id: 2, title: "Water the plants", done: true },
      { id: 3, title: "Call the bank", done: false },
    ],
  }

  <box>
    <text value="Todo" style={{ font: { size: 20, face: "bold" } }} />
    {for todo in state.todos {
      <box style={{ direction: "row", gap: 8 }}>
        <text value={todo.title} />
        <toggle label={"Done: " + todo.title} checked={todo.done} onToggle={checked => {
          let i = indexOf(state.todos, t => t.id == todo.id)
          if (state.todos[i] != undefined) {
            state.todos[i].done := checked
          }
        }} />
        <button label={"Remove " + todo.title} onActivate={() => {
          state.todos := filter(state.todos, t => t.id != todo.id)
        }} />
      </box>
    }}
  </box>
}
```

The [generated Blood](examples/todo/generated.blood) stores the source and each row's state
separately. The toggle writes a field on a record. Remove writes a filtered array. The
handler does not have to describe either operation to the UI.

## How it works

```
todo.rx ──▶ checked plan ──▶ generated Blood ──▶ clots UI library ──▶ Blood window
 (yours)     (frontend)        (generator)         (runtime)          (macOS)
```

1. **Read the component.** The frontend parses the RX source and writes a *plan*: the state, the
   markup, and for every handler the exact writes it makes. RX is a closed language, so every read
   and every write of state is visible in the source. Anything the frontend cannot pin down is an
   error here, with a name.
2. **Generate Blood.** The generator writes templates for the root, rows and conditional branches,
   with holes for changing values. Components keep the caller's bindings for props and callbacks.
3. **Send edits.** After a click, the app publishes writes together. It checks memos against the
   values they actually read last time, walks the screen from the root and compares each hole
   with the value it last sent. The result is a *tape* of edits such as “set text” or “move row”.
4. **Apply them.** The library keeps a record of every element between updates. It applies the
   tape and then brings four things up to date, including layout, drawing,
   hit-testing (which element is under the pointer), and the accessibility tree that screen readers
   use.
5. **Show the frame.** The finished frame goes to Blood's window. clots reuses Blood's window, its
   drawing backend, its text and its bridge to the system's accessibility API.

Rows match by RX identity. Moving a record keeps its state. Copying a record with spread makes
it a new row even if the `id` stays the same. A projection can explicitly declare a key instead.

## How it differs from Blood's stock UI

Blood's own UI toolkit is the general, supported way to build a Blood app. clots is a different
bet on how updates should work, and it is much narrower.

| | Blood's stock UI | clots |
|---|---|---|
| What you write | Blood: a `draw` function that describes the whole window from your state, and an `on` function that handles messages | RX: a component with state, markup and handlers. The Blood is generated |
| After a change | `draw` runs again, and the toolkit works out the new layout, drawing and accessibility for the scene, reusing what it can | the generated code sends a few edits for the rows that changed |
| Who knows what changed | the toolkit finds out by running your `draw` again | the generated app decides what to check and sends edits to the library |
| What is kept between updates | the toolkit's scene | every element, with its layout, drawing and accessibility records |
| What you can build | anything the toolkit offers, on desktop, iOS and the web | RX components with native layout, text, buttons and lists on macOS |
| If it can't do something | you write more Blood | it stops and names the problem |

Native contract checks build and run the generated app headlessly and inspect its retained UI.
The native examples include Todo, Tracker and Notes. Notes has a controlled editor and real typed storage host; its native headless workflow and public build pass, but an OS window was not measured.

## Try it

You need:

- a Mac with Xcode
- Blood 0.0.25 and its source at tag v0.0.25 (`427981f4d5a53da52eaa1f70b75170bd23c2de46`)
- Node 22.18 or newer, with npm, and git

```sh
export BLOOD_SRC=/path/to/blood-v0.0.25
export BLOOD_BIN="$HOME/.local/share/blood/0.0.25/blood"
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer

sh scripts/setup.sh     # fetch the RX compiler and npm packages
node scripts/build-app.mjs examples/todo/todo.rx build/todo
build/todo/app          # opens a window
build/todo/app check press "Remove Buy milk"   # no window: presses a visible button and prints the tree
```

`BLOOD_SRC` can point to a separate Blood checkout that has the tag, or to a plain export.
To make a plain export, run `git -C /path/to/blood-checkout archive v0.0.25 | tar -xf - -C "$BLOOD_SRC"`
with `BLOOD_SRC` set to an existing empty directory outside this repo.

The generated Blood is in `build/todo/apps/clots_app/generated.blood`. To print it without building:

```sh
node scripts/build-app.mjs examples/todo/todo.rx --print
```

The example uses the same [ready-made window](docs/library.md#the-ready-made-mac-window) as other
generated apps. It also has an offscreen mode for scripted input and PNGs.

[docs/layout.md](docs/layout.md) explains the directories.

## What works

The [RX engine](docs/engine.md) checks components, callbacks, actions, records, lists,
keyed projections and conditionals. Native primitives use explicit labels and controlled
events. Typed asynchronous host methods run on a worker; local list actions need no host.

- [Todo](examples/todo/todo.rx): native list and toggle.
- [Tracker](examples/tracker/README.md): native search, filters, list actions and assignment host.
- [Notes](examples/notes/README.md): native controlled editor, search, folders, drafts and typed persistent storage.
- [Kanban](examples/kanban/README.md): native dedicated drag/drop and keyboard alternatives with keyed row state.
- [Gallery](examples/gallery/README.md): native packaged images, checked dimensions, selection and retained texture lifecycle.

Run the native checks (no browser, no window) after setup:

```sh
sh scripts/check-native.sh
```

Current limits are in [GAPS.md](GAPS.md). Historical browser and stock parity
experiments remain in repository history rather than in the supported toolchain.

## Status

clots is an experiment. It is not affiliated with or endorsed by Blood, Solid or ReactiveScript.
It is built against Blood v0.0.25 and a November 2026 snapshot of the RX compiler. RX has moved on
since then, so current RX code may not work.

## Licence

MIT, see [LICENSE](LICENSE). Third-party licences are in [LICENSES.md](LICENSES.md).
