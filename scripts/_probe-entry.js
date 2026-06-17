// Entry point used by scripts/probe-metro-bundle.mjs to drive a Metro bundle
// of bee-js + its transitives. Imports + instantiates bee-js to exercise every
// module-init path that would run on the device; no network calls.
const beeJs = require('@ethersphere/bee-js');
if (!beeJs.Bee) throw new Error('bee-js Bee export missing');
new beeJs.Bee('http://10.0.2.2:1633');
console.log('bee-js loaded; exports = ' + Object.keys(beeJs).slice(0, 8).join(', ') + ', ...');
