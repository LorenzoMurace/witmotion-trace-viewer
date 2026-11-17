// Checks the file readers and the time-axis rebuild. Run with: node tests/test_core.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const C = require('../src/core.js');

// 1) the sample recording parses to 1000 samples at 200 Hz with no dropouts
const b = fs.readFileSync(path.join(__dirname, '..', 'sample', 'sample-recording.wplay'));
const dev = C.parseFile(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), 'sample-recording.wplay')[0];
const d = C.buildDataset(dev, 'sample-recording.wplay');
assert.strictEqual(d.N, 1000);
assert.strictEqual(d.fs, 200);
assert.strictEqual(d.gaps.length, 0);
assert.ok(Math.abs(d.dur - 4.995) < 1e-9);

// 2) a simulated stream with bursty arrival and a 1 s dropout is rebuilt correctly
function synth(rate, seconds, drop) {
  const out = [], batches = [];
  for (let i = 0; i < rate * seconds; i++) { const t = i / rate; if (!(t >= drop[0] && t < drop[1])) out.push(t); }
  for (let k = 0; k < out.length; k += 8) {
    const n = Math.min(8, out.length - k);
    batches.push({ ms: Math.round(1.8e12 + (out[k + n - 1] + 0.005 + Math.random() * 0.04) * 1000), n });
  }
  return { batches, N: out.length };
}
const s = synth(200, 20, [5, 6]);
const tl = C.buildTimeline(s.batches, s.N);
assert.strictEqual(tl.fs, 200);
assert.strictEqual(tl.gaps.length, 1);
assert.ok(Math.abs(tl.gaps[0].dur - 1) < 0.1, 'dropout length ' + tl.gaps[0].dur);

// 3) the app's text format round-trips
const txt = 'time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)\r\n' +
  '2026-11-14T10:00:00.000\tS\t0\t0\t1\t0\t0\t0\t0\t0\t0\r\n2026-11-14T10:00:00.000\tS\t0\t0\t1\t0\t0\t0\t0\t0\t0\r\n';
const p = C.parseTxt(txt);
assert.strictEqual(p[0].data[0].length, 2);
assert.strictEqual(p[0].batches.length, 1);
console.log('core tests passed');
