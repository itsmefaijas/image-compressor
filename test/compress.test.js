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

// Build a small JPEG with an EXIF block, big-endian or little-endian.
function exifJpeg({ le = true, make = 'Apple', model = 'iPhone 15', date = '2026:12:20 10:30:00', lat = [23, 35, 24], lon = [58, 24, 36], latRef = 'N', lonRef = 'E' } = {}) {
  const bytes = [], w16 = v => le ? bytes.push(v & 255, v >> 8 & 255) : bytes.push(v >> 8 & 255, v & 255);
  const w32 = v => le ? bytes.push(v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24 & 255) : bytes.push(v >>> 24 & 255, v >> 16 & 255, v >> 8 & 255, v & 255);
  const at = (o, v32) => { const b = le ? [v32 & 255, v32 >> 8 & 255, v32 >> 16 & 255, v32 >>> 24 & 255] : [v32 >>> 24 & 255, v32 >> 16 & 255, v32 >> 8 & 255, v32 & 255]; b.forEach((x, i) => bytes[o + i] = x); };
  bytes.push(...(le ? [0x49, 0x49] : [0x4D, 0x4D])); w16(42); w32(8);
  // IFD0: make, model, exif ptr, gps ptr
  const str = s => [...Buffer.from(s + '\0')];
  const ifd0 = 8, n0 = 4, data0 = ifd0 + 2 + n0 * 12 + 4;
  const makeB = str(make), modelB = str(model);
  const exifOff = data0 + makeB.length + modelB.length, gpsOff = exifOff + 2 + 12 + 4 + 20;
  w16(n0);
  w16(0x010F); w16(2); w32(makeB.length); w32(data0);
  w16(0x0110); w16(2); w32(modelB.length); w32(data0 + makeB.length);
  w16(0x8769); w16(4); w32(1); w32(exifOff);
  w16(0x8825); w16(4); w32(1); w32(gpsOff);
  w32(0); bytes.push(...makeB, ...modelB);
  const dateB = str(date); w16(1); w16(0x9003); w16(2); w32(dateB.length); w32(exifOff + 18); w32(0); bytes.push(...dateB);
  while (bytes.length < gpsOff) bytes.push(0);
  const gData = gpsOff + 2 + 4 * 12 + 4; w16(4);
  w16(1); w16(2); w32(2); bytes.push(latRef.charCodeAt(0), 0, 0, 0);
  w16(2); w16(5); w32(3); w32(gData);
  w16(3); w16(2); w32(2); bytes.push(lonRef.charCodeAt(0), 0, 0, 0);
  w16(4); w16(5); w32(3); w32(gData + 24);
  w32(0); for (const v of [...lat, ...lon]) { w32(v); w32(1); }
  const tiff = Buffer.from(bytes), app1 = Buffer.concat([Buffer.from('Exif\0\0'), tiff]);
  return new Uint8Array(Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE1, (app1.length + 2) >> 8, (app1.length + 2) & 255]), app1, Buffer.from([0xFF, 0xDA, 0, 2, 0xFF, 0xD9])]));
}

test('reads EXIF camera, date and GPS', () => {
  for (const le of [true, false]) {
    const x = C.readExif(exifJpeg({ le }));
    assert.equal(x.found, true); assert.equal(x.make, 'Apple'); assert.equal(x.model, 'iPhone 15'); assert.equal(x.date, '2026:12:20 10:30:00');
    assert.deepEqual(x.gps, { lat: 23.59, lon: 58.41 });
  }
  assert.deepEqual(C.readExif(exifJpeg({ latRef: 'S', lonRef: 'W' })).gps, { lat: -23.59, lon: -58.41 });
  assert.equal(C.readExif(new Uint8Array([0x89, 0x50, 0x4E, 0x47])).found, false);
  assert.match(C.privacyNote(C.readExif(exifJpeg())), /place it was taken \(23\.59, 58\.41\), the camera \(Apple iPhone 15\)/);
  assert.equal(C.privacyNote({ found: false }), 'No hidden metadata found.');
});

test('presets, rename, keep smaller', () => {
  assert.equal(C.PRESETS.form.target, 95);
  assert.equal(C.rename('{name}-{w}x{h}', { name: 'IMG_1.jpg', w: 1600, h: 1200, type: 'image/webp' }), 'IMG_1-1600x1200.webp');
  assert.equal(C.rename('shop-{n}', { name: 'x.png', n: 7, total: 120, type: 'image/jpeg' }), 'shop-007.jpg');
  assert.equal(C.rename('a/b', { name: 'x', type: 'image/png' }), 'a-b.png');
  assert.ok(C.keepSmaller(100, 'image/jpeg', 120, 'image/jpeg')); assert.ok(!C.keepSmaller(100, 'image/png', 120, 'image/webp'));
});

test('reads EXIF from a JPEG made by Pillow', () => {
  const x = C.readExif(fs.readFileSync(path.join(__dirname, 'fixtures', 'pillow-exif.jpg')));
  assert.deepEqual(x, { make: 'Samsung', model: 'Galaxy S24', orientation: 6, date: '2026:11:02 08:15:00', gps: { lat: 24.37, lon: 56.735 }, found: true });
});
