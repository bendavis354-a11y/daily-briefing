// The files and photos Ben attaches to a task of his own.
//
// Each is kept in this browser as it is. Once his ticks count everywhere it is also kept,
// encrypted like them, in pieces beside them (sync.js), so his other devices can open it.
// That place is meant for small things: a photo is made smaller first, and what is still
// too big belongs in Google Drive, with its link in the notes.
function makeFileBox(env) {
  'use strict';
  var MOST = 1500000, SIDE = 1600;

  function open() {
    return new Promise(function (yes, no) {
      var ask = env.indexedDB.open('briefing-files', 1);
      ask.onupgradeneeded = function () { ask.result.createObjectStore('files'); };
      ask.onsuccess = function () { yes(ask.result); };
      ask.onerror = function () { no(ask.error); };
    });
  }
  function ask(mode, what) {
    return open().then(function (db) {
      return new Promise(function (yes, no) {
        var deal = db.transaction('files', mode), req = what(deal.objectStore('files'));
        deal.oncomplete = function () { db.close(); yes(req.result); };
        deal.onerror = deal.onabort = function () { db.close(); no(deal.error); };
      });
    });
  }
  /** A photo at a size that is good to look at. Anything else stays as it is. */
  async function smaller(file) {
    if (!/^image\/(?!gif|svg)/.test(file.type) || file.size < 400000) return file;
    try {
      var img = await createImageBitmap(file), by = Math.min(1, SIDE / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * by); c.height = Math.round(img.height * by);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      var blob = await new Promise(function (yes) { c.toBlob(yes, 'image/jpeg', 0.82); });
      return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
    } catch (e) { return file; }
  }
  return {
    /** Ready to be kept: { id, name, type, size, bytes }, or { problem } in words for him. */
    take: async function (file) {
      var f = await smaller(file);
      if (f.size > MOST) return { problem: '“' + file.name + '” is too big to keep here (' + (f.size / 1e6).toFixed(1) + ' MB). Put it in Google Drive and paste its link in the notes.' };
      return { id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name: f.name, type: f.type, size: f.size, bytes: await f.arrayBuffer() };
    },
    put: function (id, bytes) { return ask('readwrite', function (s) { return s.put(bytes, id); }); },
    get: function (id) { return ask('readonly', function (s) { return s.get(id); }).catch(function () { return undefined; }); },
    drop: function (id) { return ask('readwrite', function (s) { return s.delete(id); }).catch(function () {}); },
    ids: function () { return ask('readonly', function (s) { return s.getAllKeys(); }).catch(function () { return []; }); }
  };
}
