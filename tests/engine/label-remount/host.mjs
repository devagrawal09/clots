// Reuse the ordinary app mount path with no host imports for this fixture.
export function memoryHost() {
  return {api: {}, pending: () => [], reply() { throw Error('AX fixture has no requests'); }};
}
