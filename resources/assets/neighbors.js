/* Pharus Topology – cihaz sayfasındaki Komşular kartı */
(function () {
    'use strict';
    var C = { ok: '#3F86C6', warn: '#E8930C', crit: '#DD3B37', dim: '#A3AFBF', site: '#1787C9' };

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function shortPort(p) {
        return String(p || '').replace(/^Port-Channel/i, 'Po').replace(/^TenGigabitEthernet/i, 'Te').replace(/^GigabitEthernet/i, 'Gi')
            .replace(/^Ethernet/i, 'Et').replace(/^Management/i, 'Ma');
    }
    function colorOf(e) {
        if (e.state === 'down') { return C.crit; }
        if (e.state === 'critical') { return C.crit; }
        if (e.state === 'warning' || e.state === 'degraded') { return C.warn; }
        if (e.oob || e.external) { return C.dim; }
        return C.ok;
    }

    function init() {
        document.querySelectorAll('[data-ptn]:not([data-ptn-done])').forEach(function (box) {
            box.setAttribute('data-ptn-done', '1');
            fetch(box.getAttribute('data-url'), { credentials: 'same-origin', headers: { Accept: 'application/json' } })
                .then(function (r) { if (!r.ok) { throw new Error(r.status); } return r.json(); })
                .then(function (d) { draw(box, d); })
                .catch(function () { box.querySelector('[data-ptn-rows]').innerHTML = '<tr><td colspan="5" class="text-muted">Komşuluk verisi alınamadı.</td></tr>'; });
        });
    }

    function draw(box, d) {
        var byId = {};
        d.nodes.forEach(function (n) { byId[n.id] = n; });
        var thr = d.thresholds;
        var rows = d.edges.map(function (e) {
            var mine = e.source === d.center;
            var other = byId[mine ? e.target : e.source];
            return e.members.map(function (m) {
                var lp = mine ? m.local_port : m.remote_port, rp = mine ? m.remote_port : m.local_port;
                var u = m.util;
                var col = !m.up ? C.crit : (u >= thr.critical ? C.crit : u >= thr.warning ? C.warn : C.ok);
                var util = !m.up ? '<span class="ptn-state" style="color:' + C.crit + '">DOWN</span>'
                    : (e.oob ? '<span class="text-muted">yönetim</span>'
                        : (u == null ? '—' : '%' + u + '<div class="ptn-bar"><i style="width:' + Math.min(100, u) + '%;background:' + col + '"></i></div>'));
                var name = other.url ? '<a href="' + esc(other.url) + '">' + esc(other.name) + '</a>' : esc(other.name) + ' <span class="text-muted">(dış)</span>';
                return '<tr><td class="ptn-mono">' + esc(lp) + (e.count > 1 && e.bundle ? ' <span class="text-muted">' + esc(e.bundle) + '</span>' : '') + '</td><td>' + name +
                    '</td><td class="ptn-mono">' + esc(rp) + '</td><td class="ptn-mono">' + esc(m.speed_label) + '</td><td class="ptn-mono">' + util + '</td></tr>';
            }).join('');
        }).join('');
        box.querySelector('[data-ptn-rows]').innerHTML = rows || '<tr><td colspan="5" class="text-muted">Komşu yok.</td></tr>';
        var sub = box.closest('.panel') && box.closest('.panel').querySelector('[data-ptn-sub]');
        if (sub) { sub.textContent = d.edges.length + ' komşu · ' + d.edges.reduce(function (a, e) { return a + e.count; }, 0) + ' link'; }

        var els = d.nodes.map(function (n) {
            return { data: { id: n.id, label: n.name, center: n.id === d.center ? 1 : 0, status: n.status, url: n.url, icon: window.PharusIcons ? window.PharusIcons.uri(n.kind || 'generic', n.external ? 'external' : n.status) : '' }, classes: (n.id === d.center ? 'center ' : '') + 's-' + n.status + (n.external ? ' ext' : '') };
        }).concat(d.edges.map(function (e) {
            return { data: { id: e.id, source: e.source, target: e.target, color: colorOf(e), w: e.count > 1 ? 4 : 2.5, label: e.count > 1 ? shortPort(e.bundle || e.count + ' link') + ' ' + e.speed_label : e.speed_label }, classes: (e.state === 'down' || e.state === 'degraded' || e.oob || e.external ? 'dash' : '') };
        }));
        var cy = window.cytoscape({
            container: box.querySelector('[data-ptn-map]'), elements: els, userZoomingEnabled: true, boxSelectionEnabled: false,
            style: [
                { selector: 'node', style: { 'shape': 'ellipse', 'width': 40, 'height': 40, 'background-opacity': 0, 'border-width': 0,
                    'background-image': 'data(icon)', 'background-fit': 'contain', 'background-clip': 'none',
                    'label': 'data(label)', 'color': '#17212F', 'font-size': 10, 'font-weight': 550, 'text-valign': 'bottom', 'text-halign': 'center', 'text-margin-y': 5,
                    'text-wrap': 'ellipsis', 'text-max-width': 120, 'text-background-color': '#FFFFFF', 'text-background-opacity': 1, 'text-background-padding': 2,
                    'text-border-width': 1, 'text-border-color': '#D3DAE3', 'text-border-opacity': 1, 'text-background-shape': 'round-rectangle',
                    'font-family': 'Inter, "Segoe UI", system-ui, sans-serif', 'underlay-opacity': 0, 'underlay-shape': 'ellipse' } },
                { selector: 'node.center', style: { 'width': 54, 'height': 54, 'underlay-color': '#1787C9', 'underlay-opacity': 0.16, 'underlay-padding': 7, 'font-size': 11 } },
                { selector: 'node.s-warning', style: { 'underlay-color': C.warn, 'underlay-opacity': 0.18, 'underlay-padding': 5 } },
                { selector: 'node.s-critical, node.s-down', style: { 'underlay-color': C.crit, 'underlay-opacity': 0.18, 'underlay-padding': 5 } },
                { selector: 'node.ext', style: { 'color': '#5B6B80', 'width': 34, 'height': 34 } },
                { selector: 'edge', style: { 'width': 'data(w)', 'line-color': 'data(color)', 'curve-style': 'bezier', 'label': 'data(label)', 'font-size': 9, 'color': '#3C4A5C',
                    'font-family': '"JetBrains Mono", ui-monospace, Menlo, monospace', 'text-background-color': '#FFFFFF', 'text-background-opacity': 1, 'text-background-padding': 2,
                    'text-border-width': 1, 'text-border-color': '#E3E8EF', 'text-border-opacity': 1, 'text-background-shape': 'round-rectangle' } },
                { selector: 'edge.dash', style: { 'line-style': 'dashed' } }
            ],
            layout: { name: 'concentric', concentric: function (n) { return n.data('center') ? 2 : 1; }, levelWidth: function () { return 1; }, minNodeSpacing: 70, padding: 20, animate: false }
        });
        cy.on('dbltap', 'node', function (ev) { var u = ev.target.data('url'); if (u) { window.location.href = u; } });
    }

    window.PharusNeighbors = { init: init };
    init();
})();
