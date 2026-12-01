/**
 * MCore: the Moshly audio and music analysis engine (source: emptytown/moshly-modules, modules/MCore). One core, one bridge per app.
 *   core/            the shared base
 *   bridges/tonic/   Tonic: a region of a file, analysed at once
 *   bridges/hz/      Hz: real time, block by block
 * Import the core and the bridge your app needs; the bridges are also here as namespaces.
 */
export * from './core';
export * as tonic from './bridges/tonic';
export * as hz from './bridges/hz';
