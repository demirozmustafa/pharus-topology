/* Pharus NOC – duvar ekranı. Veri: /plugin/topology/noc/data (LibreNMS cihaz, alarm, kesinti, erişilebilirlik ve port tabloları). */
(function () {
    'use strict';
    var cfg = JSON.parse(document.getElementById('noc-config').textContent);
    var $ = function (id) { return document.getElementById(id); };
    var lastOk = 0, D = null, seen = null, newIds = {}, skew = 0;
    var C = { ok: '#2FBF68', warn: '#F2A93B', crit: '#F0524F', blue: '#3BA3E0', teal: '#2BB3A3' };
    var KIND = window.PharusIcons ? window.PharusIcons.labels : {};

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function now() { return Math.floor(Date.now() / 1000) + skew; }
    function dur(s) {
        s = Math.max(0, s);
        if (s < 3600) { return Math.max(1, Math.floor(s / 60)) + ' dk'; }
        if (s < 86400) { var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h + ' sa' + (m ? ' ' + m + ' dk' : ''); }
        var d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600);
        return d + ' gün' + (hh ? ' ' + hh + ' sa' : '');
    }
    function ts(v) { var t = new Date(String(v).replace(' ', 'T')).getTime(); return isNaN(t) ? 0 : Math.floor(t / 1000); }
    function hm(unix) { return new Date(unix * 1000).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }); }
    function rate(v) {
        if (!v) { return '0'; }
        var u = ['b/s', 'Kb/s', 'Mb/s', 'Gb/s', 'Tb/s'], i = 0;
        while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
        return (v >= 100 ? Math.round(v) : (Math.round(v * 10) / 10)) + ' ' + u[i];
    }
    function pctTxt(v, dec) { return v == null ? '—' : '%' + (Math.round(v * Math.pow(10, dec)) / Math.pow(10, dec)); }
    function bars(vals, color) {
        var max = Math.max.apply(null, vals.concat([1]));
        return '<div class="noc-bars" style="color:' + color + '">' + vals.map(function (v, i) {
            return '<i class="' + (v ? 'on' : '') + (i === vals.length - 1 ? ' now' : '') + '" style="height:' + (v ? Math.max(12, v / max * 100) : 6) + '%" title="' + v + '"></i>';
        }).join('') + '</div><div class="noc-axis"><span>-24 sa</span><span>-12 sa</span><span>şimdi</span></div>';
    }
    function tick() {
        var d = new Date();
        $('noc-clock').textContent = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
        var gun = d.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
        $('noc-date').textContent = gun.charAt(0).toLocaleUpperCase('tr') + gun.slice(1);
        var stale = lastOk && (Date.now() - lastOk) > cfg.refresh * 3000;
        $('noc-live').classList.toggle('is-stale', !!stale);
        $('noc-live').innerHTML = '<i></i>' + (stale ? 'VERİ ESKİ' : 'CANLI') + (!stale && mode === 'ozet' ? ' · ' + cfg.refresh + ' sn yenileme' : '');
    }

    // ---------- veri hazırlığı ----------
    function prepare(d) {
        var h = d.history || {};
        var byDev = {};
        d.devices.forEach(function (x) { byDev[x.id] = x; });
        var openOut = {};
        (h.outages || []).forEach(function (o) { if (o.end === null && (!openOut[o.device_id] || openOut[o.device_id] > o.start)) { openOut[o.device_id] = o.start; } });
        var alertsBy = {};
        d.alerts.items.forEach(function (a) { if (!a.ack) { (alertsBy[a.device_id] = alertsBy[a.device_id] || []).push(a); } });
        return { byDev: byDev, openOut: openOut, alertsBy: alertsBy, h: h };
    }

    // ---------- KPI şeridi ----------
    function kpis(d, P) {
        var s = d.summary, h = P.h, n = now();
        var down = d.devices.filter(function (x) { return x.status === 'down'; });
        var up = s.devices - down.length, avail = s.devices ? up / s.devices * 100 : 100;
        var ac = avail >= 99.5 ? 'ok' : avail >= 97 ? 'warn' : 'crit';
        var hourly = h.alert_hourly || [];
        var lastHour = hourly.length ? hourly[hourly.length - 1].critical + hourly[hourly.length - 1].warning : 0;
        var outs24 = (h.outages || []).filter(function (o) { return o.start >= n - 86400; });
        var closed = (h.outages || []).filter(function (o) { return o.end !== null; });
        var mttr = closed.length ? closed.reduce(function (a, o) { return a + (o.end - o.start); }, 0) / closed.length : null;
        var longest = closed.reduce(function (a, o) { return Math.max(a, o.end - o.start); }, 0);
        var startsHourly = new Array(24).fill(0);
        outs24.forEach(function (o) { var i = 23 - Math.floor((n - o.start) / 3600); if (i >= 0 && i < 24) { startsHourly[i]++; } });
        var badLinks = s.edges_down + s.edges_degraded;
        var html = '';
        html += '<div class="noc-kpi ' + ac + '"><div class="noc-kpi-l"><span>Erişilebilirlik</span><span>şimdi</span></div>' +
            '<div class="noc-kpi-v">' + pctTxt(avail, 1) + '<small>' + up + '/' + s.devices + '</small></div>' +
            '<div class="noc-kpi-s">SLA 24 sa <b>' + pctTxt(h.sla_d, 2) + '</b> · 7 gün <b>' + pctTxt(h.sla_w, 2) + '</b></div>' +
            bars(h.down_hourly || new Array(24).fill(0), C.crit) + '</div>';
        html += '<div class="noc-kpi ' + (d.alerts.critical ? 'crit' : 'ok') + '"><div class="noc-kpi-l"><span>Kritik alarm</span><span>saatlik</span></div>' +
            '<div class="noc-kpi-v">' + d.alerts.critical + (d.alerts.acked ? '<small>+' + d.alerts.acked + ' onaylı</small>' : '') + '</div>' +
            '<div class="noc-kpi-s">son 1 saatte <b>' + lastHour + '</b> yeni alarm</div>' +
            bars(hourly.map(function (x) { return x.critical; }), C.crit) + '</div>';
        html += '<div class="noc-kpi ' + (d.alerts.warning ? 'warn' : 'ok') + '"><div class="noc-kpi-l"><span>Uyarı</span><span>saatlik</span></div>' +
            '<div class="noc-kpi-v">' + d.alerts.warning + '</div>' +
            '<div class="noc-kpi-s">24 saatte <b>' + hourly.reduce(function (a, x) { return a + x.recovered; }, 0) + '</b> alarm kapandı</div>' +
            bars(hourly.map(function (x) { return x.warning; }), C.warn) + '</div>';
        var downList = down.map(function (x) { return { name: x.name, since: P.openOut[x.id] }; })
            .sort(function (a, b) { return (a.since || 9e12) - (b.since || 9e12); });
        html += '<div class="noc-kpi ' + (down.length ? 'crit' : 'ok') + '"><div class="noc-kpi-l"><span>Down cihaz</span><span>süre</span></div>' +
            '<div class="noc-kpi-v">' + down.length + '</div><div class="noc-mini">' +
            (downList.length ? downList.slice(0, 3).map(function (x) {
                return '<div class="noc-mini-r"><span>' + esc(x.name) + '</span><b>' + (x.since ? dur(n - x.since) : 'down') + '</b></div>';
            }).join('') + (downList.length > 3 ? '<div class="noc-mini-r"><span>+' + (downList.length - 3) + ' cihaz daha</span></div>' : '') : '<div class="noc-mini-r"><span>Tüm cihazlar erişilebilir</span></div>') + '</div></div>';
        html += '<div class="noc-kpi ' + (outs24.length ? 'warn' : 'ok') + '"><div class="noc-kpi-l"><span>Kesinti · 24 sa</span><span>başlangıç</span></div>' +
            '<div class="noc-kpi-v">' + outs24.length + '</div>' +
            '<div class="noc-kpi-s">' + (mttr != null ? 'ort. süre <b>' + dur(mttr) + '</b> · en uzun <b>' + dur(longest) + '</b>' : 'kapanan kesinti yok') + '</div>' +
            bars(startsHourly, C.warn) + '</div>';
        var top = (d.top_links || []).slice(0, 3), thr = d.thresholds || { warning: 70, critical: 90 };
        html += '<div class="noc-kpi ' + (badLinks ? 'crit' : (s.edges_high_util ? 'warn' : 'ok')) + '"><div class="noc-kpi-l"><span>Linkler</span><span>doluluk</span></div>' +
            '<div class="noc-kpi-v">' + (s.edges - badLinks) + '<small>/' + s.edges + ' sağlıklı</small></div>' +
            '<div class="noc-kpi-s">' + (badLinks ? '<span class="r">' + badLinks + ' link sorunlu</span>' : s.links + ' fiziksel link · sorun yok') + '</div><div class="noc-mini">' +
            top.map(function (l) {
                var col = l.util >= thr.critical ? C.crit : l.util >= thr.warning ? C.warn : C.blue;
                return '<div class="noc-mini-r"><span>' + esc(l.title) + '</span><b style="color:' + col + '">%' + l.util + '</b></div><div class="noc-ubar"><i style="width:' + Math.max(2, Math.min(100, l.util)) + '%;background:' + col + '"></i></div>';
            }).join('') + '</div></div>';
        $('noc-kpis').innerHTML = html;

        var st = $('noc-state');
        if (down.length || d.alerts.critical || badLinks) {
            st.className = 'noc-state crit';
            st.textContent = [down.length ? down.length + ' cihaz down' : '', d.alerts.critical ? d.alerts.critical + ' kritik alarm' : '', badLinks ? badLinks + ' link sorunlu' : ''].filter(Boolean).join(' · ');
        } else if (d.alerts.warning) { st.className = 'noc-state warn'; st.textContent = d.alerts.warning + ' uyarı'; }
        else { st.className = 'noc-state ok'; st.textContent = 'Tüm sistemler normal'; }
    }

    // ---------- cihaz durum ızgarası ----------
    var RANK = { down: 4, critical: 3, warning: 2, maintenance: 1, up: 0 };
    function dmap(d, P) {
        var groups = {}, n = now();
        (d.tiles || []).forEach(function (t) { groups[t.id] = { t: t, cells: [] }; });
        d.devices.forEach(function (x) {
            if (!groups[x.g]) { groups[x.g] = { t: { id: x.g, name: x.g || 'Grupsuz', devices: 0, problems: 0, sla_d: null }, cells: [] }; }
            groups[x.g].cells.push(x);
        });
        var list = Object.keys(groups).map(function (k) { return groups[k]; }).filter(function (g) { return g.cells.length; });
        list.forEach(function (g) {
            g.cells.sort(function (a, b) { return (RANK[b.status] || 0) - (RANK[a.status] || 0) || a.name.localeCompare(b.name, 'tr'); });
            g.down = g.cells.filter(function (c) { return c.status === 'down'; }).length;
            g.crit = g.cells.filter(function (c) { return c.status === 'critical'; }).length;
            g.warn = g.cells.filter(function (c) { return c.status === 'warning'; }).length;
            g.score = g.down * 100 + g.crit * 10 + g.warn * 3 + (g.t.problems || 0) * 2;
        });
        list.sort(function (a, b) { return b.score - a.score || b.cells.length - a.cells.length || a.t.name.localeCompare(b.t.name, 'tr'); });
        var cnt = { up: 0, warning: 0, critical: 0, down: 0, maintenance: 0 };
        d.devices.forEach(function (x) { cnt[x.status] = (cnt[x.status] || 0) + 1; });
        $('noc-dlegend').innerHTML = '<span class="noc-chip"><i style="background:#17432B;border:1px solid #1F5A38"></i>' + cnt.up + ' up</span>' +
            (cnt.warning ? '<span class="noc-chip warn"><i style="background:' + C.warn + '"></i>' + cnt.warning + ' uyarı</span>' : '') +
            (cnt.critical ? '<span class="noc-chip crit"><i style="background:#8E2A2A;border:1px solid ' + C.crit + '"></i>' + cnt.critical + ' kritik</span>' : '') +
            (cnt.down ? '<span class="noc-chip crit"><i style="background:' + C.crit + '"></i>' + cnt.down + ' down</span>' : '') +
            (cnt.maintenance ? '<span class="noc-chip"><i style="background:#154A6E"></i>' + cnt.maintenance + ' bakımda</span>' : '') +
            '<span class="noc-chip" id="noc-dhidden" hidden></span>';
        var box = $('noc-dmap');
        box.innerHTML = list.map(function (g) {
            var cls = g.down || g.crit ? 'crit' : (g.warn || g.t.problems ? 'warn' : '');
            var low = g.t.sla_d != null && g.t.sla_d < 99.5;
            var probs = g.cells.filter(function (c) { return c.status !== 'up'; }).slice(0, 4).map(function (c) {
                var a = (P.alertsBy[c.id] || [])[0];
                var why = c.status === 'down' ? 'down' + (P.openOut[c.id] ? ' · ' + dur(n - P.openOut[c.id]) : '') : (a ? a.rule : (c.status === 'maintenance' ? 'bakımda' : 'uyarı'));
                return '<div class="' + (c.status === 'down' ? 'd' : c.status === 'critical' ? 'c' : 'w') + '"><b>' + esc(c.name) + '</b> · ' + esc(why) + '</div>';
            }).join('');
            return '<div class="noc-g ' + cls + '"><div class="noc-g-h"><span class="noc-g-n">' + esc(g.t.name) + '</span>' +
                '<span class="noc-g-c">' + (g.cells.length - g.down) + '/' + g.cells.length + '</span>' +
                (g.t.sla_d != null ? '<span class="noc-g-sla' + (low ? ' low' : '') + '" title="LibreNMS erişilebilirliği · 24 saat">' + pctTxt(g.t.sla_d, 2) + '</span>' : '') + '</div>' +
                '<div class="noc-cells">' + g.cells.map(function (c) {
                    return '<span class="noc-cell s-' + esc(c.status) + '" data-dev="' + c.id + '"></span>';
                }).join('') + '</div>' + (probs ? '<div class="noc-g-p">' + probs + '</div>' : '') + '</div>';
        }).join('');
        // ekrana sığmayan grupları say (sıralama gereği hepsi sağlıklı olanlardır)
        requestAnimationFrame(function () {
            var r = box.getBoundingClientRect(), hidden = 0, hiddenDev = 0;
            box.querySelectorAll('.noc-g').forEach(function (el) {
                var b = el.getBoundingClientRect();
                if (b.left >= r.right - 4 || b.top >= r.bottom - 4) { hidden++; hiddenDev += el.querySelectorAll('.noc-cell').length; }
            });
            var chip = $('noc-dhidden');
            if (chip) { chip.hidden = !hidden; chip.textContent = '+' + hidden + ' grup / ' + hiddenDev + ' cihaz ekrana sığmadı'; }
        });
    }

    // ---------- sorunlar ----------
    function problemRows(d) {
        var rows = [];
        d.alerts.items.forEach(function (a) {
            var t = a.ts || ts(a.timestamp);
            rows.push({ id: 'a' + a.id, rank: a.ack ? 0 : (a.severity === 'critical' ? 5 : 3), crit: a.severity === 'critical', ack: a.ack, title: a.device,
                detail: a.rule + (a.location ? ' · ' + a.location : ''), since: t, url: a.url });
        });
        d.links.forEach(function (l) {
            rows.push({ id: 'l' + l.title, rank: l.state === 'down' ? 4 : l.state === 'degraded' ? 4 : 2, crit: l.state === 'down' || l.state === 'critical', ack: false,
                title: l.title, detail: l.detail, since: l.since || 0, url: '' });
        });
        rows.sort(function (a, b) { return b.rank - a.rank || (b.since || 0) - (a.since || 0); });
        return rows;
    }
    function problems(d, P) {
        var n = now(), rows = problemRows(d);
        var c = rows.filter(function (r) { return r.crit && !r.ack; }).length, w = rows.filter(function (r) { return !r.crit && !r.ack; }).length, ak = rows.filter(function (r) { return r.ack; }).length;
        $('noc-pchips').innerHTML = (c ? '<span class="noc-chip crit">' + c + ' kritik</span>' : '') + (w ? '<span class="noc-chip warn">' + w + ' uyarı</span>' : '') + (ak ? '<span class="noc-chip">' + ak + ' onaylı</span>' : '');
        var box = $('noc-problems');
        box.innerHTML = rows.length ? rows.slice(0, 40).map(function (r) {
            var tag = r.url ? 'a' : 'div', isNew = newIds[r.id] || (r.since && n - r.since < 900 && !r.ack);
            return '<' + tag + ' class="noc-p' + (r.crit ? ' crit' : '') + (r.ack ? ' ack' : '') + (newIds[r.id] ? ' new' : '') + '"' + (r.url ? ' href="' + esc(r.url) + '"' : '') + '>' +
                '<span class="noc-p-bar"></span><div style="min-width:0"><div class="noc-p-t">' + esc(r.title) + (isNew ? '<em class="n">YENİ</em>' : '') + (r.ack ? '<em class="a">ONAYLI</em>' : '') + '</div>' +
                '<div class="noc-p-d">' + esc(r.detail) + '</div></div>' +
                '<div class="noc-p-time">' + (r.since ? dur(n - r.since) + '<small>' + hm(r.since) + '</small>' : '<small title="Başlangıç zamanı bilinmiyor">—</small>') + '</div></' + tag + '>';
        }).join('') : '<div class="noc-ok">Aktif sorun yok.</div>';
        requestAnimationFrame(function () {
            var r = box.getBoundingClientRect(), hidden = 0;
            box.querySelectorAll('.noc-p').forEach(function (el) { if (el.getBoundingClientRect().bottom > r.bottom - 1) { hidden++; el.style.visibility = 'hidden'; } });
            var parts = [];
            if (hidden) { parts.push('+ ' + hidden + ' sorun daha'); }
            if (d.alerts.hidden) { parts.push(d.alerts.hidden + ' düşük öncelikli alarm gizlendi (ayardaki gizleme kuralı)'); }
            $('noc-pfoot').textContent = parts.join(' · ');
        });
    }

    // ---------- olay akışı ----------
    function events(d, P) {
        var ev = (P.h.events || []);
        $('noc-ecount').textContent = ev.length ? ev.length + (ev.length >= 60 ? '+' : '') + ' olay' : '';
        $('noc-events').innerHTML = ev.length ? ev.map(function (e) {
            return '<div class="noc-e ' + esc(e.kind) + '"><time>' + hm(e.time) + '</time><i></i><span><b>' + esc(e.device) + '</b> ' + esc(e.text) + '</span></div>';
        }).join('') : '<div class="noc-empty good">Son 24 saatte kesinti ya da alarm olayı yok.</div>';
        clip($('noc-events'), '.noc-e');
    }

    // ---------- zaman çizelgesi ----------
    function timeline(d, P) {
        var h = P.h, n = now(), t0 = n - 86400;
        var lanes = {};
        (h.outages || []).forEach(function (o) {
            var L = lanes[o.device_id] = lanes[o.device_id] || { name: o.device, list: [], last: 0, open: false, total: 0 };
            L.list.push(o); L.last = Math.max(L.last, o.start); if (o.end === null) { L.open = true; }
            L.total += (o.end === null ? n : o.end) - Math.max(o.start, t0);
        });
        var arr = Object.keys(lanes).map(function (k) { return lanes[k]; }).sort(function (a, b) { return (b.open - a.open) || b.last - a.last; });
        var hourly = h.alert_hourly || [], hmax = Math.max.apply(null, hourly.map(function (x) { return x.critical + x.warning; }).concat([1]));
        var html = '<div class="noc-tl">';
        html += '<div class="noc-tl-n"><b>Alarm yoğunluğu</b></div><div class="noc-tl-track heat">' + hourly.map(function (x, i) {
            var v = x.critical + x.warning; if (!v) { return ''; }
            var col = x.critical ? 'rgba(240,82,79,' : 'rgba(242,169,59,';
            return '<i style="left:' + (i / 24 * 100) + '%;width:' + (100 / 24) + '%;background:' + col + (0.25 + 0.75 * v / hmax).toFixed(2) + ')" title="' + x.critical + ' kritik · ' + x.warning + ' uyarı"></i>';
        }).join('') + '</div><div class="noc-tl-d">' + hourly.reduce(function (a, x) { return a + x.critical + x.warning; }, 0) + ' alarm</div>';
        html += '<div class="noc-tl-sep"></div>';
        var MAXL = 7;
        arr.slice(0, MAXL).forEach(function (L) {
            html += '<div class="noc-tl-n" title="' + esc(L.name) + '"><b>' + esc(L.name) + '</b></div><div class="noc-tl-track">' + L.list.map(function (o) {
                var s = Math.max(o.start, t0), e = o.end === null ? n : o.end;
                return '<i class="' + (o.end === null ? 'open' : '') + '" style="left:' + ((s - t0) / 864).toFixed(2) + '%;width:' + Math.max(0.3, (e - s) / 864).toFixed(2) + '%" title="' + hm(o.start) + ' → ' + (o.end === null ? 'sürüyor' : hm(o.end)) + '"></i>';
            }).join('') + '</div><div class="noc-tl-d' + (L.open ? ' open' : '') + '">' + (L.open ? 'sürüyor' : dur(L.total)) + '</div>';
        });
        if (!arr.length) { html += '<div class="noc-tl-n"></div><div class="noc-empty good" style="padding:.3rem 0">Son 24 saatte cihaz kesintisi yok.</div><div></div>'; }
        if (arr.length > MAXL) { html += '<div class="noc-tl-n noc-muted">+' + (arr.length - MAXL) + ' cihaz daha</div><div></div><div></div>'; }
        var ticks = [0, 6, 12, 18, 24].map(function (k) { return k === 24 ? 'şimdi' : hm(t0 + k * 3600); });
        html += '<div></div><div class="noc-tl-axis">' + ticks.map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div><div></div></div>';
        $('noc-timeline').innerHTML = html;
        var open = arr.filter(function (L) { return L.open; }).length;
        $('noc-tl-sum').textContent = arr.length ? (h.outages || []).length + ' kesinti · ' + arr.length + ' cihaz' + (open ? ' · ' + open + ' sürüyor' : '') : '';
    }

    // ---------- trafik ----------
    function traffic(d, P) {
        var t = P.h.traffic || [];
        $('noc-traffic').innerHTML = t.length ? t.map(function (p) {
            var sp = p.speed || Math.max(p.in, p.out, 1), ui = Math.min(100, p.in / sp * 100), uo = Math.min(100, p.out / sp * 100), u = Math.max(ui, uo);
            return '<a class="noc-t" href="' + esc(p.url) + '"><div class="noc-t-n">' + esc(p.device) + ' · ' + esc(p.port) + (p.alias ? '<small>' + esc(p.alias) + '</small>' : '') + '</div>' +
                '<div class="noc-t-v">↓ <b>' + rate(p.in) + '</b><br>↑ <b>' + rate(p.out) + '</b> · %' + Math.round(u) + '</div>' +
                '<div class="noc-t-b"><span><i style="width:' + Math.max(1, ui) + '%;background:' + C.blue + '"></i></span><span><i style="width:' + Math.max(1, uo) + '%;background:' + C.teal + '"></i></span></div></a>';
        }).join('') : '<div class="noc-empty">Trafik verisi yok.</div>';
        clip($('noc-traffic'), '.noc-t');
    }
    function clip(box, sel) {
        requestAnimationFrame(function () {
            var r = box.getBoundingClientRect();
            box.querySelectorAll(sel).forEach(function (el) { el.style.visibility = el.getBoundingClientRect().bottom > r.bottom - 1 ? 'hidden' : ''; });
        });
    }

    // ---------- yeni kritik durum: kısa uyarı ----------
    function detectNew(d) {
        var cur = {};
        d.alerts.items.forEach(function (a) { if (!a.ack && a.severity === 'critical') { cur['a' + a.id] = 1; } });
        d.devices.forEach(function (x) { if (x.status === 'down') { cur['dev' + x.id] = 1; } });
        newIds = {};
        if (seen) {
            var fresh = Object.keys(cur).filter(function (k) { return !seen[k]; });
            fresh.forEach(function (k) { newIds[k] = 1; });
            if (fresh.length) {
                var el = $('noc');
                el.classList.remove('is-alarm'); void el.offsetWidth; el.classList.add('is-alarm');
            }
        }
        seen = cur;
    }

    // ---------- özet pano (varsayılan) ----------
    function ozet(d, P) {
        var s = d.summary, down = d.devices.filter(function (x) { return x.status === 'down'; }).length;
        var bb = s.backbone != null ? s.backbone : s.edges, bbDown = s.backbone != null ? s.backbone_down : s.edges_down, bbDeg = s.backbone != null ? s.backbone_degraded : s.edges_degraded;
        $('noc-o-kpis').innerHTML =
            '<div class="noc-o-kpi"><span>Cihazlar up</span><b>' + (s.devices - down) + '<small> / ' + s.devices + '</small></b></div>' +
            '<div class="noc-o-kpi' + (d.alerts.critical ? ' crit' : '') + '"><span>Kritik alarm</span><b>' + d.alerts.critical + '</b></div>' +
            '<div class="noc-o-kpi' + (d.alerts.warning ? ' warn' : '') + '"><span>Uyarı</span><b>' + d.alerts.warning + '</b></div>' +
            '<div class="noc-o-kpi" title="OOB/yönetim ve Pharus dışı komşu linkleri hariç"><span>Omurga linkleri</span><b>' + bb +
                (bbDown ? '<small class="r"> · ' + bbDown + ' down</small>' : '') + (bbDeg ? '<small class="a"> · ' + bbDeg + ' eksik üye</small>' : '') +
                (bbDown || bbDeg ? '' : '<small> · sorun yok</small>') + '</b></div>';
        $('noc-o-sites-by').textContent = d.tiles_by === 'location' ? 'lokasyona göre' : 'cihaz grubuna göre';
        var tiles = (d.tiles || []).map(function (t) {
            var bad = t.down + t.links_down, crit = bad || t.crit || t.critical, warn = !crit && (t.warn || t.warning || t.issues.length);
            return { t: t, cls: crit ? 'crit' : (warn ? 'warn' : ''), score: bad * 100 + (t.critical + t.crit) * 10 + (t.warning + t.warn + t.issues.length) * 3 };
        }).sort(function (a, b) { return b.score - a.score || b.t.devices - a.t.devices || a.t.name.localeCompare(b.t.name, 'tr'); });
        var box = $('noc-o-sites');
        box.innerHTML = tiles.length ? tiles.map(function (x) {
            var t = x.t, lines = t.issues.map(function (i) { return i.text; }).concat(t.alerts || []).slice(0, 2);
            return '<div class="noc-o-site ' + x.cls + '"><div class="noc-o-site-h"><i></i><span>' + esc(t.name) + '</span></div>' +
                '<div class="noc-o-site-n"><span><b>' + t.devices + '</b> cihaz</span><span><b>' + t.links + '</b> link</span>' +
                '<span class="' + (t.down + t.links_down ? 'r' : 'g') + '"><b>' + (t.down + t.links_down) + '</b> down</span></div>' +
                '<div class="noc-o-site-t">' + (lines.length ? esc(lines.join(' · ')) : 'Sorun yok') + '</div></div>';
        }).join('') : '<div class="noc-ok">Gösterilecek site yok.</div>';
        requestAnimationFrame(function () {
            var r = box.getBoundingClientRect(), hidden = 0, bad = 0;
            box.querySelectorAll('.noc-o-site').forEach(function (el) {
                var vis = el.getBoundingClientRect().bottom <= r.bottom + 1;
                el.style.visibility = vis ? '' : 'hidden';
                if (!vis) { hidden++; if (el.classList.contains('crit') || el.classList.contains('warn')) { bad++; } }
            });
            $('noc-o-sites-foot').textContent = hidden ? '+ ' + hidden + ' site daha' + (bad ? ' (' + bad + ' sorunlu — Ayrıntılı pano)' : ' · hepsi sağlıklı') : '';
        });
        var n = now(), rows = problemRows(d).filter(function (r) { return !r.ack; });
        var pbox = $('noc-o-problems');
        pbox.innerHTML = rows.length ? rows.slice(0, 30).map(function (r) {
            var tag = r.url ? 'a' : 'div';
            return '<' + tag + ' class="noc-o-p' + (r.crit ? ' crit' : '') + '"' + (r.url ? ' href="' + esc(r.url) + '"' : '') + '><i></i>' +
                '<div class="noc-o-p-m"><b>' + esc(r.title) + '</b><span>' + esc(r.detail) + '</span></div>' +
                '<time title="' + (r.since ? esc(dur(n - r.since)) + ' önce' : 'Başlangıç zamanı bilinmiyor (anlık ölçüm)') + '">' + (r.since ? hm(r.since) : '—') + '</time></' + tag + '>';
        }).join('') : '<div class="noc-ok">Aktif sorun yok.</div>';
        requestAnimationFrame(function () {
            var r = pbox.getBoundingClientRect(), hidden = 0;
            pbox.querySelectorAll('.noc-o-p').forEach(function (el) { var out = el.getBoundingClientRect().bottom > r.bottom + 1; el.style.visibility = out ? 'hidden' : ''; if (out) { hidden++; } });
            var parts = [];
            if (hidden) { parts.push('+ ' + hidden + ' sorun daha'); }
            if (d.alerts.hidden) { parts.push('+ ' + d.alerts.hidden + ' düşük öncelikli alarm gizlendi (ayardaki gizleme kuralı)'); }
            $('noc-o-pfoot').textContent = parts.join(' · ');
        });
    }

    // Pano seçimi: özet (tasarım) varsayılan, ayrıntılı pano tek tıkla; seçim tarayıcıda hatırlanır
    var mode = (function () {
        var q = new URLSearchParams(window.location.search).get('pano');
        if (q === 'ayrintili' || q === 'ozet') { return q; }
        try { return localStorage.getItem('pt-noc-pano') === 'ayrintili' ? 'ayrintili' : 'ozet'; } catch (e) { return 'ozet'; }
    })();
    function applyMode() {
        $('noc').classList.toggle('mode-ozet', mode === 'ozet');
        $('noc').classList.toggle('mode-ayrinti', mode !== 'ozet');
        $('noc-mode').textContent = mode === 'ozet' ? 'Ayrıntılı pano' : 'Özet pano';
    }
    $('noc-mode').addEventListener('click', function () {
        mode = mode === 'ozet' ? 'ayrintili' : 'ozet';
        try { localStorage.setItem('pt-noc-pano', mode); } catch (e) { /* depolama kapalı */ }
        applyMode();
        tick();
        if (D) { render(D); }
    });
    applyMode();

    function render(d) {
        D = d;
        if (d.history && d.history.now) { skew = d.history.now - Math.floor(Date.now() / 1000); }
        detectNew(d);
        var P = prepare(d);
        if (mode === 'ozet') { kpis(d, P); ozet(d, P); } else { kpis(d, P); dmap(d, P); problems(d, P); events(d, P); timeline(d, P); traffic(d, P); }
        $('noc-updated').textContent = 'güncellendi ' + new Date(d.generated_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    function load() {
        fetch(cfg.dataUrl, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
            .then(function (r) { if (!r.ok) { throw new Error(r.status); } return r.json(); })
            .then(function (d) { lastOk = Date.now(); render(d); tick(); })
            .catch(function () { tick(); });
    }

    // Hücre üzerine gelince cihaz bilgisi; tıklayınca cihaz sayfası
    var tip = $('noc-tip');
    document.addEventListener('mousemove', function (ev) {
        var c = ev.target.closest && ev.target.closest('.noc-cell');
        if (!c || !D) { tip.hidden = true; return; }
        var x = D.devices.filter(function (k) { return String(k.id) === c.getAttribute('data-dev'); })[0];
        if (!x) { tip.hidden = true; return; }
        tip.hidden = false;
        tip.innerHTML = '<b>' + esc(x.name) + '</b><small>' + esc([x.ip, KIND[x.kind] || x.kind, { up: 'Up', warning: 'Uyarı', critical: 'Kritik', down: 'Down', maintenance: 'Bakımda' }[x.status] || x.status].filter(Boolean).join(' · ')) + '</small>';
        tip.style.left = Math.min(window.innerWidth - tip.offsetWidth - 10, ev.clientX + 14) + 'px';
        tip.style.top = (ev.clientY + 16) + 'px';
    });
    document.addEventListener('click', function (ev) {
        var c = ev.target.closest && ev.target.closest('.noc-cell');
        if (!c || !D) { return; }
        var x = D.devices.filter(function (k) { return String(k.id) === c.getAttribute('data-dev'); })[0];
        if (x && x.url) { window.location.href = x.url; }
    });
    window.addEventListener('resize', function () { if (D) { render(D); } });

    $('noc-fs').addEventListener('click', function () {
        if (document.fullscreenElement) { document.exitFullscreen(); } else { document.documentElement.requestFullscreen(); }
    });
    tick();
    load();
    setInterval(tick, 10000);
    setInterval(load, cfg.refresh * 1000);
})();
