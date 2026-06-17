#!/usr/bin/env node
// Resolve packages with metro-resolver using the same conditions Expo configures
// for Android, then optionally `require()` each resolved file to surface
// runtime errors at module-eval time (the failure mode that previously caused
// `cafe-utility/module.mjs` to throw `Cannot read property 'Arrays' of undefined`
// during bundle load on the device).
//
// Fast feedback for "does Metro pick the right file, and does that file load?"
// without spinning up Gradle or an emulator.
//
// Usage:
//   node scripts/probe-metro-resolution.mjs                 # default package set
//   node scripts/probe-metro-resolution.mjs cafe-utility    # specific package(s)
//   node scripts/probe-metro-resolution.mjs --exec          # also try to load each resolved file
//   node scripts/probe-metro-resolution.mjs --platform=ios  # platform override (default: android)

import * as MetroResolver from 'metro-resolver';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const nodeModules = path.join(projectRoot, 'node_modules');

const args = process.argv.slice(2);
const exec = args.includes('--exec');
const platform = args.find(a => a.startsWith('--platform='))?.split('=')[1] ?? 'android';
const packages = args.filter(a => !a.startsWith('--'));

// Anything bee-js pulls in that has historically caused RN bundler issues.
const DEFAULT_PACKAGES = ['@ethersphere/bee-js', 'cafe-utility', 'axios', 'debug', 'ws', 'semver'];
const targets = packages.length ? packages : DEFAULT_PACKAGES;

function fileSystemLookup(p) {
  try {
    const st = fs.statSync(p);
    return { exists: true, type: st.isDirectory() ? 'd' : 'f', realPath: fs.realpathSync(p) };
  } catch {
    return { exists: false };
  }
}

// Mirror Expo's metro-config defaults for the requested platform.
const ctx = {
  originModulePath: path.join(projectRoot, 'index.ts'),
  nodeModulesPaths: [nodeModules],
  customResolverOptions: {},
  getPackage: p => JSON.parse(fs.readFileSync(p, 'utf8')),
  getPackageForModule: () => null,
  doesFileExist: p => fs.existsSync(p),
  fileSystemLookup,
  resolveAsset: () => null,
  sourceExts: ['js', 'mjs', 'cjs', 'json'],
  assetExts: new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']),
  mainFields: ['react-native', 'browser', 'main'],
  unstable_enablePackageExports: true,
  unstable_conditionNames: ['default'],
  unstable_conditionsByPlatform: { android: ['react-native'], ios: ['react-native'] },
  redirectModulePath: p => p,
  extraNodeModules: {},
  preferNativePlatform: true,
  allowHaste: false,
  disableHierarchicalLookup: false,
  resolveHasteModule: () => null,
  resolveHastePackage: () => null,
  isESMImport: false,
  dev: true,
};

const projectRequire = createRequire(path.join(projectRoot, 'index.ts'));

let problems = 0;

for (const pkg of targets) {
  // Skip packages that aren't installed — these are part of the default probe
  // set but won't be present once bee-js drops a transitive (e.g. axios).
  const pkgRoot = path.join(nodeModules, pkg);
  if (!fs.existsSync(pkgRoot)) {
    console.log(`· ${pkg} — not installed, skipped`);
    continue;
  }
  let resolved;
  try {
    resolved = MetroResolver.resolve(ctx, pkg, platform);
  } catch (e) {
    console.log(`✗ ${pkg} — resolve failed: ${e.message}`);
    problems++;
    continue;
  }
  if (resolved.type !== 'sourceFile') {
    console.log(`? ${pkg} → ${JSON.stringify(resolved)}`);
    continue;
  }
  const rel = path.relative(nodeModules, resolved.filePath);
  const ext = path.extname(resolved.filePath);
  const suspicious = ext === '.mjs';
  const tag = suspicious ? '⚠' : '✓';
  let line = `${tag} ${pkg} → ${rel}`;
  if (suspicious) line += '  (.mjs — verify default-import interop works at runtime)';

  if (exec) {
    try {
      projectRequire(resolved.filePath);
      line += '  [loaded OK]';
    } catch (e) {
      line += `  [LOAD FAILED: ${e.message}]`;
      problems++;
    }
  }
  console.log(line);
}

if (problems) {
  console.error(`\n${problems} issue(s) found.`);
  process.exit(1);
}
