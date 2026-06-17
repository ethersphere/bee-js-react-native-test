#!/usr/bin/env node
// Installs the debug APK on the connected Android device, launches it,
// tails logcat for `BEE_JS_TEST:` sentinels emitted by App.tsx, and exits
// 0 if every test passed, non-zero otherwise.

import { spawn, spawnSync } from 'node:child_process';

const APP_ID = 'com.anonymous.beejsreactnativetest';
const APK_PATH = 'android/app/build/outputs/apk/debug/app-debug.apk';
const ACTIVITY = `${APP_ID}/.MainActivity`;
const PREFIX = 'BEE_JS_TEST:';
const TIMEOUT_MS = Number(process.env.TEST_TIMEOUT_MS) || 180000;

function runOrFail(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`${cmd} ${args.join(' ')} failed (exit ${r.status})`);
    process.exit(r.status ?? 1);
  }
}

console.log('Waiting for device...');
runOrFail('adb', ['wait-for-device']);

console.log(`Installing ${APK_PATH}...`);
runOrFail('adb', ['install', '-r', '-g', APK_PATH]);

console.log('Clearing logcat...');
runOrFail('adb', ['logcat', '-c']);

console.log(`Launching ${ACTIVITY}...`);
runOrFail('adb', ['shell', 'am', 'start', '-W', '-n', ACTIVITY]);

console.log(`Tailing logcat for "${PREFIX}" sentinels (timeout ${TIMEOUT_MS}ms)...\n`);
const logcat = spawn('adb', ['logcat', '-T', '1', '-v', 'time']);

// Liveness probes: if pidof returns empty, the app crashed during startup.
for (const delay of [3000, 8000, 15000]) {
  setTimeout(() => {
    const r = spawnSync('adb', ['shell', `pidof ${APP_ID} || echo NOPID`], { encoding: 'utf8' });
    const out = (r.stdout || '').trim();
    console.log(`[liveness +${delay}ms] pidof: ${out}`);
  }, delay);
}

const RING_SIZE = 4000;
const ring = [];
function remember(line) {
  ring.push(line);
  if (ring.length > RING_SIZE) ring.shift();
}

let timedOut = false;
const timer = setTimeout(() => {
  timedOut = true;
  logcat.kill();
}, TIMEOUT_MS);

let exitCode = 1;
let buffer = '';

logcat.stdout.on('data', chunk => {
  buffer += chunk.toString();
  let nl;
  while ((nl = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, nl);
    buffer = buffer.slice(nl + 1);
    remember(line);
    const idx = line.indexOf(PREFIX);
    if (idx < 0) continue;
    const payload = line.slice(idx + PREFIX.length).trim();
    console.log(`[app] ${payload}`);
    if (payload.startsWith('SUMMARY:') && / 0 failed\b/.test(payload)) {
      exitCode = 0;
    }
    if (payload === 'DONE') {
      clearTimeout(timer);
      logcat.kill();
    }
  }
});

logcat.on('close', () => {
  if (timedOut) {
    console.error(`\nTimeout after ${TIMEOUT_MS}ms — no DONE sentinel seen.`);
    console.error(`Captured logcat since launch (last ${ring.length} lines):`);
    console.error('────────────────────────────────────────');
    for (const line of ring) console.error(line);
    console.error('────────────────────────────────────────');
    console.error(`Process state for ${APP_ID}:`);
    spawnSync('adb', ['shell', `pidof ${APP_ID} || echo '(not running)'`], { stdio: 'inherit' });
    process.exit(2);
  }
  process.exit(exitCode);
});
