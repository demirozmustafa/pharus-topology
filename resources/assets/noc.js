/* Pharus NOC – otomatik yenilenen duvar ekranı */
(function () {
    'use strict';
    var cfg = JSON.parse(document.getElementById('noc-config').textContent);
    var $ = function (id) { return document.getElementById(id); };
    var lastOk = 0;

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function hhmm(ts) {
        var d = new Date(String(ts).replace(' ', 'T'));
        if (isNaN(d)) { return ''; }
        var same = d.toDateString() === new Date().toDateString();
        var t = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
        return same ? t : d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' }) + ' ' + t;
    }
    function tick() {
        var now = new Date();
        $('noc-clock').textContent = now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
        $('noc-date').textContent = now.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
        var stale = lastOk && (Date.now() - lastOk) > cfg.refresh * 3000;
        $('noc-live').classList.toggle('is-stale', !!stale);
        $('noc-live').textContent = stale ? 'BAĞLANTI YOK · veri eski' : 'CANLI · ' + cfg.refresh + ' sn yenileme';
    }

    function render(d) {
        var s = d.summary;
        $('k-up').innerHTML = (s.devices - s.devices_down) + '<small> / ' + s.devices + '</small>';
        $('k-crit').textContent = d.alerts.critical;
        $('k-warn').textContent = d.alerts.warning;
        var bad = s.edges_down + s.edges_degraded;
        $('k-links').innerHTML = s.links + (bad ? '<small class="bad"> · ' + bad + ' sorunlu</small>' : '<small> · sorun yok</small>');
        $('k-crit').parentNode.className = 'noc-kpi ' + (d.alerts.critical ? 'is-crit' : 'is-calm');
        $('k-warn').parentNode.className = 'noc-kpi ' + (d.alerts.warning ? 'is-warn' : 'is-calm');

        // Site kartları: alarmı/sorunu olan siteler önce
        var alertBySite = {};
        d.alerts.items.forEach(function (a) {
            (alertBySite[a.site] = alertBySite[a.site] || []).push(a);
        });
        var sites = d.sites.filter(function (x) { return x.devices > 0; }).slice().sort(function (a, b) { var ca = ((d.alerts.by_site || {})[a.id] || {}).total || 0, cb = ((d.alerts.by_site || {})[b.id] || {}).total || 0;
            return (b.problems + cb) - (a.problems + ca) || b.devices - a.devices; });
        $('noc-sites').innerHTML = sites.map(function (st) {
            var al = alertBySite[st.id] || [];
            var cnt = (d.alerts.by_site || {})[st.id] || { critical: 0, warning: 0, total: 0 };
            var crit = cnt.critical > 0;
            var cls = crit || st.problems > 1 ? 'is-crit' : (st.problems || cnt.total ? 'is-warn' : '');
            var detail = al.slice(0, 2).map(function (a) { return esc(a.device) + ' · ' + esc(a.rule); }).join('<br>') || '<span class="noc-muted">Sorun yok</span>';
            return '<div class="noc-site ' + cls + '"><div class="noc-site-h"><span class="noc-dot"></span>' + esc(st.name) + '</div>' +
                '<div class="noc-site-n"><span><b>' + st.devices + '</b> cihaz</span><span><b>' + st.problems + '</b> topoloji sorunu</span><span><b>' + cnt.total + '</b> alarm</span></div>' +
                '<div class="noc-muted" style="font-size:14px">' + detail + '</div></div>';
        }).join('');

        // Sorun listesi: önce down/bozuk linkler, sonra alarmlar (kritik önce)
        var rows = [];
        d.links.filter(function (l) { return l.state === 'down' || l.state === 'degraded'; }).forEach(function (l) {
            rows.push({ crit: l.state === 'down', title: l.title, detail: l.detail, time: '', url: '' });
        });
        d.alerts.items.forEach(function (a) {
            rows.push({ crit: a.severity === 'critical', title: a.device, detail: a.rule + (a.location ? ' · ' + a.location : ''), time: hhmm(a.timestamp), url: a.url });
        });
        d.links.filter(function (l) { return l.state === 'warning' || l.state === 'critical'; }).forEach(function (l) {
            rows.push({ crit: l.state === 'critical', title: l.title, detail: l.detail, time: '', url: '' });
        });
        rows.sort(function (a, b) { return (b.crit ? 1 : 0) - (a.crit ? 1 : 0); });
        $('noc-problems').innerHTML = rows.length ? rows.slice(0, 12).map(function (r) {
            var tag = r.url ? 'a' : 'div';
            return '<' + tag + ' class="noc-p' + (r.crit ? ' is-crit' : '') + '"' + (r.url ? ' href="' + esc(r.url) + '"' : '') + '><span class="noc-p-bar"></span>' +
                '<div class="noc-p-main"><div class="noc-p-t">' + esc(r.title) + '</div><div class="noc-p-d">' + esc(r.detail) + '</div></div>' +
                '<span class="noc-p-time">' + esc(r.time) + '</span></' + tag + '>';
        }).join('') : '<div class="noc-ok">Aktif sorun yok.</div>';
        var more = Math.max(0, rows.length - 12);
        var parts = [];
        if (more) { parts.push('+ ' + more + ' sorun daha'); }
        if (d.alerts.hidden) { parts.push(d.alerts.hidden + ' düşük öncelikli alarm (ör. SSL sertifika) gizlendi'); }
        $('noc-hidden').textContent = parts.join(' · ');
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
