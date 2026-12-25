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
  return { fit: fit, outName: outName, chooseType: chooseType, savings: savings, humanSize: humanSize, qualityFor: qualityFor, hasAlpha: hasAlpha };
});
