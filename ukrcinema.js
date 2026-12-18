/* UKR Cinema for Lampa — free, local-first plugin.
 * v0.2.0 | Original implementation; no analytics, accounts, ads or remote code.
 * Supports user-added M3U playlists, JSON catalog/API endpoints and direct media URLs.
 * Website bookmarks are saved for a future site-specific adapter; arbitrary scraping is not attempted.
 */
(function () {
    'use strict';

    var PLUGIN = 'ukr_cinema';
    var VERSION = '0.2.0';
    var STORE_KEY = 'ukr_cinema_sources_v1';
    var MAX_SOURCES = 100;
    var MAX_ITEMS = 5000;

    if (window.ukr_cinema_loaded) return;
    window.ukr_cinema_loaded = true;

    function notify(message) {
        if (window.Lampa && Lampa.Noty && Lampa.Noty.show) Lampa.Noty.show(message);
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function validUrl(value) {
        var url = String(value || '').replace(/^\s+|\s+$/g, '');
        return /^https?:\/\//i.test(url) && !/[\u0000-\u001f\u007f]/.test(url) && url.length <= 2048;
    }

    function readSources() {
        var list = Lampa.Storage.get(STORE_KEY, []);
        return Object.prototype.toString.call(list) === '[object Array]' ? list : [];
    }

    function writeSources(list) {
        Lampa.Storage.set(STORE_KEY, list.slice(0, MAX_SOURCES));
    }

    function addSource(name, type, url) {
        var list = readSources();
        name = String(name || '').replace(/^\s+|\s+$/g, '').slice(0, 80);
        url = String(url || '').replace(/^\s+|\s+$/g, '');
        if (!name) throw new Error('Вкажіть назву джерела');
        if (!validUrl(url)) throw new Error('Потрібне коректне HTTP або HTTPS посилання');
        if (list.length >= MAX_SOURCES) throw new Error('Досягнуто ліміту джерел');
        if (list.some(function (item) { return item.url === url; })) throw new Error('Таке посилання вже додано');
        if (['m3u', 'json', 'direct', 'website'].indexOf(type) < 0) throw new Error('Невідомий тип джерела');
        list.push({ id: String(new Date().getTime()) + '_' + String(list.length), name: name, type: type, url: url });
        writeSources(list);
    }

    function removeSource(id) {
        writeSources(readSources().filter(function (item) { return item.id !== id; }));
    }

    function request(url, success, fail) {
        if (!validUrl(url)) { fail('Некоректне посилання'); return; }
        try {
            var network = new Lampa.Reguest();
            network.get(url, function (data) { success(data); }, function (error) {
                fail(error && error.status ? 'HTTP ' + error.status : 'Не вдалося завантажити джерело');
            });
        } catch (error) {
            fail('Помилка мережевого запиту');
        }
    }

    function parseM3U(text) {
        var lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
        var items = [];
        var pending = {};
        lines.forEach(function (line) {
            line = line.replace(/^\s+|\s+$/g, '');
            if (!line) return;
            if (line.indexOf('#EXTINF:') === 0) {
                var comma = line.indexOf(',');
                pending.title = comma >= 0 ? line.substring(comma + 1).replace(/^\s+|\s+$/g, '') : 'Без назви';
                var logo = line.match(/tvg-logo="([^"]+)"/i);
                var group = line.match(/group-title="([^"]+)"/i);
                pending.poster = logo ? logo[1] : '';
                pending.group = group ? group[1] : '';
            } else if (line.charAt(0) !== '#') {
                if (validUrl(line)) items.push({ title: pending.title || line, url: line, poster: pending.poster || '', group: pending.group || '' });
                pending = {};
            }
        });
        return items.slice(0, MAX_ITEMS);
    }

    function normalizeJson(data) {
        if (typeof data === 'string') data = JSON.parse(data);
        var list = Object.prototype.toString.call(data) === '[object Array]' ? data :
            (data && (data.results || data.items || data.data || data.videos || data.channels));
        if (list && !Array.isArray(list) && list.items) list = list.items;
        if (!Array.isArray(list)) throw new Error('JSON має містити масив items, results, data, videos або channels');
        return list.slice(0, MAX_ITEMS).map(function (item) {
            var url = item && (item.url || item.file || item.stream || item.video || item.src || item.link);
            var title = item && (item.title || item.name || item.label || item.filename);
            var poster = item && (item.poster || item.image || item.cover || item.thumbnail);
            if (!validUrl(url)) return null;
            return { title: String(title || url), url: url, poster: validUrl(poster) ? poster : '' };
        }).filter(Boolean);
    }

    function play(item) {
        if (!item || !validUrl(item.url)) { notify('UKR Cinema: недійсне посилання на відео'); return; }
        try {
            Lampa.Player.play({ url: item.url, title: item.title || 'UKR Cinema' });
        } catch (error) {
            notify('Не вдалося передати посилання програвачу Lampa');
        }
    }

    function openItems(title, items) {
        var html = $('<div class="ukrc-list"></div>');
        if (!items.length) html.append('<div class="broadcast__text">У джерелі не знайдено прямих відеопосилань.</div>');
        items.forEach(function (item, index) {
            var row = $('<div class="selector ukrc-item" style="padding:1em;border-bottom:1px solid rgba(255,255,255,.1)"><div style="font-size:1.05em">' + escapeHtml(item.title) + '</div><div style="opacity:.55;font-size:.8em;margin-top:.3em">' + escapeHtml(item.group || item.url) + '</div></div>');
            row.on('hover:enter', function () { play(item); });
            html.append(row);
        });
        Lampa.Modal.open({
            title: title,
            html: html,
            size: 'large',
            onBack: function () { Lampa.Modal.close(); }
        });
    }

    function loadSource(source) {
        if (source.type === 'direct') { play({ title: source.name, url: source.url }); return; }
        if (source.type === 'website') {
            notify('Це закладка сайту. Для пошуку відео потрібен окремий сумісний адаптер сайту.');
            return;
        }
        notify('Завантажую: ' + source.name);
        request(source.url, function (data) {
            try {
                var items = source.type === 'm3u' ? parseM3U(data) : normalizeJson(data);
                openItems(source.name, items);
            } catch (error) {
                notify('UKR Cinema: ' + (error.message || 'Не вдалося розібрати джерело'));
            }
        }, function (error) { notify('UKR Cinema: ' + error); });
    }

    function inputEdit(title, value, callback) {
        if (Lampa.Input && Lampa.Input.edit) {
            Lampa.Input.edit({ title: title, value: value || '', free: true, nosave: true }, callback);
        } else notify('У цій версії Lampa немає клавіатури введення');
    }

    function addSourceFlow() {
        Lampa.Select.show({
            title: 'Тип джерела',
            items: [
                { title: 'M3U / IPTV плейлист', type: 'm3u' },
                { title: 'JSON каталог або API', type: 'json' },
                { title: 'Пряме посилання на відео', type: 'direct' },
                { title: 'Сайт-закладка (адаптер пізніше)', type: 'website' }
            ],
            onSelect: function (selected) {
                if (Lampa.Select && Lampa.Select.close) Lampa.Select.close();
                var type = selected.type;
                inputEdit('Назва джерела', '', function (name) {
                    if (!name) return;
                    inputEdit('HTTP(S) посилання', '', function (url) {
                        try { addSource(name, type, url); notify('Джерело додано'); renderPanel(); }
                        catch (error) { notify('UKR Cinema: ' + error.message); }
                    });
                });
            }
        });
    }

    function manageSource(source) {
        Lampa.Select.show({
            title: source.name,
            items: [
                { title: 'Відкрити джерело', action: 'open' },
                { title: 'Видалити джерело', action: 'remove' }
            ],
            onSelect: function (item) {
                if (Lampa.Select && Lampa.Select.close) Lampa.Select.close();
                if (item.action === 'open') loadSource(source);
                if (item.action === 'remove') {
                    removeSource(source.id);
                    notify('Джерело видалено');
                    renderPanel();
                }
            }
        });
    }

    function renderPanel() {
        var panel = $('#ukr-cinema-panel');
        if (!panel.length) return;
        panel.empty();
        var list = readSources();
        var add = $('<div class="selector ukrc-action" style="padding:1.1em;border-bottom:1px solid rgba(255,255,255,.12)"><b>＋ Додати джерело</b></div>');
        add.on('hover:enter', addSourceFlow);
        panel.append(add);
        if (!list.length) panel.append('<div class="broadcast__text" style="padding:1em">Поки немає джерел. Додайте M3U-плейлист, JSON API або пряме посилання.</div>');
        list.forEach(function (source) {
            var labels = { m3u: 'M3U плейлист', json: 'JSON / API', direct: 'Пряме відео', website: 'Сайт-закладка' };
            var row = $('<div class="selector ukrc-item" style="padding:1em;border-bottom:1px solid rgba(255,255,255,.1)"><div style="font-size:1.05em">' + escapeHtml(source.name) + '</div><div style="opacity:.55;font-size:.8em;margin-top:.3em">' + escapeHtml(labels[source.type] || source.type) + '</div></div>');
            row.on('hover:enter', function () { manageSource(source); });
            panel.append(row);
        });
    }

    function Panel(object) {
        var html = $('<div id="ukr-cinema-panel" class="ukrc-panel"></div>');
        this.create = function () { renderPanel(); return this.render(); };
        this.render = function () { return html; };
        this.start = function () { renderPanel(); };
        this.stop = function () {};
        this.pause = function () {};
        this.destroy = function () { html.remove(); };
        this.back = function () { Lampa.Activity.backward(); };
    }

    function openPanel() {
        if (!Lampa.Component.get(PLUGIN + '_panel')) Lampa.Component.add(PLUGIN + '_panel', Panel);
        Lampa.Activity.push({ url: '', title: 'UKR Cinema', component: PLUGIN + '_panel', page: 1 });
    }

    function init() {
        if (init.done) return;
        init.done = true;
        Lampa.Lang.add({
            ukrc_title: { uk: 'UKR Cinema', en: 'UKR Cinema', ru: 'UKR Cinema' }
        });

        Lampa.SettingsApi.addComponent({
            component: PLUGIN,
            name: 'UKR Cinema',
            icon: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 4h16v3H4zm0 6h16v3H4zm0 6h16v3H4z"/></svg>'
        });
        Lampa.SettingsApi.addParam({
            component: PLUGIN,
            param: { name: PLUGIN + '_open', type: 'button' },
            field: { name: 'Відкрити UKR Cinema', description: 'Керування власними джерелами відео' },
            onChange: openPanel
        });

        var menu = $('<li class="menu__item selector"><div class="menu__ico"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 4h16v3H4zm0 6h16v3H4zm0 6h16v3H4z"/></svg></div><div class="menu__text">UKR Cinema</div></li>');
        menu.on('hover:enter', openPanel);
        if ($('.menu .menu__list').eq(0).length) $('.menu .menu__list').eq(0).append(menu);
        console.log('[UKR Cinema] initialized v' + VERSION);
    }

    function bootstrap() {
        if (!window.Lampa || !Lampa.Listener) return;
        if (window.appready) init();
        else Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') init();
        });
    }

    bootstrap();
})();
