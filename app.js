(function () {
  'use strict';
  var C = window.Compress, $ = function (id) { return document.getElementById(id); }, items = [];
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function loadImage(file) { return new Promise(function (res, rej) { var url = URL.createObjectURL(file), img = new Image(); img.onload = function () { res({ img: img, url: url }); }; img.onerror = function () { rej(new Error('Cannot read ' + file.name)); }; img.src = url; }); }
  function encode(canvas, type, q) { return new Promise(function (res) { canvas.toBlob(function (b) { res(b); }, type, q); }); }
  function add(files) {
    Array.prototype.forEach.call(files, function (f) {
      if (!/^image\//.test(f.type)) return; var it = { file: f, out: null }; items.push(it);
      if (f.type === 'image/jpeg' && f.arrayBuffer) f.arrayBuffer().then(function (b) { it.exif = C.readExif(b); draw(); }).catch(function () {});
    });
    draw(); $('run').disabled = !items.length;
  }
  function draw() {
    var box = $('files'); box.textContent = ''; var before = 0, after = 0;
    items.forEach(function (it, i) {
      var row = el('div', 'file'), img = el('img'); img.alt = ''; img.src = it.out ? it.out.url : (it.preview || (it.preview = URL.createObjectURL(it.file)));
      var info = el('div'); info.appendChild(el('strong', null, it.file.name)); info.appendChild(el('div', 'note', C.humanSize(it.file.size) + (it.out ? ' → ' + C.humanSize(it.out.blob.size) + ' · ' + it.out.w + '×' + it.out.h : '')));
      if (it.out) { var s = C.savings(it.file.size, it.out.blob.size); info.appendChild(el('div', s > 0 ? 'good' : 'bad', s > 0 ? s + '% smaller' : 'No saving: keep the original')); before += it.file.size; after += it.out.blob.size; }
      if (it.error) info.appendChild(el('div', 'bad', it.error));
      if (it.exif && it.exif.found) info.appendChild(el('div', it.exif.gps ? 'priv warn' : 'priv', C.privacyNote(it.exif)));
      if (it.out && it.out.kept) info.appendChild(el('div', 'note', 'Download gives you the original, which is already smaller.'));
      var act = el('div');
      if (it.out) { var d = el('a', null, 'Download'); d.href = it.out.url; d.download = it.out.name; act.appendChild(d); var c = el('button', null, 'Compare'); c.type = 'button'; c.onclick = function () { compare(it); }; act.appendChild(document.createTextNode(' ')); act.appendChild(c); }
      row.appendChild(img); row.appendChild(info); row.appendChild(act); box.appendChild(row);
    });
    $('total').textContent = after ? 'Total ' + C.humanSize(before) + ' → ' + C.humanSize(after) + ' (' + C.savings(before, after) + '% smaller)' : items.length ? items.length + ' photo(s) ready' : '';
    $('zip').disabled = !items.some(function (x) { return x.out; });
  }
  function process(it) {
    return loadImage(it.file).then(function (L) {
      var size = C.fit(L.img.naturalWidth || L.img.width, L.img.naturalHeight || L.img.height, +$('maxW').value || 0, +$('maxH').value || 0);
      var cv = document.createElement('canvas'); cv.width = size.w; cv.height = size.h; var ctx = cv.getContext('2d');
      var alpha = false;
      if (it.file.type === 'image/png') { ctx.drawImage(L.img, 0, 0, size.w, size.h); try { alpha = C.hasAlpha(ctx.getImageData(0, 0, size.w, size.h).data); } catch (e) {} }
      var type = C.chooseType(it.file.type, $('type').value, alpha);
      ctx.clearRect(0, 0, size.w, size.h);
      if (type === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size.w, size.h); }
      ctx.drawImage(L.img, 0, 0, size.w, size.h);
      var target = (+$('target').value || 0) * 1024, q = +$('q').value;
      var pick = target && type !== 'image/png' ? C.qualityFor(target, function (qq) { return encode(cv, type, qq).then(function (b) { return b.size; }); }).then(function (r) { return r.q; }) : Promise.resolve(q);
      return pick.then(function (qq) { return encode(cv, type, qq); }).then(function (blob) {
        if (it.out) URL.revokeObjectURL(it.out.url);
        var idx = items.indexOf(it) + 1, nm = C.rename($('pattern').value, { name: it.file.name, n: idx, total: items.length, w: size.w, h: size.h, type: type, date: new Date().toISOString().slice(0, 10) });
        var kept = $('keepOrig').checked && C.keepSmaller(it.file.size, it.file.type, blob.size, type) && !size.scaled;
        if (kept) { blob = it.file; nm = C.rename($('pattern').value, { name: it.file.name, n: idx, total: items.length, w: size.w, h: size.h, type: it.file.type, date: new Date().toISOString().slice(0, 10) }); }
        it.out = { blob: blob, url: URL.createObjectURL(blob), w: size.w, h: size.h, name: nm, orig: L.url, kept: kept };
      });
    }).catch(function (e) { it.error = e.message; });
  }
  function compare(it) {
    $('cmpBox').hidden = false; $('cmpBefore').src = it.out.orig; $('cmpAfter').src = it.out.url;
    $('cmpAfter').style.width = $('compare').clientWidth + 'px'; $('slider').value = 50; $('cmpAfterWrap').style.width = '50%';
  }
  $('slider').addEventListener('input', function () { $('cmpAfterWrap').style.width = $('slider').value + '%'; });
  $('run').onclick = function () { $('run').disabled = true; $('run').textContent = 'Working…'; items.reduce(function (p, it) { return p.then(function () { return process(it); }).then(draw); }, Promise.resolve()).then(function () { $('run').disabled = false; $('run').textContent = 'Compress'; }); };
  $('zip').onclick = function () {
    Promise.all(items.filter(function (x) { return x.out; }).map(function (x) { return x.out.blob.arrayBuffer().then(function (b) { return { name: x.out.name, data: new Uint8Array(b) }; }); }))
      .then(function (files) { var a = el('a'); a.href = URL.createObjectURL(new Blob([window.Zip.zip(files)], { type: 'application/zip' })); a.download = 'compressed-photos.zip'; a.click(); });
  };
  $('clear').onclick = function () { items = []; $('cmpBox').hidden = true; draw(); $('run').disabled = true; };
  $('q').addEventListener('input', function () { $('qOut').textContent = $('q').value; });
  Object.keys(C.PRESETS).forEach(function (k) {
    var p = C.PRESETS[k], b = el('button', null, p.label); b.type = 'button'; b.dataset.k = k;
    b.onclick = function () { $('type').value = p.type; $('q').value = p.q; $('qOut').textContent = p.q; $('maxW').value = p.maxW; $('maxH').value = p.maxH; $('target').value = p.target || '';
      Array.prototype.forEach.call($('presets').children, function (x) { x.setAttribute('aria-pressed', String(x === b)); }); };
    $('presets').appendChild(b);
  });
  document.addEventListener('paste', function (e) {
    var fl = []; Array.prototype.forEach.call((e.clipboardData && e.clipboardData.items) || [], function (x) { if (x.kind === 'file') { var f = x.getAsFile(); if (f) fl.push(f); } });
    if (fl.length) add(fl);
  });
  $('file').addEventListener('change', function () { add($('file').files); $('file').value = ''; });
  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (e) { drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (e) { drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (ev) { if (ev.dataTransfer) add(ev.dataTransfer.files); });
  drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } });
})();
