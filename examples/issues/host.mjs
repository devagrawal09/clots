const makeIssue = (id, long = false) => ({
  id,
  title: (id % 2 ? `issue ${id}` : `task ${id}`) + (long ? " — a long title with details that wrap onto more than one line" : ""),
  assignee: id % 2 ? "" : "alex",
});

export function memoryHost({ count = 120, automatic = false } = {}) {
  let nextIssue = count + 1;
  let nextRequest = 0;
  const requests = new Map();

  function ask(name, args, answer) {
    const id = ++nextRequest;
    return new Promise((resolve, reject) => {
      requests.set(id, { name, args, answer, resolve, reject });
      if (automatic) queueMicrotask(() => reply(id));
    });
  }

  function reply(id, ok = true, wrong = false) {
    const request = requests.get(id);
    if (!request) throw Error(`No pending request ${id}`);
    requests.delete(id);
    if (!ok) request.reject(Error(`${request.name} failed`));
    else if (wrong && request.name === "assign") request.resolve("wrong owner");
    else request.resolve(request.answer());
  }

  return {
    api: {
      loadIssues: () => ask("load", [], () => Array.from({ length: count }, (_, i) => makeIssue(i + 1, i % 4 === 2))),
      newIssue: () => ask("new", [], () => makeIssue(nextIssue++)),
      assignIssue: id => ask("assign", [id], () => "sam"),
    },
    pending: () => [...requests].map(([id, { name, args }]) => [id, name, ...args]),
    reply,
  };
}
