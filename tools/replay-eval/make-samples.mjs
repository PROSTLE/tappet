// node tools/replay-eval/make-samples.mjs <mimiiDir>
// Writes data/manifest.json for the eval (sorted clip names per machine) and builds the three demo tracks in
// apps/stethoscope/samples/ from MIMII fan id_00: normal clips 1-18 (learn, 180 s), abnormal clips 1-6,
// and the first two held-out normal listens of the eval (clips 25-30 and 19-24; see the note below). Audio bytes are copied, not changed.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import crypto from 'node:crypto';
const dir = process.argv[2];
if (!dir) { console.error('usage: node tools/replay-eval/make-samples.mjs <mimiiDir>'); process.exit(2); }
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`${file}: not a WAV`);
  let o = 12, fmt = null, data = null;
  while (o + 8 <= b.length) {
    const id = b.toString('ascii', o, o + 4), size = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { format: b.readUInt16LE(o + 8), channels: b.readUInt16LE(o + 10), rate: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) };
    if (id === 'data') data = b.subarray(o + 8, o + 8 + size);
    o += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error(`${file}: missing fmt or data`);
  if (fmt.format !== 1 || fmt.channels !== 1 || fmt.bits !== 16) throw new Error(`${file}: expected 16-bit mono PCM`);
  return { rate: fmt.rate, data };
}
function writeWav(file, rate, data) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}

const manifest = {};
for (const id of fs.readdirSync(dir).filter((d) => /^id_\d+$/.test(d)).sort()) {
  manifest[id] = {};
  for (const kind of ['normal', 'abnormal']) manifest[id][kind] = fs.readdirSync(path.join(dir, id, kind)).filter((f) => f.endsWith('.wav')).sort();
}
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1));

const M = manifest.id_00, plan = [
  { id: 'learn', label: 'Normal fan: clips 1–18, 3 min (used by Learn)', kind: 'normal', names: M.normal.slice(0, 18) },
  { id: 'faulty', label: 'Faulty fan: same machine, clips 1–6', kind: 'abnormal', names: M.abnormal.slice(0, 6) },
  // Both of the first two held-out normal listens are offered. Clips 19-24 were the committed demo track; the test run
  // (results/eval-test.json, h = 18) found it is one of the 2 false alarms in 20, so it stays, labelled, next to clips 25-30.
  { id: 'normal', label: 'Normal fan: clips 25–30 (never used for learning)', kind: 'normal', names: M.normal.slice(24, 30) },
  { id: 'normal-fa', label: 'Normal fan: clips 19–24 (never used for learning; Tappet raises a false alarm here)', kind: 'normal', names: M.normal.slice(18, 24) },
];
const out = path.join(repo, 'apps/stethoscope/samples'); fs.mkdirSync(out, { recursive: true });
const tracks = [];
let rate = null;
for (const t of plan) {
  if (t.names.length !== (t.id === 'learn' ? 18 : 6)) throw new Error(`${t.id}: wrong clip count ${t.names.length}`);
  const parts = t.names.map((n) => readWav(path.join(dir, 'id_00', t.kind, n)));
  for (const p of parts) { rate ??= p.rate; if (p.rate !== rate) throw new Error('mixed sample rates'); }
  const data = Buffer.concat(parts.map((p) => p.data)), file = `fan-id00-${t.id}.wav`;
  writeWav(path.join(out, file), rate, data);
  tracks.push({ id: t.id, label: t.label, file, seconds: data.length / 2 / rate, source: t.names.map((n) => `6_dB_fan/fan/id_00/${t.kind}/${n}`), sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(out, file))).digest('hex') });
}
const sm = {
  machine: 'MIMII fan id_00 (recording)', spot: 'recording, microphone channel 0', sampleRate: rate, learnSeconds: tracks[0].seconds,
  credit: 'Real recordings from the MIMII dataset (Purohit et al., 2019, Hitachi), industrial fan id_00 with real factory noise at +6 dB, channel 0 of 8. CC BY-SA 4.0. Audio is unchanged apart from keeping one channel and joining 10 s clips into one track.',
  licence: 'CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/), https://zenodo.org/records/3384388',
  tracks,
};
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(sm, null, 1));
console.log(JSON.stringify({ machines: Object.fromEntries(Object.entries(manifest).map(([k, v]) => [k, { normal: v.normal.length, abnormal: v.abnormal.length }])), tracks: tracks.map((t) => [t.file, t.seconds]) }));
