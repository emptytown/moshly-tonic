// Module shapes for the essentia.js build files the engine imports.
declare module 'essentia.js/dist/essentia-wasm.web.js' {
  const factory: (opts?: Record<string, unknown>) => Promise<unknown>;
  export default factory;
}
declare module 'essentia.js/dist/essentia.js-core.es.js' {
  const Essentia: new (wasm: unknown) => unknown;
  export default Essentia;
}
