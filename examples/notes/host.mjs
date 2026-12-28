const seed = [
  { id: 11, folderId: 1, title: "Packing list", body: "Notebook, charger, and a warm layer.", pinned: false, updated: 3 },
  { id: 12, folderId: 1, title: "Weekend plans", body: "Visit the market.\nBring a basket.", pinned: true, updated: 1 },
  { id: 13, folderId: 1, title: "House plants", body: "Water the fern on Friday.", pinned: false, updated: 2 },
  { id: 21, folderId: 2, title: "Garden ideas", body: "Try herbs in the kitchen window.", pinned: false, updated: 4 },
  { id: 22, folderId: 2, title: "Reading corner", body: "Find a small lamp with a warm bulb.", pinned: false, updated: 5 },
];

export function memoryHost({ automatic = false } = {}) {
  let notes = structuredClone(seed);
  let sequence = 0;
  let clock = Math.max(...notes.map(n => n.updated));
  const requests = new Map();

  function ask(kind, args, accept) {
    const number = ++sequence;
    return new Promise((resolve, reject) => {
      requests.set(number, { kind, args, accept, resolve, reject });
      if (automatic) queueMicrotask(() => reply(number, true));
    });
  }

  function reply(number, ok) {
    const request = requests.get(number);
    if (!request) throw Error(`No pending request ${number}`);
    requests.delete(number);
    if (ok) request.resolve(request.accept());
    else request.reject(Error(`${request.kind} failed`));
  }

  return {
    api: {
      loadNotes: () => ask("load", [], () => structuredClone(notes)),
      saveNote(id, title, body) {
        const updated = ++clock;
        return ask("save", [id, title, body], () => {
          notes = notes.map(n => n.id === id && n.updated < updated ? { ...n, title, body, updated } : n);
          return updated;
        });
      },
    },
    pending: () => [...requests].map(([number, { kind, args }]) => [number, kind, ...args]),
    reply,
  };
}
