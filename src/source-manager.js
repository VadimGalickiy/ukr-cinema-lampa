/* UKR Cinema — local user-managed source registry. No account or remote sync. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.UKRCinemaSources = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var STORAGE_KEY = 'ukrcinema.sources.v1';

  function cleanName(value) {
    return String(value || '').replace(/[\x00-\x1f\x7f<>]/g, '').trim().slice(0, 80);
  }

  function cleanUrl(value) {
    var url = String(value || '').trim();
    if (!url || url.length > 2048 || /[\x00-\x20\x7f]/.test(url)) throw new Error('Некоректна адреса джерела');
    if (!/^https?:\/\//i.test(url)) throw new Error('Дозволені лише HTTP або HTTPS адреси');
    if (/[<>"'`]/.test(url)) throw new Error('Адреса містить недопустимі символи');
    var authority = url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
    if (!authority || authority.indexOf('@') >= 0) throw new Error('Адреса не повинна містити логін або пароль');
    return url;
  }

  function createStorage(storage) {
    return {
      load: function () {
        try {
          var raw = storage && storage.getItem(STORAGE_KEY);
          var parsed = raw ? JSON.parse(raw) : [];
          return Array.isArray(parsed) ? parsed : [];
        } catch (ignore) { return []; }
      },
      save: function (items) {
        if (!storage || typeof storage.setItem !== 'function') return false;
        try { storage.setItem(STORAGE_KEY, JSON.stringify(items)); return true; }
        catch (ignore) { return false; }
      }
    };
  }

  function createManager(storage, clock) {
    var adapter = createStorage(storage);
    var now = typeof clock === 'function' ? clock : function () { return Date.now(); };
    var items = adapter.load().filter(function (item) {
      return item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.url === 'string';
    }).slice(0, 100);

    function list() { return items.map(function (item) { return { id: item.id, name: item.name, url: item.url, addedAt: item.addedAt }; }); }
    function add(name, url) {
      var safeName = cleanName(name);
      var safeAddress = cleanUrl(url);
      if (!safeName) throw new Error('Вкажіть назву джерела');
      if (items.length >= 100) throw new Error('Досягнуто ліміт у 100 джерел');
      var duplicate = items.some(function (item) { return item.url.toLowerCase() === safeAddress.toLowerCase(); });
      if (duplicate) throw new Error('Таке джерело вже додано');
      var item = { id: 'src-' + now().toString(36) + '-' + (items.length + 1), name: safeName, url: safeAddress, addedAt: now() };
      items.push(item);
      adapter.save(items);
      return { id: item.id, name: item.name, url: item.url, addedAt: item.addedAt };
    }
    function remove(id) {
      var before = items.length;
      items = items.filter(function (item) { return item.id !== String(id); });
      if (items.length !== before) adapter.save(items);
      return items.length !== before;
    }
    return { list: list, add: add, remove: remove };
  }

  return { createManager: createManager, cleanUrl: cleanUrl, cleanName: cleanName, storageKey: STORAGE_KEY };
}));
