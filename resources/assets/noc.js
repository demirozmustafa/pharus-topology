/* Pharus NOC – otomatik yenilenen duvar ekranı */
(function () {
    'use strict';
    var cfg = JSON.parse(document.getElementById('noc-config').textContent);
    var $ = function (id) { return document.getElementById(id); };
    var lastOk = 0, HKEY = 'pt-noc-history', hist = [];
    try { hist = JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch (e) { hist = []; }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function ago(ts) {
        var d = new Date(String(ts).replace(' ', 'T'));
        if (isNaN(d)) { return ''; }
        var m = Math.round((Date.now() - d.getTime()) / 60000);
        if (m < 1) { return 'şimdi'; }
        if (m < 60) { return m + ' dk'; }
        if (m < 1440) { return Math.floor(m / 60) + ' sa'; }
        return Math.floor(m / 1440) + ' gün';
    }
    function tick() {
        var now = new Date();
        $('noc-clock').textContent = now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
        $('noc-date').textContent = now.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
        var stale = lastOk && (Date.now() - lastOk) > cfg.refresh * 3000;
        $('noc-live').classList.toggle('is-stale', !!stale);
        $('noc-live').innerHTML = '<i></i>' + (stale ? 'VERİ ESKİ' : 'CANLI');
    }

    // Yarım daire gösterge
    function gauge(el, pct, value, label, sub) {
        var p = Math.max(0, Math.min(100, pct)), r = 62, len = Math.PI * r;
        var col = p >= 98 ? '#39C16C' : p >= 90 ? '#F2A93B' : '#F0524F';
        el.innerHTML = '<svg viewBox="0 0 160 92" width="176" height="100" aria-hidden="true">' +
            '<path d="M18 84 A62 62 0 0 1 142 84" fill="none" stroke="#1A2740" stroke-width="13" stroke-linecap="round"/>' +
            '<path d="M18 84 A62 62 0 0 1 142 84" fill="none" stroke="' + col + '" stroke-width="13" stroke-linecap="round" stroke-dasharray="' + (len * p / 100).toFixed(1) + ' ' + len.toFixed(1) + '"/>' +
            '</svg><div class="noc-g-v" style="color:' + col + '">' + value + '</div><div class="noc-g-l">' + esc(label) + '</div><div class="noc-g-s">' + sub + '</div>';
    }
    // Bu ekranın tuttuğu geçmişten küçük eğri (son 24 saat)
    function spark(key, color, h) {
        var pts = hist.filter(function (x) { return x[key] != null; });
        if (pts.length < 2) { return ''; }
        var vals = pts.map(function (x) { return x[key]; }), t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
        var max = Math.max.apply(null, vals), min = Math.min.apply(null, vals);
        if (max === min) { max = min + 1; }
        h = h || 40;
        var line = pts.map(function (x) {
            return ((x.t - t0) / (t1 - t0 || 1) * 300).toFixed(1) + ',' + (h - 3 - (x[key] - min) / (max - min) * (h - 8)).toFixed(1);
        });
        return '<svg class="noc-spark" viewBox="0 0 300 ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
            '<polygon points="0,' + h + ' ' + line.join(' ') + ' 300,' + h + '" fill="' + color + '" opacity=".14"/>' +
            '<polyline points="' + line.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>';
    }
    function record(d) {
        var s = d.summary, now = Date.now();
        hist.push({ t: now, up: s.devices - s.devices_down, crit: d.alerts.critical, warn: d.alerts.warning, bad: s.edges_down + s.edges_degraded });
        hist = hist.filter(function (x) { return now - x.t < 864e5; });
        if (hist.length > 1500) { hist = hist.filter(function (x, i) { return i % 2 === 0 || i > hist.length - 200; }); }
        try { localStorage.setItem(HKEY, JSON.stringify(hist)); } catch (e) { /* depolama dolu ya da kapalı */ }
    }
    function span() {
        if (hist.length < 2) { return 'geçmiş toplanıyor'; }
        var m = Math.round((hist[hist.length - 1].t - hist[0].t) / 60000);
        return 'son ' + (m >= 60 ? Math.round(m / 60) + ' sa' : m + ' dk');
    }

    function render(d) {
        var s = d.summary;
        record(d);
        var up = s.devices - s.devices_down, avail = s.devices ? up / s.devices * 100 : 100;
        gauge($('g-avail'), avail, '%' + (Math.round(avail * 10) / 10), 'Cihaz erişilebilirliği', '<b>' + up + '</b> / ' + s.devices + ' up');
        var bad = s.edges_down + s.edges_degraded, lh = s.edges ? (s.edges - bad) / s.edges * 100 : 100;
        gauge($('g-links'), lh, '%' + (Math.round(lh * 10) / 10), 'Link sağlığı', s.links + ' link · ' + (bad ? '<b style="color:#FF8C88">' + bad + ' sorunlu</b>' : 'sorun yok'));
        $('t-crit').className = 'noc-tile ' + (d.alerts.critical ? 'is-crit' : '');
        $('t-crit').innerHTML = '<div class="noc-tile-l">KRİTİK ALARM</div><div class="noc-tile-v">' + d.alerts.critical + '</div><div class="noc-tile-s">' + s.devices_down + ' cihaz down</div>' + spark('crit', '#F0524F');
        $('t-warn').className = 'noc-tile ' + (d.alerts.warning ? 'is-warn' : '');
        $('t-warn').innerHTML = '<div class="noc-tile-l">UYARI</div><div class="noc-tile-v">' + d.alerts.warning + '</div><div class="noc-tile-s">' + (s.edges_high_util || 0) + ' yüksek doluluklu link</div>' + spark('warn', '#F2A93B');
        $('t-trend').innerHTML = '<div class="noc-tile-l">EĞİLİM · ' + span() + '</div><div class="noc-trend-rows">' +
            [['Up cihaz', 'up', '#39C16C', up], ['Kritik alarm', 'crit', '#F0524F', d.alerts.critical], ['Sorunlu link', 'bad', '#F2A93B', bad]].map(function (r) {
                return '<div class="noc-trend-row"><span>' + r[0] + '</span><span style="position:relative;height:26px">' + spark(r[1], r[2], 26) + '</span><b>' + r[3] + '</b></div>';
            }).join('') + '</div>';

        // Sağlık kutuları: sorunlu olanlar önce
        var tiles = (d.tiles || []).slice().sort(function (a, b) {
            var sa = a.down * 4 + a.crit * 3 + a.critical * 3 + a.problems * 2 + a.warn + a.warning, sb = b.down * 4 + b.crit * 3 + b.critical * 3 + b.problems * 2 + b.warn + b.warning;
            return sb - sa || b.devices - a.devices || a.name.localeCompare(b.name, 'tr');
        });
        var badT = tiles.filter(function (t) { return t.down || t.crit || t.critical || t.problems || t.warn || t.warning; }).length;
        $('noc-site-sum').textContent = (d.tiles_by === 'group' ? 'cihaz grubuna göre' : 'lokasyona göre') + ' · ' + tiles.length + ' · ' + (badT ? badT + ' sorunlu' : 'hepsi sağlıklı');
        var box = $('noc-sites');
        box.innerHTML = tiles.map(function (t) {
            var crit = t.down || t.crit || t.critical, warn = !crit && (t.problems || t.warn || t.warning);
            var n = t.critical + t.warning;
            var pc = function (v) { return v / t.devices * 100; };
            var okW = pc(t.devices - t.down - t.crit - t.warn), wW = pc(t.warn), kW = pc(t.crit), cW = pc(t.down);
            return '<div class="noc-site' + (crit ? ' is-crit' : warn ? ' is-warn' : '') + '"><div class="noc-site-h"><span>' + esc(t.name) + '</span>' + (n || t.problems ? '<em>' + (n + t.problems) + '</em>' : '') + '</div>' +
                '<div class="noc-site-bar"><i style="width:' + okW + '%;background:#39C16C"></i><i style="width:' + wW + '%;background:#F2A93B"></i><i style="width:' + kW + '%;background:#E0703A"></i><i style="width:' + cW + '%;background:#F0524F"></i></div>' +
                '<div class="noc-site-m"><span>' + (t.devices - t.down) + '/' + t.devices + ' up' + (t.down ? ' · <b style="color:#FF8C88">' + t.down + ' down</b>' : '') + '</span><span>' + n + ' alarm · ' + t.problems + ' link</span></div>' +
                (t.alerts.length ? '<div class="noc-site-d" title="' + esc(t.alerts.join('\n')) + '">' + esc(t.alerts[0]) + '</div>' : '') + '</div>';
        }).join('');
        // Sorunlar: down/bozuk linkler, alarmlar (kritik önce), yüksek doluluk
        var rows = [];
        d.links.filter(function (l) { return l.state === 'down' || l.state === 'degraded'; }).forEach(function (l) {
            rows.push({ crit: l.state === 'down', title: l.title, detail: l.detail, time: '', url: '' });
        });
        d.alerts.items.forEach(function (a) {
            rows.push({ crit: a.severity === 'critical', title: a.device, detail: a.rule + (a.location ? ' · ' + a.location : ''), time: ago(a.timestamp), url: a.url });
        });
        d.links.filter(function (l) { return l.state === 'warning' || l.state === 'critical'; }).forEach(function (l) {
            rows.push({ crit: l.state === 'critical', title: l.title, detail: l.detail, time: '', url: '' });
        });
        rows.sort(function (a, b) { return (b.crit ? 1 : 0) - (a.crit ? 1 : 0); });
        $('noc-pcount').textContent = rows.length || '';
        var MAX = 10;
        $('noc-problems').innerHTML = rows.length ? rows.slice(0, MAX).map(function (r) {
            var tag = r.url ? 'a' : 'div';
            return '<' + tag + ' class="noc-p"' + (r.url ? ' href="' + esc(r.url) + '"' : '') + '><span class="noc-sev ' + (r.crit ? 'crit">KRİTİK' : 'warn">UYARI') + '</span>' +
                '<div class="noc-p-main"><div class="noc-p-t">' + esc(r.title) + '</div><div class="noc-p-d">' + esc(r.detail) + '</div></div>' +
                '<span class="noc-p-time">' + esc(r.time) + '</span></' + tag + '>';
        }).join('') : '<div class="noc-ok">Aktif sorun yok.</div>';
        var parts = [];
        if (rows.length > MAX) { parts.push('+ ' + (rows.length - MAX) + ' sorun daha'); }
        if (d.alerts.hidden) { parts.push(d.alerts.hidden + ' düşük öncelikli alarm (ör. SSL sertifika) gizlendi'); }
        $('noc-hidden').textContent = parts.join(' · ');

        // En yoğun linkler
        var thr = d.thresholds || { warning: 70, critical: 90 };
        $('noc-top').innerHTML = (d.top_links || []).length ? d.top_links.map(function (l) {
            var c = l.util >= thr.critical ? 'crit' : l.util >= thr.warning ? 'warn' : '';
            return '<div class="noc-top"><div class="noc-top-t">' + esc(l.title) + '<small>' + esc(l.ports) + '</small></div>' +
                '<div class="noc-top-bar"><i class="' + c + '" style="width:' + Math.max(1.5, Math.min(100, l.util)) + '%"></i></div>' +
                '<div class="noc-top-v">%' + l.util + '<small>' + esc(l.speed) + '</small></div></div>';
        }).join('') : '<div class="noc-muted">Doluluk verisi yok.</div>';

        // Cihaz tipleri
        var labels = window.PharusIcons ? window.PharusIcons.labels : {};
        $('noc-kinds').innerHTML = (d.kinds || []).map(function (k) {
            return '<div class="noc-kind">' + (window.PharusIcons ? window.PharusIcons.svg(k.kind, k.down ? 'down' : k.warn ? 'warning' : null, 38) : '') +
                '<div><b>' + k.total + '</b><span>' + esc(labels[k.kind] || k.kind) + (k.down ? ' · <em>' + k.down + ' sorunlu</em>' : '') + (k.warn ? ' · <em class="w">' + k.warn + ' uyarı</em>' : '') + '</span></div></div>';
        }).join('');

        $('noc-updated').textContent = 'güncellendi ' + new Date(d.generated_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    function load() {
        fetch(cfg.dataUrl, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
            .then(function (r) { if (!r.ok) { throw new Error(r.status); } return r.json(); })
            .then(function (d) { lastOk = Date.now(); render(d); tick(); })
            .catch(function () { tick(); });
    }

    $('noc-fs').addEventListener('click', function () {
        if (document.fullscreenElement) { document.exitFullscreen(); } else { document.documentElement.requestFullscreen(); }
    });
    tick();
    load();
    setInterval(tick, 10000);
    setInterval(load, cfg.refresh * 1000);
})();
