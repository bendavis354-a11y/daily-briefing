// The files and photos {{NAME}} attaches to a task of his own.
//
// They are uploaded to this page itself, which is as private as the page, so every device
// that opens it can show them. A photo is made smaller first. The page takes photos, PDFs
// and plain text; anything else belongs in Google Drive, with its link in the notes.
function makeFileBox(assets) {
  'use strict';
  var MOST = 10000000, SIDE = 1600;
  var KINDS = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv' };

  /** A photo at a size that is good to look at. Anything else stays as it is. */
  async function smaller(file) {
    if (!/^image\/(?!gif|svg)/.test(file.type) || (file.size < 400000 && /png|jpeg|webp/.test(file.type))) return file;
    try {
      var img = await createImageBitmap(file), by = Math.min(1, SIDE / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * by); c.height = Math.round(img.height * by);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      var blob = await new Promise(function (yes) { c.toBlob(yes, 'image/jpeg', 0.82); });
      return blob && (blob.size < file.size || !/png|jpeg|webp/.test(file.type)) ? new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
    } catch (e) { return file; }
  }
  var drive = ' Put it in Google Drive and paste its link in the notes.';
  return {
    /** Uploaded: { id, name, type, size }, or { problem } in words for him. */
    take: async function (file) {
      var box = await assets, f = await smaller(file), name = '“' + file.name + '”';
      var type = KINDS[(f.name.match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase()];
      if (!type) return { problem: name + ' is not a photo, a PDF or plain text, which is all this page can keep.' + drive };
      if (f.size > MOST) return { problem: name + ' is too big to keep here (' + (f.size / 1e6).toFixed(0) + ' MB).' + drive };
      try {
        var got = await box.upload(f, { type: type });
        return { id: got.id, name: f.name, type: type, size: f.size };
      } catch (e) {
        return { problem: e && e.code === 'quota_or_state' ? 'There is no room left for files on this page.' + drive : e && /unsupported_type|invalid_request|too_large/.test(e.code) ? name + ' cannot be kept here.' + drive : name + ' could not be kept just now. Try again in a minute.' };
      }
    },
    /** True once it is gone. */
    drop: async function (id) { try { await (await assets).delete(id); return true; } catch (e) { return false; } }
  };
}
