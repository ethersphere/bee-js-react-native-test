#!/usr/bin/env node
// Bundle bee-js with Metro using the same config/conditions the device uses,
// then evaluate the bundle in Node with RN-shaped globals shimmed.
//
// This is one step closer to the device than scripts/probe-metro-resolution.mjs:
//   - resolution probe asks: "does Metro pick the right file?"
//   - bundle probe asks: "does the full bundle Metro generates actually
//     assemble and load without throwing in a JS engine?"
//
// Catches: Metro bundle assembly errors, transformation errors, the interop
// wrappers Metro generates around CJS↔ESM boundaries (the original
// cafe-utility module.mjs class of bug), module-init throws.
//
// Does NOT catch: Hermes-specific JS features (very rare for bee-js code),
// runtime behaviour against a real bee node (fetch/WS calls aren't made), or
// any native-module interactions. Only the emulator test answers those.

import Metro from 'metro';
import { getDefaultConfig } from 'expo/metro-config.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const platform = process.argv.find(a => a.startsWith('--platform='))?.split('=')[1] ?? 'android';

// Static entry that already exists in the tree — Metro's watcher needs to know
// about the file before it can hash it, so we don't generate it on the fly.
const entryPath = path.join(projectRoot, 'scripts', '_probe-entry.js');
const bundlePath = path.join(os.tmpdir(), `bee-js-probe-bundle-${process.pid}.js`);
process.on('exit', () => { try { fs.unlinkSync(bundlePath); } catch {} });

const t0 = Date.now();
console.log(`Bundling @ethersphere/bee-js entry for platform "${platform}"...`);

const config = getDefaultConfig(projectRoot);
// Expo's getDefaultConfig leaves watchFolders empty; without it Metro's
// file map has nothing to scan and every file resolves to "not watched".
config.watchFolders = [projectRoot];
await Metro.runBuild(config, {
  entry: entryPath,
  platform,
  dev: false,
  minify: false,
  sourceMap: false,
  out: bundlePath,
});

const tBundle = ((Date.now() - t0) / 1000).toFixed(1);
const bundleSize = (fs.statSync(bundlePath).size / 1024).toFixed(0);
console.log(`✓ Bundle assembled in ${tBundle}s (${bundleSize} kB)`);

// Evaluate the bundle in a fresh Node VM context with RN-shaped globals.
// Many bee-js modules touch global state at init time (e.g. TextEncoder,
// AbortController) — those exist in Node 18+. WebSocket/fetch are shimmed in
// case any module-init code captures references (no calls are made).
console.log('Evaluating bundle in Node VM with RN-shaped globals...');
const sandbox = {
  console,
  process,
  // RN globals
  __DEV__: false,
  global: undefined,         // set below to point at sandbox itself
  globalThis: undefined,     // ditto
  // Web/Node globals bee-js (and Metro's runtime) expect
  setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, clearImmediate,
  queueMicrotask,
  TextEncoder, TextDecoder,
  URL, URLSearchParams,
  AbortController, AbortSignal,
  fetch,
  Buffer,
  // bee-js internally requires('ws') → ws/browser.js → expects global WebSocket
  WebSocket: (await import('ws')).WebSocket,
};
sandbox.global = sandbox;
sandbox.globalThis = sandbox;

const code = fs.readFileSync(bundlePath, 'utf8');
const t1 = Date.now();
try {
  vm.runInNewContext(code, sandbox, { filename: bundlePath });
} catch (e) {
  console.error(`\n✗ Bundle eval failed: ${e.message}`);
  if (e.stack) console.error(e.stack.split('\n').slice(0, 5).join('\n'));
  process.exit(1);
}
const tEval = ((Date.now() - t1) / 1000).toFixed(2);
console.log(`✓ Bundle evaluated cleanly in ${tEval}s`);

console.log('\nAll checks passed.');
