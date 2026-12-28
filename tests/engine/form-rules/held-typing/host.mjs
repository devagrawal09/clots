export function memoryHost() {
  const active = new Map();
  let serial = 0;
  return {
    api: {storeNote() {
      const job = Promise.withResolvers();
      active.set(++serial, job);
      return job.promise;
    }},
    pending: () => [...active.keys()].map(request => ({request, method: 'storeNote'})),
    reply(request) {
      const job = active.get(request);
      if (!job) throw Error(`Unknown request ${request}`);
      active.delete(request);
      job.resolve(1);
    },
  };
}
