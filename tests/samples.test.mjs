// The real recordings bundled for Stethoscope's recording mode: present, unchanged, and in the format the manifest states.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';

const dir = new URL('../apps/stethoscope/samples/', import.meta.url);
const man = JSON.parse(fs.readFileSync(new URL('manifest.json', dir), 'utf8'));

test('samples manifest: credit and licence are stated', () => {
  assert.match(man.credit, /MIMII/);
  assert.match(man.licence, /CC BY-SA 4\.0/);
  assert.deepEqual(man.tracks.map((t) => t.id), ['learn', 'faulty', 'normal', 'normal-fa']);
});

for (const t of man.tracks) {
  test(`samples: ${t.file} is 16-bit mono PCM at ${man.sampleRate} Hz, ${t.seconds} s, hash matches`, () => {
    const b = fs.readFileSync(new URL(t.file, dir));
    assert.equal(crypto.createHash('sha256').update(b).digest('hex'), t.sha256);
    assert.equal(b.toString('ascii', 0, 4), 'RIFF');
    assert.equal(b.readUInt16LE(20), 1);            // PCM
    assert.equal(b.readUInt16LE(22), 1);            // mono
    assert.equal(b.readUInt32LE(24), man.sampleRate);
    assert.equal(b.readUInt16LE(34), 16);
    assert.equal(b.readUInt32LE(40) / 2 / man.sampleRate, t.seconds);
    assert.equal(t.source.length * 10, t.seconds);  // one 10 s MIMII clip per source entry
  });
}

test('samples: the learning track is long enough for the full learn', () => {
  const cfg = JSON.parse(fs.readFileSync(new URL('../apps/stethoscope/config.json', import.meta.url), 'utf8'));
  assert.ok(man.learnSeconds >= cfg.learn.fitSeconds + cfg.learn.calSeconds);
});
