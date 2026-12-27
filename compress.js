/* Image compression helpers. Browser: window.Compress. Node: require('./compress.js'). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Compress = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var EXT = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' };
  /** scale (w,h) to fit inside maxW×maxH without enlarging; 0 means no limit */
  function fit(w, h, maxW, maxH) {
    var s = 1; if (maxW && w > maxW) s = Math.min(s, maxW / w); if (maxH && h > maxH) s = Math.min(s, maxH / h);
    return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)), scaled: s < 1 };
  }
  function outName(name, type, suffix) {
    var base = String(name || 'image').replace(/\.[^.\/\\]+$/, '').replace(/[\\\/:*?"<>|]+/g, '-') || 'image';
    return base + (suffix == null ? '-compressed' : suffix) + '.' + (EXT[type] || 'jpg');
  }
  /** pick output type: keep PNG for transparency when the user chose "auto" */
  function chooseType(inType, wanted, hasAlpha) {
    if (wanted && wanted !== 'auto') return wanted;
    if (inType === 'image/png' && hasAlpha) return 'image/webp';
    return 'image/jpeg';
  }
  function savings(before, after) { if (!before) return 0; return Math.round((1 - after / before) * 1000) / 10; }
  function humanSize(b) { return b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(2) + ' MB'; }
  /** binary-search quality so the encoded size is ≤ target bytes; encode(q) -> Promise<size> */
  function qualityFor(target, encode, lo, hi, steps) {
    lo = lo == null ? 0.3 : lo; hi = hi == null ? 0.95 : hi; steps = steps || 7;
    var best = null;
    function step(i, a, b) {
      if (i >= steps) return Promise.resolve(best || { q: a, size: null });
      var q = Math.round((a + b) / 2 * 100) / 100;
      return encode(q).then(function (size) { if (size <= target) { best = { q: q, size: size }; return step(i + 1, q, b); } return step(i + 1, a, q); });
    }
    return step(0, lo, hi);
  }
  /** true if any pixel alpha < 255 (RGBA byte array) */
  function hasAlpha(data) { for (var i = 3; i < data.length; i += 4) if (data[i] < 255) return true; return false; }

  /** Read the metadata a JPEG carries (camera, date, GPS). buf: ArrayBuffer or Uint8Array. */
  function readExif(buf) {
    var b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), out = { found: false };
    if (b[0] !== 0xFF || b[1] !== 0xD8) return out;
    var p = 2;
    while (p + 4 < b.length && b[p] === 0xFF) {
      var mk = b[p + 1], len = (b[p + 2] << 8) | b[p + 3];
      if (mk === 0xDA || len < 2) break;
      if (mk === 0xE1 && b[p + 4] === 0x45 && b[p + 5] === 0x78 && b[p + 6] === 0x69 && b[p + 7] === 0x66) return Object.assign(parseTiff(b, p + 10, p + 2 + len), { found: true });
      p += 2 + len;
    }
    return out;
  }
  function parseTiff(b, t, end) {
    var le = b[t] === 0x49, r16 = function (o) { return le ? b[t + o] | (b[t + o + 1] << 8) : (b[t + o] << 8) | b[t + o + 1]; };
    var r32 = function (o) { return le ? (b[t + o] | (b[t + o + 1] << 8) | (b[t + o + 2] << 16) | (b[t + o + 3] << 24)) >>> 0 : ((b[t + o] << 24) | (b[t + o + 1] << 16) | (b[t + o + 2] << 8) | b[t + o + 3]) >>> 0; };
    var SZ = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }, res = {};
    function ifd(off) {
      var tags = {}; if (!off || t + off + 2 > end) return tags; var n = r16(off);
      for (var i = 0; i < n && i < 500; i++) {
        var e = off + 2 + i * 12; if (t + e + 12 > end) break;
        var tag = r16(e), type = r16(e + 2), cnt = r32(e + 4), size = (SZ[type] || 1) * cnt, vo = size > 4 ? r32(e + 8) : e + 8;
        if (t + vo + size > end) continue;
        if (type === 2) { var s = ''; for (var k = 0; k < cnt; k++) { var c = b[t + vo + k]; if (!c) break; s += String.fromCharCode(c); } tags[tag] = s.trim(); }
        else if (type === 3) tags[tag] = r16(vo);
        else if (type === 4) tags[tag] = r32(vo);
        else if (type === 5) { var arr = []; for (var j = 0; j < cnt; j++) { var d = r32(vo + j * 8 + 4); arr.push(d ? r32(vo + j * 8) / d : 0); } tags[tag] = arr; }
      }
      return tags;
    }
    var i0 = ifd(r32(4));
    if (i0[0x010F]) res.make = i0[0x010F]; if (i0[0x0110]) res.model = i0[0x0110]; if (i0[0x0112]) res.orientation = i0[0x0112]; if (i0[0x0131]) res.software = i0[0x0131];
    var ex = i0[0x8769] ? ifd(i0[0x8769]) : {}; res.date = ex[0x9003] || i0[0x0132];
    if (!res.date) delete res.date;
    var g = i0[0x8825] ? ifd(i0[0x8825]) : {};
    if (g[2] && g[4] && g[2].length === 3 && g[4].length === 3) {
      var dms = function (a) { return a[0] + a[1] / 60 + a[2] / 3600; };
      res.gps = { lat: Math.round(dms(g[2]) * (g[1] === 'S' ? -1 : 1) * 1e6) / 1e6, lon: Math.round(dms(g[4]) * (g[3] === 'W' ? -1 : 1) * 1e6) / 1e6 };
    }
    return res;
  }
  /** One line about the private data a photo carries. */
  function privacyNote(x) {
    if (!x || !x.found) return 'No hidden metadata found.';
    var parts = []; if (x.gps) parts.push('the place it was taken (' + x.gps.lat + ', ' + x.gps.lon + ')'); if (x.make || x.model) parts.push('the camera (' + [x.make, x.model].filter(Boolean).join(' ') + ')'); if (x.date) parts.push('the date (' + x.date + ')');
    return parts.length ? 'The original contains ' + parts.join(', ') + '. The compressed copy does not.' : 'The original has some metadata. The compressed copy does not.';
  }
  var PRESETS = {
    whatsapp: { label: 'WhatsApp', type: 'image/jpeg', q: 0.8, maxW: 1600, maxH: 1600, target: 0 },
    web: { label: 'Website', type: 'image/webp', q: 0.75, maxW: 1920, maxH: 1920, target: 0 },
    email: { label: 'Email', type: 'image/jpeg', q: 0.75, maxW: 1280, maxH: 1280, target: 250 },
    instagram: { label: 'Instagram', type: 'image/jpeg', q: 0.85, maxW: 1080, maxH: 1350, target: 0 },
    form: { label: 'Government form (under 100 KB)', type: 'image/jpeg', q: 0.8, maxW: 1000, maxH: 1000, target: 95 },
    thumb: { label: 'Thumbnail', type: 'image/webp', q: 0.7, maxW: 400, maxH: 400, target: 0 }
  };
  /** File name from a pattern: {name} {n} {w} {h} {date}. */
  function rename(pattern, v) {
    var base = String(v.name || 'image').replace(/\.[^.\/\\]+$/, '');
    var s = String(pattern || '{name}-compressed').replace(/\{(name|n|w|h|date)\}/g, function (m, k) { return k === 'name' ? base : k === 'n' ? String(v.n || 1).padStart(String(v.total || 1).length, '0') : k === 'date' ? (v.date || '') : String(v[k] || ''); });
    s = s.replace(/[\\\/:*?"<>|]+/g, '-').trim() || 'image';
    return s + '.' + (EXT[v.type] || 'jpg');
  }
  /** Use the original when the new file is not smaller and the format did not change. */
  function keepSmaller(origSize, origType, outSize, outType) { return outSize >= origSize && origType === outType; }

  return { readExif: readExif, privacyNote: privacyNote, PRESETS: PRESETS, rename: rename, keepSmaller: keepSmaller, fit: fit, outName: outName, chooseType: chooseType, savings: savings, humanSize: humanSize, qualityFor: qualityFor, hasAlpha: hasAlpha };
});
