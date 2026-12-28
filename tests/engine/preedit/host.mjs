export function memoryHost() {
  const request = Promise.withResolvers();
  return {api:{delay:()=>request.promise}, finish:()=>request.resolve()};
}
