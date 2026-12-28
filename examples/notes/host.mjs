const seed = [
  { id: 11, folderId: 1, title: "Packing list", body: "Notebook, charger, and a warm layer.", pinned: false, updated: 3 },
  { id: 12, folderId: 1, title: "Weekend plans", body: "Visit the market.\nBring a basket.", pinned: true, updated: 1 },
  { id: 13, folderId: 1, title: "House plants", body: "Water the fern on Friday.", pinned: false, updated: 2 },
  { id: 21, folderId: 2, title: "Garden ideas", body: "Try herbs in the kitchen window.", pinned: false, updated: 4 },
  { id: 22, folderId: 2, title: "Reading corner", body: "Find a small lamp with a warm bulb.", pinned: false, updated: 5 },
];

export function memoryHost({ automatic = false } = {}) {
  let notes = structuredClone(seed);
  const folders = [{ id: 1, name: "Inbox" }, { id: 2, name: "Ideas" }];
  let nextNote = Math.max(...notes.map(n => n.id)) + 1;
  let nextFolder = 3;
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
    try {
      if (!ok) throw Error(`${request.kind} failed`);
      request.resolve(request.accept());
    } catch (error) {
      request.reject(error);
    }
  }

  function findNote(id) {
    const note = notes.find(n => n.id === id);
    if (!note) throw Error("That note does not exist.");
    return note;
  }

  return {
    api: {
      loadNotebook: () => ask("load", [], () => structuredClone({ folders, notes })),
      saveNote(id, title, body) {
        const updated = ++clock;
        return ask("save", [id, title, body], () => {
          const note = findNote(id);
          if (note.updated < updated) Object.assign(note, { title, body, updated });
          return updated;
        });
      },
      createNote: folderId => ask("createNote", [folderId], () => {
        if (!folders.some(f => f.id === folderId)) throw Error("That folder does not exist.");
        const note = { id: nextNote++, folderId, title: "", body: "", pinned: false, updated: ++clock };
        notes.push(note);
        return { ...note };
      }),
      pinNote: (id, pinned) => ask("pinNote", [id, pinned], () => {
        findNote(id).pinned = pinned;
      }),
      deleteNote: id => ask("deleteNote", [id], () => {
        findNote(id);
        notes = notes.filter(n => n.id !== id);
      }),
      createFolder: name => ask("createFolder", [name], () => {
        if (!name.trim()) throw Error("A folder needs a name.");
        const folder = { id: nextFolder++, name };
        folders.push(folder);
        return { ...folder };
      }),
    },
    pending: () => [...requests].map(([number, { kind, args }]) => [number, kind, ...args]),
    reply,
  };
}
