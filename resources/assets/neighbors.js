/* Pharus Topology – cihaz sayfasındaki Komşular kartı */
(function () {
    'use strict';
    var TH = {
        dark: { ok: '#4FAF5A', warn: '#F2A93B', crit: '#F0524F', dim: '#3A4A66', node: '#121C2E', nodeLine: '#24324A', center: '#17304A', accent: '#3BA3E0', text: '#E6EDF7', text2: '#A7B3C7', muted: '#8A97AD', bg: '#0B1220' },
        light: { ok: '#2E9E4F', warn: '#E8930C', crit: '#DD3B37', dim: '#AEB8C6', node: '#FFFFFF', nodeLine: '#D3DAE3', center: '#E6F2FA', accent: '#1787C9', text: '#17212F', text2: '#3C4A5C', muted: '#6B7A8D', bg: '#FBFCFD' }
    };

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function shortPort(p) {
        return String(p || '').replace(/^Port-Channel/i, 'Po').replace(/^Bridge-Aggregation/i, 'BAGG')
            .replace(/^HundredGigE/i, 'Hu').replace(/^FortyGigabitEthernet/i, 'Fo').replace(/^TwentyFiveGigE/i, 'Twe')
            .replace(/^TenGigabitEthernet/i, 'Te').replace(/^GigabitEthernet/i, 'Gi').replace(/^FastEthernet/i, 'Fa')
            .replace(/^Ethernet/i, 'Et').replace(/^Management/i, 'Ma');
    }
    function colorOf(e, t) {
        if (e.state === 'down' || e.state === 'critical') { return t.crit; }
        if (e.state === 'warning' || e.state === 'degraded') { return t.warn; }
        if (e.oob || e.external) { return t.dim; }
        return t.ok;
    }
    function bundleName(e, side) {
        var parents = e.members.map(function (m) { return side === 'local' ? m.local_parent : m.remote_parent; }).filter(Boolean);
        // e.bundle kaynak ucun port-channel'ıdır: yalnız merkez cihaz kaynaksa yerel ad olarak kullanılabilir
        if (side === 'local' && e.bundle && !/^\d+ link$/.test(e.bundle)) { return e.bundle; }
        return parents[0] || '';
    }

    // Merkez ortada, komşular çevresinde eşit aralıklı (üstten saat yönünde)
    function ring(d) {
        var others = d.nodes.filter(function (n) { return n.id !== d.center; }), pos = {}, k = others.length || 1;
        var r = Math.max(120, k * 34);
        pos[d.center] = { x: 0, y: 0 };
        others.forEach(function (n, i) { var a = -Math.PI / 2 + i * 2 * Math.PI / k; pos[n.id] = { x: Math.round(r * 1.15 * Math.cos(a)), y: Math.round(r * Math.sin(a)) }; });
        return function (n) { return pos[n.id()]; };
    }

    function init() {
        document.querySelectorAll('[data-ptn]:not([data-ptn-done])').forEach(function (box) {
            box.setAttribute('data-ptn-done', '1');
            fetch(box.getAttribute('data-url'), { credentials: 'same-origin', headers: { Accept: 'application/json' } })
                .then(function (r) { if (!r.ok) { throw new Error(r.status); } return r.json(); })
                .then(function (d) { draw(box, d); })
                .catch(function () { box.querySelector('[data-ptn-rows]').innerHTML = '<tr><td colspan="4" class="ptn-muted">Komşuluk verisi alınamadı.</td></tr>'; });
        });
    }

    function draw(box, d) {
        var card = box.closest('[data-ptn-card]'), t = TH[(card && card.getAttribute('data-theme')) || 'dark'] || TH.dark;
        var byId = {};
        d.nodes.forEach(function (n) { byId[n.id] = n; });
        var thr = d.thresholds, proto = { LLDP: 0, CDP: 0, 'ARP/MAC': 0 };
        var rank = { down: 5, critical: 4, degraded: 3, warning: 2, up: 0 };
        var edges = d.edges.slice().sort(function (a, b) { return (a.oob - b.oob) || (rank[b.state] || 0) - (rank[a.state] || 0) || (b.util || 0) - (a.util || 0); });
        // Port-channel tek satır: "Po1 (4)"; tek link: port adı
        var rows = edges.map(function (e) {
            var mine = e.source === d.center, other = byId[mine ? e.target : e.source] || { name: '?' };
            var m = e.members[0] || {};
            var seen = {};
            e.members.forEach(function (x) { if (!seen[x.protocol]) { seen[x.protocol] = 1; proto[x.protocol] = (proto[x.protocol] || 0) + 1; } });
            var lp, rp;
            if (e.count > 1) {
                var lb = bundleName(e, mine ? 'local' : 'remote'), rb = bundleName(e, mine ? 'remote' : 'local');
                lp = (lb ? shortPort(lb) : e.count + ' link') + ' (' + e.count + ')';
                rp = rb ? shortPort(rb) : e.count + ' port';
            } else {
                lp = shortPort(mine ? m.local_port : m.remote_port);
                rp = shortPort(mine ? m.remote_port : m.local_port);
            }
            var u = e.util, col = u >= thr.critical ? t.crit : u >= thr.warning ? t.warn : t.ok, util;
            if (e.state === 'down') { util = '<span class="ptn-down">DOWN</span>'; }
            else if (e.state === 'degraded') { util = '<span class="ptn-down" style="color:' + t.warn + '">' + e.up_count + '/' + e.count + ' up</span>'; }
            else if (e.oob) { util = '<span class="ptn-mgmt">yönetim</span>'; }
            else if (u == null) { util = '<span class="ptn-muted">—</span>'; }
            else { util = '<div class="ptn-bar"><i style="width:' + Math.max(2, Math.min(100, u)) + '%;background:' + col + '"></i></div><div class="ptn-pct">%' + Math.round(u) + '</div>'; }
            var name = other.url ? '<a href="' + esc(other.url) + '">' + esc(other.name) + '</a>' : '<span class="ptn-ext">' + esc(other.name) + '</span> <span class="ptn-muted">(dış)</span>';
            return '<tr><td class="ptn-mono">' + esc(lp) + '</td><td class="ptn-nb' + (e.oob ? ' ptn-ext' : '') + '">' + name +
                '</td><td class="ptn-mono ptn-r">' + esc(rp) + '</td><td>' + util + '</td></tr>';
        }).join('');
        box.querySelector('[data-ptn-rows]').innerHTML = rows || '<tr><td colspan="4" class="ptn-muted">Komşu yok.</td></tr>';
        var sub = card && card.querySelector('[data-ptn-sub]');
        if (sub) {
            sub.textContent = (box.getAttribute('data-name') || '') + ' · LLDP ' + proto.LLDP + ' · CDP ' + proto.CDP + (proto['ARP/MAC'] ? ' · ARP/MAC ' + proto['ARP/MAC'] : '');
        }

        var els = d.nodes.map(function (n) {
            return { data: { id: n.id, label: n.name, center: n.id === d.center ? 1 : 0, url: n.url }, classes: (n.id === d.center ? 'center ' : '') + (n.external ? 'ext' : '') };
        });
        d.edges.forEach(function (e) {
            var data = { source: e.source, target: e.target, color: colorOf(e, t), label: e.count > 1 ? '' : e.speed_label };
            if (e.count > 1) { // port-channel: iki paralel çizgi
                els.push({ data: Object.assign({ id: e.id + ':a', w: 3 }, data) }, { data: Object.assign({ id: e.id + ':b', w: 3 }, data) });
            } else {
                els.push({ data: Object.assign({ id: e.id, w: 2.5 }, data), classes: e.state === 'down' || e.oob || e.external ? 'dash' : '' });
            }
        });
        var cy = window.cytoscape({
            container: box.querySelector('[data-ptn-map]'), elements: els, userZoomingEnabled: true, boxSelectionEnabled: false, autoungrabify: false,
            style: [
                { selector: 'node', style: { 'shape': 'round-rectangle', 'corner-radius': 8, 'width': 110, 'height': 34, 'background-color': t.node, 'border-width': 1, 'border-color': t.nodeLine,
                    'label': 'data(label)', 'color': t.text, 'font-size': 11.5, 'font-weight': 600, 'text-valign': 'center', 'text-halign': 'center',
                    'text-wrap': 'ellipsis', 'text-max-width': 98, 'font-family': 'Inter, "Segoe UI", system-ui, sans-serif' } },
                { selector: 'node.center', style: { 'background-color': t.center, 'border-width': 2, 'border-color': t.accent } },
                { selector: 'node.ext', style: { 'border-style': 'dashed', 'color': t.text2 } },
                { selector: 'edge', style: { 'width': 'data(w)', 'line-color': 'data(color)', 'curve-style': 'bezier', 'control-point-step-size': 8, 'label': 'data(label)',
                    'font-size': 10, 'color': t.muted, 'font-family': '"JetBrains Mono", ui-monospace, Menlo, monospace', 'text-rotation': 'none',
                    'text-background-color': t.bg, 'text-background-opacity': 1, 'text-background-padding': 2 } },
                { selector: 'edge.dash', style: { 'line-style': 'dashed', 'line-dash-pattern': [3, 5], 'width': 1.5 } }
            ],
            maxZoom: 1.2,
            layout: { name: 'preset', padding: 14, fit: true, positions: ring(d) }
        });
        cy.on('dbltap', 'node', function (ev) { var u = ev.target.data('url'); if (u) { window.location.href = u; } });
        cy.on('mouseover', 'node', function (ev) { if (ev.target.data('url')) { cy.container().style.cursor = 'pointer'; } });
        cy.on('mouseout', 'node', function () { cy.container().style.cursor = ''; });
    }

    window.PharusNeighbors = { init: init };
    init();
})();
