// The essentia "web" WASM glue is compiled for a window context and reads document.currentScript
// unconditionally, which does not exist in a Worker. This stub is imported first so that read is harmless.
// It is deliberately tiny: the glue only ever touches `currentScript` and `title` when we pass our own locateFile.
const g = globalThis as unknown as { document?: unknown };
g.document ??= { currentScript: null, title: '' };
export {};
