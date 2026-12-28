// node --conditions=browser examples/notes/hold-repro.mjs
import assert from "node:assert/strict";
import { action, createEffect, createMemo, createOptimistic, createRoot, createSignal, flush } from "solid-js";

await createRoot(async dispose => {
  try {
    const [folder, pick] = createSignal("A");
    const [saved, setSaved] = createSignal([]);
    const [guesses, clearGuesses] = createSignal(() => []);
    const [preview, setPreview] = createOptimistic(() => guesses());
    const frame = createMemo(() => [folder(), preview(), saved()]);
    createEffect(frame, () => {});
    const save = action(function* (id, reply) {
      setPreview(ids => [...ids, id]);
      try {
        yield reply;
        setSaved(ids => [...ids, id]);
      } catch { /* the older save fails */ }
      clearGuesses(ids => ids.filter(next => next !== id));
    });
    const check = async expected => {
      await new Promise(setImmediate);
      flush();
      assert.deepEqual(frame(), expected);
      console.log(JSON.stringify(frame()));
    };
    const a = Promise.withResolvers(), b = Promise.withResolvers();
    const first = save("A", a.promise);
    await check(["A", ["A"], []]);
    pick("B");
    await check(["B", ["A"], []]);
    const second = save("B", b.promise);
    await check(["B", ["A", "B"], []]);
    b.resolve();
    await check(["B", ["A", "B"], []]);
    pick("A"); // This pick waits even though the pick above did not.
    await check(["B", ["A", "B"], []]);
    a.reject(Error("A failed"));
    await Promise.all([first, second]);
    await check(["A", [], ["B"]]);
  } finally {
    dispose();
  }
});
