const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const C = require('../compress.js'), Z = require('../zip.js');

test('fit', () => {
  assert.deepEqual(C.fit(4000, 3000, 1600, 0), { w: 1600, h: 1200, scaled: true });
  assert.deepEqual(C.fit(800, 600, 1600, 1600), { w: 800, h: 600, scaled: false });
  assert.deepEqual(C.fit(1000, 4000, 1080, 1080), { w: 270, h: 1080, scaled: true });
});

test('names, types, sizes', () => {
  assert.equal(C.outName('IMG_2041.HEIC.jpg', 'image/webp'), 'IMG_2041.HEIC-compressed.webp');
  assert.equal(C.outName('a/b:c.png', 'image/jpeg', ''), 'a-b-c.jpg');
  assert.equal(C.chooseType('image/png', 'auto', true), 'image/webp');
  assert.equal(C.chooseType('image/png', 'auto', false), 'image/jpeg');
  assert.equal(C.savings(1000, 250), 75); assert.equal(C.humanSize(1536), '1.5 KB');
  assert.ok(C.hasAlpha(new Uint8Array([0, 0, 0, 255, 1, 1, 1, 128]))); assert.ok(!C.hasAlpha(new Uint8Array([0, 0, 0, 255])));
});

test('quality search hits target', async () => {
  const size = q => Promise.resolve(Math.round(200000 * q * q)); // fake encoder
  const r = await C.qualityFor(100000, size);
  assert.ok(r.size <= 100000 && r.q > 0.65 && r.q < 0.72, JSON.stringify(r));
});

test('zip with duplicate names is valid', () => {
  const z = Z.zip([{ name: 'a.jpg', data: new Uint8Array([1, 2, 3]) }, { name: 'a.jpg', data: 'x' }]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'z-')); fs.writeFileSync(path.join(dir, 'o.zip'), z);
  let ok = true; try { execFileSync('python3', ['-c', 'import zipfile']); } catch (e) { ok = false; }
  if (!ok) return;
  const names = execFileSync('python3', ['-c', 'import zipfile;z=zipfile.ZipFile("o.zip");assert z.testzip() is None;print(",".join(z.namelist()))'], { cwd: dir }).toString().trim();
  assert.equal(names, 'a.jpg,a-2.jpg');
});
