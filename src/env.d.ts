/// <reference types="vite/client" />
declare module 'essentia.js/dist/essentia-wasm.web.js' {
  const factory: (opts?: Record<string, unknown>) => Promise<unknown>;
  export default factory;
}
declare module 'essentia.js/dist/essentia.js-core.es.js' {
  const Essentia: new (wasm: unknown) => unknown;
  export default Essentia;
}
declare module '*.wasm?url' {
  const url: string;
  export default url;
}
