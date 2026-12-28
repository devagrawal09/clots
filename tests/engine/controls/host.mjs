// Transport replies are stepped by the Solid oracle, not by a timer.
export function memoryHost() {
  const pending = new Map();
  let receipt = 0;
  return {
    api: {
      saveMemo(body) {
        const id = ++receipt;
        const reply = Promise.withResolvers();
        pending.set(id, {body, reply});
        return reply.promise;
      },
    },
    pending: () => [...pending].map(([id, {body}]) => [id, 'save', body]),
    reply(id, ok) {
      const job = pending.get(id);
      if (!job) throw Error(`No pending request ${id}`);
      pending.delete(id);
      if (ok) job.reply.resolve(id);
      else job.reply.reject(Error('save failed'));
    },
  };
}
