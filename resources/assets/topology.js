/* Pharus Topology – katmanlı LLDP/CDP topoloji ekranı */
(function () {
    'use strict';

    var cfgEl = document.getElementById('pt-config');
    if (!cfgEl || typeof cytoscape === 'undefined') { return; }
    var cfg = JSON.parse(cfgEl.textContent);
    if (typeof cytoscapeSvg !== 'undefined') { cytoscape.use(cytoscapeSvg); }
    var hasFcose = typeof cytoscapeFcose !== 'undefined';
    if (hasFcose) { cytoscape.use(cytoscapeFcose); }

    var C = { ok: '#2E9E4F', warn: '#E8930C', crit: '#DD3B37', accent: '#1787C9', site: '#5DB6EA', dim: '#3A4A66', ext: '#6E7D96' };
    var S = {
        view: 'layered', data: null, cy: null, sitesOff: {}, onlyProblems: false, hideOob: false, hideExternal: false,
        allLabels: false, showIsolated: false, groupBy: cfg.grouping || 'group', ego: null, egoDepth: 2, hidden: {}, map: null, iconStyle: (function () { try { return localStorage.getItem('pt-icon-style') || 'type'; } catch (e) { return 'type'; } })(), showAllSites: false, flow: (function () { try { return localStorage.getItem('pt-flow') !== '0'; } catch (e) { return true; } })(), theme: (function () { try { return localStorage.getItem('pt-theme') || 'light'; } catch (e) { return 'light'; } })(), groupFilter: '', dirty: false, selected: null, trace: null, timer: null, firstLoad: true
    };
    var $ = function (id) { return document.getElementById(id); };
    var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function pct(v) { return v == null ? '—' : '%' + (Math.round(v * 10) / 10); }
    function stateText(s) {
        return { up: 'Up', warning: 'Uyarı', critical: 'Kritik', down: 'Down', degraded: 'Eksik üye', external: 'Dış komşu', maintenance: 'Bakımda' }[s] || s;
    }
    function timeAgo(iso) {
        var d = (Date.now() - new Date(iso).getTime()) / 1000;
        if (d < 60) { return 'az önce'; }
        if (d < 3600) { return Math.round(d / 60) + ' dk önce'; }
        return Math.round(d / 3600) + ' sa önce';
    }

    // ---------- Veri ----------
    function load(keepView) {
        var url = cfg.dataUrl + '?view=' + encodeURIComponent(S.view);
        return fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
            .then(function (r) { if (!r.ok) { throw new Error('HTTP ' + r.status); } return r.json(); })
            .then(function (data) {
                var sameShape = keepView && S.data && shapeKey(S.data) === shapeKey(data);
                S.data = data;
                renderChrome();
                if (sameShape) { updateInPlace(); } else { render(keepView); }
                if (S.firstLoad) { S.firstLoad = false; applyFocus(); }
            })
            .catch(function (e) {
                $('pt-sub').textContent = 'Veri alınamadı: ' + e.message;
            });
    }
    function shapeKey(d) {
        return d.nodes.map(function (n) { return n.id; }).join(',') + '#' + d.edges.map(function (e) { return e.id; }).join(',');
    }
    function nodeById(id) {
        for (var i = 0; i < S.data.nodes.length; i++) { if (S.data.nodes[i].id === id) { return S.data.nodes[i]; } }
        return null;
    }

    // ---------- Gruplama ----------
    // group: LibreNMS cihaz grupları · cluster: bağlantı kümeleri · location: lokasyon alanı · none: kutu yok
    function groupList() {
        var d = S.data;
        if (S.groupBy === 'group') { return d.groups || []; }
        if (S.groupBy === 'cluster') { return d.clusters || []; }
        if (S.groupBy === 'location') { return d.sites; }
        return [{ id: '_all', name: 'Tüm ağ' }];
    }
    function groupKeys(n) {
        if (S.groupBy === 'group') { return n.groups && n.groups.length ? n.groups : ['g0']; }
        if (S.groupBy === 'cluster') { return [n.cluster]; }
        if (S.groupBy === 'location') { return [n.site]; }
        return ['_all'];
    }
    function groupOf(n) {
        var keys = groupKeys(n);
        for (var i = 0; i < keys.length; i++) { if (!S.sitesOff[keys[i]]) { return keys[i]; } }
        return null;
    }
    function groupName(id) {
        var l = groupList();
        for (var i = 0; i < l.length; i++) { if (l[i].id === id) { return l[i].name; } }
        return id;
    }

    // Bir cihazın çevresi: LLDP/CDP (+ ayarlıysa ARP/MAC) ile N atlamaya kadar
    function egoSet(centerId, depth) {
        var d = S.data, adj = {};
        d.edges.forEach(function (e) {
            if (S.hideOob && e.oob) { return; }
            (adj[e.source] = adj[e.source] || []).push(e);
            (adj[e.target] = adj[e.target] || []).push(e);
        });
        var dist = {}, q = [centerId];
        dist[centerId] = 0;
        while (q.length) {
            var cur = q.shift();
            if (dist[cur] >= depth) { continue; }
            (adj[cur] || []).forEach(function (e) {
                var o = e.source === cur ? e.target : e.source, on = nodeById(o);
                if (!on || dist[o] !== undefined || (S.hideExternal && on.external) || S.hidden[o]) { return; }
                dist[o] = dist[cur] + 1;
                q.push(o);
            });
        }
        var nodes = {}, edges = [];
        Object.keys(dist).forEach(function (id) {
            var n = nodeById(id);
            n._g = groupOf(n) || groupKeys(n)[0];
            n._hop = dist[id];
            nodes[id] = n;
        });
        d.edges.forEach(function (e) { if (nodes[e.source] && nodes[e.target] && !(S.hideOob && e.oob)) { edges.push(e); } });
        return { nodes: nodes, edges: edges };
    }

    // ---------- Filtre ----------
    function visibleSet() {
        if (S.ego && nodeById(S.ego)) { return egoSet(S.ego, S.egoDepth); }
        var d = S.data, nodes = {}, edges = [];
        d.nodes.forEach(function (n) {
            if (S.hidden[n.id]) { return; }
            var g = groupOf(n);
            if (g === null) { return; }
            n._g = g;
            if (S.hideExternal && n.external) { return; }
            if (S.hideOob && n.layer === 'OOB') { return; }
            nodes[n.id] = n;
        });
        d.edges.forEach(function (e) {
            if (!nodes[e.source] || !nodes[e.target]) { return; }
            if (S.hideOob && e.oob) { return; }
            edges.push(e);
        });
        if (!S.showIsolated) {
            // LLDP/CDP/ARP komşuluğu olmayan cihazlar haritayı boğmasın (sorunlu olanlar panelde listelenir)
            var linked = {};
            edges.forEach(function (e) { linked[e.source] = 1; linked[e.target] = 1; });
            Object.keys(nodes).forEach(function (id) { if (!linked[id]) { delete nodes[id]; } });
        }
        if (S.onlyProblems) {
            var keep = {}, pe = [];
            edges.forEach(function (e) {
                if (e.state !== 'up') { pe.push(e); keep[e.source] = 1; keep[e.target] = 1; }
            });
            Object.keys(nodes).forEach(function (id) {
                if (['down', 'critical', 'warning'].indexOf(nodes[id].status) >= 0) { keep[id] = 1; }
            });
            var n2 = {};
            Object.keys(keep).forEach(function (id) { n2[id] = nodes[id]; });
            nodes = n2; edges = pe;
        }
        return { nodes: nodes, edges: edges };
    }

    // ---------- Yerleşim ----------
    var W = 210, H = 140, PER_ROW = 8, SITE_GAP = 150, ROW_GAP = 170, MAX_ROW_W = 2600;

    function layeredPositions(vis, perSite) {
        var layers = S.data.layers.map(function (l) { return l.id; });
        var present = {};
        Object.keys(vis.nodes).forEach(function (n) { present[vis.nodes[n]._g] = 1; });
        var sites = groupList().map(function (s) { return s.id; }).filter(function (id) { return present[id]; });
        // Birbirine bağlı grupları yan yana diz: en büyük grup önce, sonra en çok bağlantısı olanlar
        var gsize = {}, glink = {};
        Object.keys(vis.nodes).forEach(function (id) { var g = vis.nodes[id]._g; gsize[g] = (gsize[g] || 0) + 1; });
        vis.edges.forEach(function (e) {
            var a = vis.nodes[e.source]._g, b = vis.nodes[e.target]._g;
            if (a === b) { return; }
            glink[a] = glink[a] || {}; glink[b] = glink[b] || {};
            glink[a][b] = (glink[a][b] || 0) + 1; glink[b][a] = (glink[b][a] || 0) + 1;
        });
        var rest = sites.slice().sort(function (a, b) { return (gsize[b] || 0) - (gsize[a] || 0); });
        if (S.ego && nodeById(S.ego)) { // merkez cihazın grubu önce
            var cg = nodeById(S.ego)._g;
            rest = [cg].concat(rest.filter(function (x) { return x !== cg; }));
        }
        var ordered = [];
        while (rest.length) {
            var best = 0, bestScore = -1;
            rest.forEach(function (g, i) {
                var sc = 0;
                ordered.forEach(function (o, k) { sc += ((glink[g] || {})[o] || 0) * (1 + k / 100); });
                if (sc > bestScore || (sc === bestScore && (gsize[g] || 0) > (gsize[rest[best]] || 0))) { best = i; bestScore = sc; }
            });
            if (!ordered.length) { best = 0; }
            ordered.push(rest.splice(best, 1)[0]);
        }
        sites = ordered;
        var adj = {};
        vis.edges.forEach(function (e) {
            (adj[e.source] = adj[e.source] || []).push(e.target);
            (adj[e.target] = adj[e.target] || []).push(e.source);
        });
        var grid = {}; // site -> layer -> [ids]
        Object.keys(vis.nodes).forEach(function (id) {
            var n = vis.nodes[id];
            grid[n._g] = grid[n._g] || {};
            (grid[n._g][n.layer] = grid[n._g][n.layer] || []).push(id);
        });
        sites.forEach(function (s) {
            layers.forEach(function (l) {
                if (grid[s][l]) { grid[s][l].sort(function (a, b) { return vis.nodes[a].name.localeCompare(vis.nodes[b].name, 'tr'); }); }
            });
        });
        // Barycenter sıralaması: komşularla kesişmeyi azalt
        function order(s, idx) {
            var pos = {};
            layers.forEach(function (l) { (grid[s][l] || []).forEach(function (id, i) { pos[id] = i; }); });
            var l = layers[idx], row = grid[s][l];
            if (!row || row.length < 2) { return; }
            var bc = {};
            row.forEach(function (id) {
                var ns = (adj[id] || []).filter(function (o) { return vis.nodes[o] && vis.nodes[o].site === s && vis.nodes[o].layer !== l && pos[o] !== undefined; });
                bc[id] = ns.length ? ns.reduce(function (a, o) { return a + pos[o]; }, 0) / ns.length : pos[id];
            });
            row.sort(function (a, b) { return bc[a] - bc[b]; });
        }
        sites.forEach(function (s) {
            for (var pass = 0; pass < 4; pass++) {
                for (var i = 0; i < layers.length; i++) { order(s, pass % 2 ? layers.length - 1 - i : i); }
            }
        });
        // Siteleri satırlara yerleştir (çok site varsa harita yatayda uzamasın)
        function siteWidth(st) {
            var w = 1;
            layers.forEach(function (l) { w = Math.max(w, Math.min(PER_ROW, (grid[st][l] || []).length)); });
            return w * W;
        }
        function siteHeight(st) {
            var h = 0;
            layers.forEach(function (l) { h += Math.ceil(((grid[st][l] || []).length) / PER_ROW) * H; });
            return h;
        }
        // Satır genişliği: toplam alanın kareköküne göre (harita tek sütuna ya da tek satıra uzamasın)
        var area = 0, widest = 0;
        sites.forEach(function (st) { var w = siteWidth(st) + SITE_GAP; widest = Math.max(widest, w); area += w * (siteHeight(st) + ROW_GAP); });
        var rows = [], cur = [], curW = 0, maxW = Math.max(widest, Math.sqrt(area) * 1.8, perSite ? 1200 : 1600);
        sites.forEach(function (st) {
            var w = siteWidth(st);
            if (cur.length && curW + w > maxW) { rows.push(cur); cur = []; curW = 0; }
            cur.push(st); curW += w + SITE_GAP;
        });
        if (cur.length) { rows.push(cur); }
        var pos = {}, yBase = 0;
        rows.forEach(function (rowSites) {
            var rowBottom = yBase, x0 = 0, shared = {}, y = yBase;
            if (!perSite) {
                // Katmanlı görünüm: aynı satırdaki sitelerde katmanlar aynı hizada
                layers.forEach(function (l) {
                    var m = 0;
                    rowSites.forEach(function (st) { m = Math.max(m, Math.ceil(((grid[st][l] || []).length) / PER_ROW)); });
                    if (m > 0) { shared[l] = y; y += m * H; }
                });
                rowBottom = y;
            }
            rowSites.forEach(function (st) {
                var width = siteWidth(st) / W, layerY = shared;
                if (perSite) {
                    // Lokasyon görünümü: her site kendi içinde sıkı yerleşir
                    var yy = yBase;
                    layerY = {};
                    layers.forEach(function (l) {
                        var n = (grid[st][l] || []).length;
                        if (n) { layerY[l] = yy; yy += Math.ceil(n / PER_ROW) * H; }
                    });
                    rowBottom = Math.max(rowBottom, yy);
                }
                layers.forEach(function (l) {
                    var row = grid[st][l] || [];
                    row.forEach(function (id, i) {
                        var r = Math.floor(i / PER_ROW), inRow = Math.min(PER_ROW, row.length - r * PER_ROW), c = i % PER_ROW;
                        pos[id] = { x: x0 + (width - inRow) * W / 2 + c * W, y: layerY[l] + r * H };
                    });
                });
                x0 += width * W + SITE_GAP;
            });
            yBase = rowBottom + ROW_GAP;
        });
        return pos;
    }

    // ---------- Çizim ----------
    function edgeWidth(e) {
        var per = e.count ? e.speed / e.count : 0, w = 1.5;
        if (per >= 1e11) { w = 3.5; } else if (per >= 4e10) { w = 3; } else if (per >= 1e10) { w = 2.5; } else if (per >= 1e9) { w = 2; }
        return e.count > 1 ? w + 1.5 : w;
    }
    var MEDIA_SHORT = { fiber_sm: 'SM', fiber_mm: 'MM', fiber: 'Fiber', dac: 'DAC', copper: 'Bakır', wireless: 'Kablosuz', virtual: 'Sanal' };
    function mediaTag(e) { return MEDIA_SHORT[e.media] || ''; }
    function edgeLabel(e) {
        var m = e.members[0] || {};
        if (e.state === 'down') { return shortPort(m.local_port) + ' · DOWN'; }
        if (e.state === 'degraded') { return shortPort(e.bundle || 'Bundle') + ' · ' + e.up_count + '/' + e.count + ' up'; }
        var parts = [];
        if (e.bundle) { parts.push(shortPort(e.bundle)); }
        if (mediaTag(e)) { parts.push(mediaTag(e) + ' ' + e.speed_label); } else { parts.push(e.speed_label); }
        if (e.util != null) { parts.push(pct(e.util)); }
        return parts.join(' · ');
    }
    function shortPort(p) {
        return String(p || '')
            .replace(/^Port-Channel/i, 'Po').replace(/^Bridge-Aggregation/i, 'BAGG')
            .replace(/^HundredGigE/i, 'Hu').replace(/^FortyGigabitEthernet/i, 'Fo').replace(/^TwentyFiveGigE/i, 'Twe')
            .replace(/^TenGigabitEthernet/i, 'Te').replace(/^GigabitEthernet/i, 'Gi').replace(/^FastEthernet/i, 'Fa')
            .replace(/^Ethernet/i, 'Et').replace(/^Management/i, 'Ma');
    }
    function vendorIcon(n) { return S.iconStyle === 'vendor' && !n.external && n.icon; }
    function nodeIcon(n) {
        if (vendorIcon(n)) { return n.icon; }
        return window.PharusIcons ? window.PharusIcons.uri(n.kind || 'generic', n.external ? 'external' : n.status) : '';
    }
    function nodeLabel(n) { return n.name + (n.ip && n.ip !== n.name ? '\n' + n.ip : ''); }
    function edgeClasses(e) {
        var c = ['st-' + e.state];
        if (e.oob) { c.push('oob'); }
        if (e.external) { c.push('ext'); }
        if (e.l3) { c.push('l3'); }
        if (e.media) { c.push('m-' + e.media); }
        if (e.count > 1) { c.push('bundle'); }
        var a = nodeById(e.source), b = nodeById(e.target);
        if (S.view !== 'free' && a && b && a.layer === b.layer && a._g === b._g) { c.push('samerow'); }
        if (S.allLabels || e.state !== 'up' || e.count > 1) { c.push('lbl'); }
        if (hasFlow(e)) { c.push('flow'); }
        return c.join(' ');
    }

    // ---------- Trafik akışı: renk doluluğa göre, akan ışık trafiğin yönünü ve yoğunluğunu gösterir ----------
    var HEAT = [[0, [63, 134, 198]], [8, [43, 179, 163]], [30, [61, 184, 107]], [55, [226, 190, 30]], [75, [240, 138, 36]], [92, [229, 72, 62]]];
    function heat(u) {
        u = Math.max(0, Math.min(100, u || 0));
        for (var i = 1; i < HEAT.length; i++) {
            if (u <= HEAT[i][0]) {
                var a = HEAT[i - 1], b = HEAT[i], k = (u - a[0]) / (b[0] - a[0]);
                return 'rgb(' + a[1].map(function (v, j) { return Math.round(v + (b[1][j] - v) * k); }).join(',') + ')';
            }
        }
        return 'rgb(' + HEAT[HEAT.length - 1][1].join(',') + ')';
    }
    function hasFlow(e) {
        return S.flow && !e.oob && !e.l3 && e.media !== 'virtual' && e.media !== 'wireless' && e.state !== 'down' && e.state !== 'degraded' &&
            e.util != null && ((e.bps_fwd || 0) + (e.bps_rev || 0)) > 0;
    }
    function flowData(e) {
        var f = e.bps_fwd || 0, r = e.bps_rev || 0;
        return { fc: heat(e.util), dir: f >= r ? 1 : -1, both: Math.min(f, r) > Math.max(f, r) * 0.35 ? 1 : 0, u: e.util || 0 };
    }
    function bps(v) {
        if (!v) { return '0'; }
        var u = ['b/s', 'Kb/s', 'Mb/s', 'Gb/s', 'Tb/s'], i = 0;
        while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
        return (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + ' ' + u[i];
    }
    var FLOW = { raf: 0, last: 0, phase: {} };
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function flowTick(t) {
        FLOW.raf = requestAnimationFrame(flowTick);
        if (document.hidden || !S.cy || !S.flow || t - FLOW.last < 33) { return; }
        var dt = Math.min(0.1, (t - FLOW.last) / 1000);
        FLOW.last = t;
        var cy = S.cy, eds = cy.edges('.flow');
        if (!eds.length) { return; }
        var ext = cy.extent();
        cy.batch(function () {
            eds.forEach(function (ed) {
                var a = ed.source().position(), b = ed.target().position();
                if (Math.max(a.x, b.x) < ext.x1 || Math.min(a.x, b.x) > ext.x2 || Math.max(a.y, b.y) < ext.y1 || Math.min(a.y, b.y) > ext.y2) { return; }
                var len = Math.max(40, Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)));
                var u = ed.data('u') || 0, speed = 55 + Math.min(100, u) * 3.2; // px/sn
                var id = ed.id(), p = FLOW.phase[id] == null ? Math.random() : FLOW.phase[id];
                p = (p + ed.data('dir') * speed * dt / len + 1) % 1;
                FLOW.phase[id] = p;
                var w = Math.min(0.22, 26 / len), pulses = [p, (p + 0.5) % 1];
                if (ed.data('both')) { pulses = [p, (1 - p + 0.25) % 1]; }
                pulses.sort(function (x, y) { return x - y; });
                var base = ed.data('fc'), glow = 'rgba(255,255,255,0.95)';
                var cols = [base], posi = [0];
                pulses.forEach(function (q) {
                    var lo = Math.max(posi[posi.length - 1] + 0.001, q - w), hi = Math.min(0.999, q + w);
                    if (lo >= q || q >= hi) { return; }
                    cols.push(base, glow, base); posi.push(lo, q, hi);
                });
                cols.push(base); posi.push(1);
                ed.style({ 'line-fill': 'linear-gradient', 'line-gradient-stop-colors': cols, 'line-gradient-stop-positions': posi.map(function (x) { return Math.round(x * 1000) / 10 + '%'; }) });
            });
        });
    }
    function startFlow() {
        if (FLOW.raf || reduceMotion) { return; }
        FLOW.last = performance.now();
        FLOW.raf = requestAnimationFrame(flowTick);
    }

    function elements(vis) {
        var els = [], compound = S.view !== 'free' && S.groupBy !== 'none', sitesUsed = {};
        Object.keys(vis.nodes).forEach(function (id) {
            var n = vis.nodes[id];
            sitesUsed[n._g] = true;
            els.push({
                group: 'nodes',
                data: { id: id, label: nodeLabel(n), status: n.status, icon: nodeIcon(n), parent: compound ? 'site:' + n._g : undefined },
                classes: 's-' + n.status + (n.external ? ' external' : '') + (S.ego === id ? ' ego' : '') + (vendorIcon(n) ? ' vendor' : '')
            });
        });
        if (compound) {
            groupList().forEach(function (s) {
                if (sitesUsed[s.id]) {
                    els.push({ group: 'nodes', data: { id: 'site:' + s.id, label: s.name.toLocaleUpperCase('tr') }, classes: 'site' });
                }
            });
        }
        vis.edges.forEach(function (e) {
            els.push({ group: 'edges', data: Object.assign({ id: e.id, source: e.source, target: e.target, label: edgeLabel(e), w: edgeWidth(e) }, flowData(e)), classes: edgeClasses(e) });
        });
        return els;
    }

    // Tema renkleri (Cytoscape çizimi CSS değişkenlerini okuyamaz)
    var TH = {
        light: { label: '#17212F', label2: '#5B6B80', textBg: '#FBFCFD', link: '#3F86C6', site: '#1787C9', siteBg: '#1787C9', siteBgOp: 0.035, siteBorder: '#C5D3E2',
            edgeText: '#3C4A5C', edgeTextBg: '#FFFFFF', edgeTextBorder: '#D3DAE3', ext: '#A3AFBF', oob: '#AEB8C6', l3: '#8FA3C0', canvas: '#FBFCFD',
            warnBg: '#FDF1DD', critBg: '#FCE7E6', warnText: '#A86400', critText: '#B42318', vendorBg: '#FFFFFF', vendorBorder: '#D3DAE3', note: '#FFF6CC', noteBorder: '#E9D47A', noteText: '#5B4A00' },
        dark: { label: '#E8EEF7', label2: '#9AA9BE', textBg: '#0C1522', link: '#4C8DD0', site: '#5DB6EA', siteBg: '#3BA3E0', siteBgOp: 0.05, siteBorder: '#263652',
            edgeText: '#BCC8D8', edgeTextBg: '#0C1522', edgeTextBorder: '#263652', ext: '#55657E', oob: '#3E4D66', l3: '#7F93B0', canvas: '#0C1522',
            warnBg: '#3A2C14', critBg: '#3A1A1E', warnText: '#FFD49A', critText: '#FFB4B2', vendorBg: '#E8EEF7', vendorBorder: '#263652', note: '#3A3416', noteBorder: '#6B5E20', noteText: '#F5E7A6' }
    };
    function theme() { return TH[S.theme] || TH.light; }
    function styleFor() {
        var t = theme(), sz = S.iconStyle === 'iso' ? 60 : 46, round = S.iconStyle === 'type';
        return [
            { selector: 'node', style: {
                'shape': round ? 'ellipse' : 'round-rectangle', 'width': sz, 'height': sz, 'background-opacity': 0, 'border-width': 0,
                'background-image': 'data(icon)', 'background-fit': 'contain', 'background-clip': 'none', 'background-image-smoothing': 'yes',
                'label': 'data(label)', 'color': t.label, 'font-size': 11, 'font-weight': 550,
                'font-family': 'Inter, "Segoe UI", system-ui, sans-serif', 'text-wrap': 'wrap', 'text-max-width': 170,
                'text-valign': 'bottom', 'text-halign': 'center', 'text-margin-y': 6, 'line-height': 1.3,
                'text-background-color': t.edgeTextBg, 'text-background-opacity': 0.96, 'text-background-padding': 3, 'text-background-shape': 'round-rectangle',
                'text-border-width': 1, 'text-border-color': t.edgeTextBorder, 'text-border-opacity': 1,
                'underlay-shape': round ? 'ellipse' : 'round-rectangle', 'underlay-padding': 0, 'underlay-opacity': 0, 'z-index': 10
            } },
            { selector: 'node.s-warning', style: { 'underlay-color': C.warn, 'underlay-opacity': 0.16, 'underlay-padding': 7 } },
            { selector: 'node.s-critical, node.s-down', style: { 'underlay-color': C.crit, 'underlay-opacity': 0.18, 'underlay-padding': 8 } },
            { selector: 'node.external', style: { 'width': sz - 8, 'height': sz - 8, 'color': t.label2, 'font-weight': 500 } },
            { selector: 'node.ego', style: { 'width': sz + 16, 'height': sz + 16, 'underlay-color': C.accent, 'underlay-opacity': 0.18, 'underlay-padding': 10, 'font-size': 13 } },
            { selector: 'node.vendor', style: { 'shape': 'round-rectangle', 'underlay-shape': 'round-rectangle', 'background-opacity': 1, 'background-color': t.vendorBg, 'border-width': 1, 'border-color': t.vendorBorder,
                'background-fit': 'none', 'background-width': '68%', 'background-height': '68%', 'width': 52, 'height': 52 } },
            { selector: 'node.site', style: {
                'shape': 'round-rectangle', 'background-color': t.siteBg, 'background-opacity': t.siteBgOp, 'background-image': 'none',
                'border-width': 1, 'border-style': 'solid', 'border-color': t.siteBorder, 'padding': 30, 'corner-radius': 14,
                'label': 'data(label)', 'text-valign': 'top', 'text-halign': 'center', 'text-margin-y': 24,
                'color': t.site, 'font-size': 12, 'font-weight': 700, 'text-wrap': 'none', 'line-height': 1, 'text-background-opacity': 0, 'text-border-width': 0,
                'underlay-opacity': 0
            } },
            { selector: 'node:selected', style: { 'underlay-color': C.accent, 'underlay-opacity': 0.22, 'underlay-padding': 9, 'overlay-opacity': 0 } },
            { selector: 'node.site:selected', style: { 'border-width': 1.5, 'border-color': C.accent, 'underlay-opacity': 0 } },
            { selector: 'edge', style: {
                'curve-style': 'bezier', 'width': 'data(w)', 'line-color': t.link, 'line-cap': 'round',
                'font-size': 10, 'font-family': '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace', 'color': t.edgeText,
                'text-background-color': t.edgeTextBg, 'text-background-opacity': 1, 'text-background-padding': 3,
                'text-background-shape': 'round-rectangle', 'text-border-color': t.edgeTextBorder, 'text-border-width': 1, 'text-border-opacity': 1,
                'text-rotation': 'none'
            } },
            { selector: 'edge.lbl, edge:selected, edge.hover', style: { 'label': 'data(label)' } },
            { selector: 'edge.samerow', style: { 'curve-style': 'unbundled-bezier', 'control-point-distances': [-52], 'control-point-weights': [0.5] } },
            { selector: 'edge.ext', style: { 'line-color': t.ext, 'line-style': 'dashed', 'line-dash-pattern': [6, 6] } },
            // Kablo tipi: renk link durumunu, çizginin kılıfı ve deseni kablo tipini gösterir
            { selector: 'edge.m-fiber_sm', style: { 'line-outline-width': 2, 'line-outline-color': '#E2B53E' } },
            { selector: 'edge.m-fiber_mm', style: { 'line-outline-width': 2, 'line-outline-color': '#2FB5A8' } },
            { selector: 'edge.m-fiber', style: { 'line-outline-width': 2, 'line-outline-color': '#6DB2E8' } },
            { selector: 'edge.m-dac', style: { 'line-outline-width': 2, 'line-outline-color': '#A9B4C4' } },
            { selector: 'edge.m-copper', style: { 'line-outline-width': 0 } },
            { selector: 'edge.m-wireless', style: { 'line-style': 'dotted', 'line-dash-pattern': [2, 5], 'line-outline-width': 0 } },
            { selector: 'edge.m-virtual', style: { 'line-style': 'dashed', 'line-dash-pattern': [14, 6], 'line-color': t.l3, 'line-outline-width': 0 } },
            { selector: 'edge.flow', style: { 'line-color': 'data(fc)' } },
            { selector: 'edge.l3', style: { 'line-color': t.l3, 'line-style': 'dashed', 'line-dash-pattern': [2, 5], 'width': 2 } },
            { selector: 'edge.oob', style: { 'line-color': t.oob, 'line-style': 'dotted', 'width': 1.5 } },
            { selector: 'edge.st-warning', style: { 'line-color': C.warn, 'line-style': 'solid', 'color': t.warnText, 'text-border-color': C.warn, 'text-background-color': t.warnBg } },
            { selector: 'edge.st-critical', style: { 'line-color': C.crit, 'line-style': 'solid', 'color': t.critText, 'text-border-color': C.crit, 'text-background-color': t.critBg } },
            { selector: 'edge.st-degraded', style: { 'line-color': C.warn, 'line-style': 'dashed', 'line-dash-pattern': [6, 6], 'color': t.warnText, 'text-border-color': C.warn, 'text-background-color': t.warnBg } },
            { selector: 'edge.st-down', style: { 'line-color': C.crit, 'line-style': 'dashed', 'line-dash-pattern': [6, 6], 'color': t.critText, 'text-border-color': C.crit, 'text-background-color': t.critBg } },
            { selector: 'edge:selected', style: { 'underlay-color': C.accent, 'underlay-opacity': 0.25, 'underlay-padding': 5, 'overlay-opacity': 0 } },
            { selector: '.faded', style: { 'opacity': 0.14 } },
            { selector: 'edge.path', style: { 'line-color': C.accent, 'z-index': 20 } },
            { selector: 'node.path', style: { 'underlay-color': C.accent, 'underlay-opacity': 0.25, 'underlay-padding': 9 } }
        ].concat(window.PTEditor && S.map && S.map.mode === 'manual' ? window.PTEditor.styles(t) : []);
    }

    function isManual() { return !!(S.map && S.map.mode === 'manual' && window.PTEditor); }
    function setManualChrome(on) {
        $('pt-side-view').hidden = on;
        $('pt-side-edit').hidden = !on || !window.PTEditor || !window.PTEditor.editing();
        if (on && $('pt-side-edit').hidden) { $('pt-side-view').hidden = false; }
        $('pt-edbar').hidden = !on;
        if (!on) { $('pt-empty-hint').hidden = true; $('pt-app').classList.remove('is-linking', 'is-drawing-view'); }
    }

    function render(keepPositions) {
        if (isManual()) { window.PTEditor.render(keepPositions); return; }
        setManualChrome(false);
        var vis = visibleSet();
        var old = {};
        S.viewport = null;
        if (keepPositions && S.cy) {
            S.cy.nodes(':childless').forEach(function (n) { old[n.id()] = n.position(); });
            S.viewport = { zoom: S.cy.zoom(), pan: Object.assign({}, S.cy.pan()) };
        }
        if (S.cy) { S.cy.destroy(); }
        var saved = S.map ? (S.map.positions || {}) : (S.data.positions || {});
        var cy = S.cy = cytoscape({
            container: $('pt-cy'), elements: elements(vis), style: styleFor(),
            minZoom: 0.08, maxZoom: 3, wheelSensitivity: 0.25, boxSelectionEnabled: false,
            autoungrabify: false, layout: { name: 'preset' }
        });
        var hasSaved = Object.keys(saved).length > 0;
        if (S.view === 'layered' || S.view === 'location') {
            var pos = layeredPositions(vis, S.view === 'location');
            cy.nodes(':childless').forEach(function (n) {
                var p = old[n.id()] || saved[n.id()] || pos[n.id()];
                if (p) { n.position({ x: p.x, y: p.y }); }
            });
            initialFit(cy, keepPositions);
        } else {
            var known = cy.nodes(':childless').filter(function (n) { return old[n.id()] || saved[n.id()]; });
            known.forEach(function (n) { n.position(old[n.id()] || saved[n.id()]); });
            if (known.length === cy.nodes(':childless').length && known.length > 0) {
                cy.fit(undefined, 40);
            } else {
                var fixed = known.map(function (n) { return { nodeId: n.id(), position: n.position() }; });
                cy.layout(hasFcose ? {
                    name: 'fcose', quality: 'proof', animate: false, randomize: !fixed.length, padding: 40, nodeDimensionsIncludeLabels: true,
                    nodeSeparation: 110, idealEdgeLength: function () { return 150; }, nodeRepulsion: function () { return 12000; },
                    edgeElasticity: function () { return 0.3; }, gravity: 0.3, numIter: 3000, packComponents: true, fixedNodeConstraint: fixed.length ? fixed : undefined
                } : {
                    name: 'cose', animate: false, nodeDimensionsIncludeLabels: true, padding: 40, randomize: true,
                    idealEdgeLength: function () { return 130; }, nodeRepulsion: function () { return 450000; }, gravity: 1, numIter: 2500
                }).run();
            }
        }
        bindEvents(cy);
        startFlow();
        setDirty(false);
        showPanel();
        if (!vis.edges.length && !Object.keys(vis.nodes).length) {
            $('pt-panel').innerHTML = '<div class="pt-empty">Bu filtrelerle gösterilecek cihaz yok.</div>';
        }
    }

    // Çok site varken her şeye sığdırınca yazılar okunmaz: o durumda en büyük siteye yakınlaş
    function initialFit(cy, keep) {
        if (keep && S.viewport) { cy.viewport(S.viewport); return; }
        cy.fit(undefined, 40);
        if (cy.zoom() >= 0.5) { return; }
        var best = null;
        cy.nodes('.site').forEach(function (p) {
            if (/^site:(g0|__none)$/.test(p.id())) { return; } // "Grupsuz" / "Lokasyonsuz" kutusuna odaklanma
            if (!best || p.children().length > best.children().length) { best = p; }
        });
        if (best) { cy.fit(best, 40); if (cy.zoom() > 1.1) { cy.zoom({ level: 1.1, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } }); } }
    }

    function updateInPlace() {
        if (isManual()) { window.PTEditor.refresh(); return; }
        var vis = visibleSet(), cy = S.cy;
        var ids = {};
        Object.keys(vis.nodes).forEach(function (id) { ids[id] = 1; });
        vis.edges.forEach(function (e) { ids[e.id] = 1; });
        if (cy.elements(':childless').length !== Object.keys(ids).length) { render(true); return; }
        Object.keys(vis.nodes).forEach(function (id) {
            var n = vis.nodes[id], el = cy.getElementById(id);
            if (!el.length) { return; }
            el.data({ label: nodeLabel(n), icon: nodeIcon(n) });
            el.classes('s-' + n.status + (n.external ? ' external' : '') + (vendorIcon(n) ? ' vendor' : '') + (S.ego === n.id ? ' ego' : '') + (el.hasClass('faded') ? ' faded' : '') + (el.hasClass('path') ? ' path' : ''));
        });
        vis.edges.forEach(function (e) {
            var el = cy.getElementById(e.id);
            if (!el.length) { return; }
            el.data(Object.assign({ label: edgeLabel(e), w: edgeWidth(e) }, flowData(e)));
            el.classes(edgeClasses(e) + (el.hasClass('faded') ? ' faded' : '') + (el.hasClass('path') ? ' path' : ''));
        });
        showPanel();
    }

    // ---------- Olaylar ----------
    function bindEvents(cy) {
        cy.on('tap', 'node', function (ev) {
            var n = ev.target;
            if (n.hasClass('site')) { return; }
            if (S.trace) { finishTrace(n.id()); return; }
            S.selected = { type: 'node', id: n.id() };
            showPanel();
        });
        cy.on('tap', 'edge', function (ev) { S.selected = { type: 'edge', id: ev.target.id() }; showPanel(); });
        cy.on('tap', function (ev) {
            if (ev.target === cy) { S.selected = null; clearHighlight(); showPanel(); }
        });
        cy.on('dbltap', 'node', function (ev) {
            var n = nodeById(ev.target.id());
            if (n && !n.external) { enterEgo(n.id); }
        });
        cy.on('mouseover', 'edge', function (ev) { ev.target.addClass('hover'); });
        cy.on('mouseout', 'edge', function (ev) { ev.target.removeClass('hover'); });
        cy.on('mouseover', 'node', function (ev) { if (!ev.target.hasClass('site')) { $('pt-cy').style.cursor = 'pointer'; } });
        cy.on('mouseout', 'node', function () { $('pt-cy').style.cursor = ''; });
        cy.on('dragfree', 'node', function () { if (S.map) { markMapDirty(); } else if (cfg.canEdit) { setDirty(true); } });
    }

    function setDirty(v) {
        S.dirty = v;
        var b = $('pt-save');
        if (b) { b.disabled = !v; b.classList.toggle('pt-btn-primary', v); }
    }

    function highlight(ids) {
        var cy = S.cy;
        cy.elements().addClass('faded');
        ids.forEach(function (id) {
            var el = cy.getElementById(id);
            el.removeClass('faded');
            el.ancestors().removeClass('faded');
        });
    }
    function clearHighlight() { if (S.cy) { S.cy.elements().removeClass('faded path'); } }

    function focusNode(id, zoom) {
        var el = S.cy && S.cy.getElementById(id);
        if (!el || !el.length) {
            if (nodeById(id)) { S.selected = { type: 'node', id: id }; showPanel(); }
            return;
        }
        S.cy.elements().unselect();
        el.select();
        var hood = el.closedNeighborhood();
        highlight(hood.map(function (x) { return x.id(); }));
        S.cy.animate({ fit: { eles: hood, padding: 80 }, duration: 350 });
        if (zoom === false) { return; }
        S.selected = { type: 'node', id: id };
        showPanel();
    }

    // ---------- Yol izleme ----------
    function startTrace(fromId) {
        S.trace = fromId;
        var n = nodeById(fromId);
        var box = $('pt-trace');
        box.hidden = false;
        box.innerHTML = '<strong>' + esc(n.name) + '</strong> → hedef cihaza tıklayın <button type="button" class="pt-btn pt-btn-ghost" id="pt-trace-cancel">Vazgeç</button>';
        $('pt-trace-cancel').onclick = cancelTrace;
    }
    function cancelTrace() { S.trace = null; $('pt-trace').hidden = true; clearHighlight(); }
    function finishTrace(toId) {
        var cy = S.cy, from = cy.getElementById(S.trace), to = cy.getElementById(toId);
        var res = cy.elements().not('node.site').aStar({ root: from, goal: to, directed: false });
        var box = $('pt-trace');
        S.trace = null;
        if (!res.found) {
            box.innerHTML = 'Bu iki cihaz arasında görünür bir yol yok. <button type="button" class="pt-btn pt-btn-ghost" id="pt-trace-cancel">Kapat</button>';
            $('pt-trace-cancel').onclick = cancelTrace;
            return;
        }
        highlight(res.path.map(function (x) { return x.id(); }));
        res.path.addClass('path');
        cy.animate({ fit: { eles: res.path, padding: 80 }, duration: 350 });
        var hops = res.path.nodes().map(function (x) { return esc(nodeById(x.id()).name); });
        box.innerHTML = '<strong>' + (hops.length - 1) + ' atlama:</strong> ' + hops.join(' → ') + ' <button type="button" class="pt-btn pt-btn-ghost" id="pt-trace-cancel">Kapat</button>';
        $('pt-trace-cancel').onclick = cancelTrace;
    }

    // ---------- Panel ----------
    function edgesOf(id) { return S.data.edges.filter(function (e) { return e.source === id || e.target === id; }); }

    function showPanel() {
        var p = $('pt-panel');
        if (!S.data) { return; }
        if (isManual()) { window.PTEditor.panel(); return; }
        if (S.selected && S.selected.type === 'node' && nodeById(S.selected.id)) { p.innerHTML = nodePanel(nodeById(S.selected.id)); }
        else if (S.selected && S.selected.type === 'edge' && edgeById(S.selected.id)) { p.innerHTML = edgePanel(edgeById(S.selected.id)); }
        else { p.innerHTML = summaryPanel(); }
        p.querySelectorAll('[data-go]').forEach(function (el) {
            el.addEventListener('click', function () { focusNode(el.getAttribute('data-go')); });
        });
        p.querySelectorAll('[data-edge]').forEach(function (el) {
            el.addEventListener('click', function () {
                S.selected = { type: 'edge', id: el.getAttribute('data-edge') };
                var ed = S.cy.getElementById(S.selected.id);
                if (ed.length) { S.cy.elements().unselect(); ed.select(); S.cy.animate({ fit: { eles: ed.connectedNodes(), padding: 120 }, duration: 300 }); }
                showPanel();
            });
        });
        p.querySelectorAll('[data-unhide]').forEach(function (b) {
            b.addEventListener('click', function () { delete S.hidden[b.getAttribute('data-unhide')]; markMapDirty(); render(false); });
        });
        var hb = p.querySelector('[data-hide]');
        if (hb) { hb.addEventListener('click', function () { S.hidden[hb.getAttribute('data-hide')] = true; S.selected = null; markMapDirty(); render(true); renderChrome(); }); }
        var eb = p.querySelector('[data-ego]');
        if (eb) { eb.addEventListener('click', function () { enterEgo(eb.getAttribute('data-ego')); }); }
        var tb = p.querySelector('[data-trace]');
        if (tb) { tb.addEventListener('click', function () { startTrace(tb.getAttribute('data-trace')); }); }
    }
    function edgeById(id) {
        for (var i = 0; i < S.data.edges.length; i++) { if (S.data.edges[i].id === id) { return S.data.edges[i]; } }
        return null;
    }

    function nodePanel(n) {
        var h = '<div class="pt-ph">' + (window.PharusIcons ? '<span class="pt-kind">' + window.PharusIcons.svg(n.kind, n.external ? 'external' : null, 42) + '</span>' : '') +
            '<div class="pt-ph-main"><h2>' + esc(n.name) + '</h2><div class="pt-muted">' + esc(n.hardware || (n.external ? 'LLDP/CDP ile görülen, Pharus\'ta izlenmeyen cihaz' : '')) + '</div></div>' +
            '<span class="pt-badge-s st-' + esc(n.status) + '">' + esc(stateText(n.status)) + '</span></div>';
        h += '<dl class="pt-dl">';
        if (n.ip) { h += '<dt>IP</dt><dd class="pt-mono">' + esc(n.ip) + '</dd>'; }
        if (n.os || n.version) { h += '<dt>OS</dt><dd>' + esc([n.os, n.version].filter(Boolean).join(' ')) + '</dd>'; }
        h += '<dt>Lokasyon</dt><dd>' + esc(n.location || 'Lokasyonsuz') + '</dd>';
        h += '<dt>Katman</dt><dd>' + esc(layerName(n.layer)) + '</dd>';
        if (window.PharusIcons) { h += '<dt>Tip</dt><dd>' + esc(window.PharusIcons.labels[n.kind] || n.kind) + '</dd>'; }
        if (!n.external && n.groups) {
            var gl = (S.data.groups || []).filter(function (g) { return n.groups.indexOf(g.id) >= 0; }).map(function (g) { return g.name; });
            h += '<dt>Gruplar</dt><dd>' + esc(gl.join(', ') || 'Grupsuz') + '</dd>';
        }
        if (!n.external) { h += '<dt>Alarmlar</dt><dd>' + (n.alerts.critical || 0) + ' kritik · ' + (n.alerts.warning || 0) + ' uyarı</dd>'; }
        h += '</dl>';

        var es = edgesOf(n.id);
        h += '<h3>Komşular (' + es.length + ')</h3>';
        if (!es.length) { h += '<div class="pt-muted">Komşu yok.</div>'; }
        es.sort(function (a, b) { return rank(b.state) - rank(a.state); }).forEach(function (e) {
            var other = nodeById(e.source === n.id ? e.target : e.source);
            var m = e.members[0] || {};
            var mine = e.source === n.id ? m.local_port : m.remote_port, theirs = e.source === n.id ? m.remote_port : m.local_port;
            var sp = (mediaTag(e) ? mediaTag(e) + ' ' : '') + e.speed_label;
            var ports = e.count > 1 ? (e.bundle || e.count + ' link') + ' · ' + sp : (mine + ' ↔ ' + theirs + ' · ' + sp);
            var right = e.state === 'down' ? 'DOWN' : e.state === 'degraded' ? e.up_count + '/' + e.count : (e.oob ? 'yönetim' : pct(e.util));
            h += '<div class="pt-nb" data-edge="' + esc(e.id) + '"><span class="pt-dot s-' + (e.oob && e.state === 'up' ? 'oob' : esc(e.state)) + '"></span>' +
                '<span class="pt-nb-main"><span class="pt-nb-name">' + esc(other.name) + '</span><span class="pt-mono pt-muted">' + esc(ports) + '</span></span>' +
                '<span class="pt-mono">' + esc(right) + '</span></div>';
        });
        if (n.location_mismatch) {
            h += '<div class="pt-alert">Lokasyon kaydı "' + esc(n.location || 'boş') + '", ancak bağlı olduğu cihazların çoğu "' + esc(n.location_mismatch) + '" lokasyonunda. Kaydı kontrol edin.</div>';
        }
        var problems = es.filter(function (e) { return e.state !== 'up'; });
        if (n.status === 'down') { h += '<div class="pt-alert is-crit">Cihaz erişilemiyor (Pharus: down).</div>'; }
        else if (problems.length) {
            h += '<div class="pt-alert' + (problems.some(function (e) { return e.state === 'down' || e.state === 'critical'; }) ? ' is-crit' : '') + '">' +
                problems.length + ' linkte sorun var: ' + problems.map(function (e) { return esc(nodeById(e.source === n.id ? e.target : e.source).name) + ' (' + esc(stateText(e.state)) + ')'; }).join(', ') + '</div>';
        }
        h += '<div class="pt-actions">';
        if (n.url) { h += '<a class="pt-btn pt-btn-primary" href="' + esc(n.url) + '">Cihaz sayfası</a>'; }
        if (!n.external && S.ego !== n.id) { h += '<button type="button" class="pt-btn" data-ego="' + esc(n.id) + '">Bu cihazın topolojisi</button>'; }
        h += '<button type="button" class="pt-btn" data-trace="' + esc(n.id) + '">Yolu izle</button>';
        if (S.ego !== n.id) { h += '<button type="button" class="pt-btn pt-btn-ghost" data-hide="' + esc(n.id) + '" title="Bu görünümden / haritadan çıkar">Haritadan çıkar</button>'; }
        h += '</div>';
        return h;
    }
    function rank(s) { return { down: 5, critical: 4, degraded: 3, warning: 2, up: 0 }[s] || 0; }
    function layerName(l) {
        for (var i = 0; i < S.data.layers.length; i++) { if (S.data.layers[i].id === l) { return S.data.layers[i].name; } }
        return l;
    }

    function edgePanel(e) {
        var a = nodeById(e.source), b = nodeById(e.target);
        var h = '<div class="pt-ph"><div class="pt-ph-main"><h2>' + esc(a.name) + ' ↔ ' + esc(b.name) + '</h2>' +
            '<div class="pt-muted">' + esc([e.bundle, e.speed_label, e.oob ? 'yönetim' : ''].filter(Boolean).join(' · ')) + '</div></div>' +
            '<span class="pt-badge-s st-' + esc(e.state) + '">' + esc(stateText(e.state)) + '</span></div>';
        h += '<dl class="pt-dl"><dt>Toplam hız</dt><dd>' + esc(e.speed_label) + '</dd><dt>Doluluk</dt><dd>' + pct(e.util) + '</dd>' +
            (e.bps_fwd || e.bps_rev ? '<dt>Trafik</dt><dd class="pt-mono">' + esc(a.name) + ' → ' + esc(bps(e.bps_fwd)) + '<br>' + esc(b.name) + ' → ' + esc(bps(e.bps_rev)) + '</dd>' : '') +
            '<dt>Üyeler</dt><dd>' + e.up_count + ' / ' + e.count + ' up</dd>' +
            (e.media_label ? '<dt>Kablo</dt><dd>' + esc(e.media_label) + (e.media_guess ? ' <span class="pt-muted">(SFP bilgisi yok, hız ve port adından tahmin)</span>' : '') + '</dd>' : '') +
            (e.by_name === 'mac' ? '<dt>Eşleştirme</dt><dd>LLDP komşusu port olarak NIC MAC adresi bildirdi; bu MAC Pharus\'taki cihazın portuyla birebir eşleşti.</dd>' : '') +
            (e.by_name === 'name' ? '<dt>Eşleştirme</dt><dd>LibreNMS bu komşuyu eşleştirmemişti; LLDP adı tek cihaza denk geldiği, uzak port o cihazda bulunduğu ve cihaz grupları uyuştuğu için bağlandı.</dd>' : '') +
            (e.l3 ? '<dt>Kaynak</dt><dd>ARP/MAC eşleşmesi (LLDP/CDP yok, fiziksel kablo olmayabilir)</dd>' : '') + '</dl>';
        h += '<h3>Fiziksel linkler</h3><table class="pt-table"><thead><tr><th>' + esc(a.name) + '</th><th>' + esc(b.name) + '</th><th>Kablo</th><th>Hız</th><th>Doluluk</th></tr></thead><tbody>';
        e.members.forEach(function (m) {
            var u = m.util == null ? 0 : Math.min(100, m.util);
            var col = !m.up ? C.crit : (m.util >= S.data.thresholds.critical ? C.crit : m.util >= S.data.thresholds.warning ? C.warn : C.ok);
            h += '<tr><td class="pt-mono">' + esc(m.local_port) + '</td><td class="pt-mono">' + esc(m.remote_port) + '</td><td title="' + esc(m.xcvr || (m.media_guess ? 'Tahmini' : '')) + '">' + esc((m.media_label || '—') + (m.media_guess && m.media_label ? '?' : '')) +
                (m.xcvr ? '<div class="pt-muted pt-mono" style="font-size:10px">' + esc(m.xcvr) + '</div>' : '') + '</td><td class="pt-mono">' + esc(m.speed_label) + '</td><td class="pt-mono">' +
                (m.up ? pct(m.util) + '<div class="pt-bar"><i style="width:' + u + '%;background:' + col + '"></i></div>' : '<span style="color:#FFB4B2">DOWN</span>') + '</td></tr>';
        });
        h += '</tbody></table><div class="pt-muted" style="margin-top:8px">Kaynak: ' + esc(Array.from(new Set(e.members.map(function (m) { return m.protocol; }))).join(', ')) + '</div>';
        h += '<div class="pt-actions"><button type="button" class="pt-btn" data-go="' + esc(a.id) + '">' + esc(a.name) + '</button><button type="button" class="pt-btn" data-go="' + esc(b.id) + '">' + esc(b.name) + '</button></div>';
        return h;
    }

    function summaryPanel() {
        var d = S.data, s = d.summary;
        var h = '<h2>Özet</h2><div class="pt-muted" style="margin-top:2px">Ayrıntı için bir cihaza ya da linke tıklayın.</div>';
        h += '<div class="pt-kpis"><div class="pt-kpi"><b>' + s.devices + '</b><span>izlenen cihaz</span></div>' +
            '<div class="pt-kpi' + (s.devices_down ? ' is-crit' : '') + '"><b>' + s.devices_down + '</b><span>cihaz down</span></div>' +
            '<div class="pt-kpi"><b>' + s.links + '</b><span>fiziksel link</span></div>' +
            '<div class="pt-kpi"><b>' + s.external + '</b><span>Pharus dışı komşu</span></div></div>';
        var probs = d.edges.filter(function (e) { return e.state !== 'up'; }).sort(function (a, b) { return rank(b.state) - rank(a.state); });
        var downNodes = d.nodes.filter(function (n) { return n.status === 'down'; });
        h += '<h3>Sorunlar (' + (probs.length + downNodes.length) + ')</h3>';
        if (!probs.length && !downNodes.length) { h += '<div class="pt-muted">Topolojide sorun yok.</div>'; }
        downNodes.forEach(function (n) {
            h += '<button type="button" class="pt-problem" data-go="' + esc(n.id) + '"><span class="pt-badge-s st-down">Down</span> <strong>' + esc(n.name) + '</strong><div class="pt-muted">' + esc(n.location) + '</div></button>';
        });
        var hiddenIds = Object.keys(S.hidden).filter(function (k) { return S.hidden[k] && nodeById(k); });
        if (hiddenIds.length) {
            h += '<h3>Haritadan çıkarılanlar (' + hiddenIds.length + ')</h3>';
            hiddenIds.forEach(function (k) {
                h += '<button type="button" class="pt-problem" data-unhide="' + esc(k) + '"><strong>' + esc(nodeById(k).name) + '</strong> <span class="pt-muted">· geri ekle</span></button>';
            });
        }
        var mism = d.nodes.filter(function (n) { return n.location_mismatch; });
        if (mism.length) {
            h += '<h3>Lokasyon kaydı tutarsız (' + mism.length + ')</h3><div class="pt-muted" style="margin-bottom:4px">Bağlı olduğu cihazlarla farklı lokasyonda görünen cihazlar.</div>';
            mism.slice(0, 30).forEach(function (n) {
                h += '<button type="button" class="pt-problem" data-go="' + esc(n.id) + '"><strong>' + esc(n.name) + '</strong><div class="pt-muted">' + esc(n.location || 'boş') + ' → ' + esc(n.location_mismatch) + '</div></button>';
            });
            h += '<h3>Link sorunları</h3>';
        }
        probs.slice(0, 40).forEach(function (e) {
            h += '<button type="button" class="pt-problem" data-edge="' + esc(e.id) + '"><span class="pt-badge-s st-' + esc(e.state) + '">' + esc(stateText(e.state)) + '</span> <strong>' +
                esc(nodeById(e.source).name) + ' ↔ ' + esc(nodeById(e.target).name) + '</strong><div class="pt-muted pt-mono">' + esc(edgeLabel(e)) + '</div></button>';
        });
        return h;
    }

    // ---------- Üst bölüm ----------
    function renderChrome() {
        var d = S.data, s = d.summary;
        $('pt-sub').textContent = (d.sources || ['LLDP/CDP']).join(' + ') + ' komşulukları · güncellendi ' + timeAgo(d.generated_at) + ' · ' + cfg.refresh + ' sn\'de bir yenilenir';
        document.querySelectorAll('.pt-thr-warn').forEach(function (el) { el.textContent = d.thresholds.warning; });
        document.querySelectorAll('.pt-thr-crit').forEach(function (el) { el.textContent = d.thresholds.critical; });
        var sitesBox = $('pt-sites');
        var linkedIds = {};
        d.edges.forEach(function (e) { linkedIds[e.source] = 1; linkedIds[e.target] = 1; });
        var counts = {};
        d.nodes.forEach(function (n) {
            if (n.external) { return; }
            if (!S.showIsolated && !linkedIds[n.id]) { return; }
            groupKeys(n).forEach(function (k) { counts[k] = (counts[k] || 0) + 1; });
        });
        $('pt-group-label').textContent = { group: 'Cihaz grupları', cluster: 'Bağlantı kümeleri', location: 'Lokasyonlar', none: 'Tüm ağ' }[S.groupBy];
        var q = (S.groupFilter || '').toLocaleLowerCase('tr');
        var list = groupList().filter(function (st) { return counts[st.id] && st.id !== '_all'; })
            .sort(function (a, b) {
                var la = a.id === 'g0' || a.id === '__none', lb = b.id === 'g0' || b.id === '__none';
                return (la - lb) || counts[b.id] - counts[a.id] || a.name.localeCompare(b.name, 'tr');
            });
        var shown = q ? list.filter(function (st) { return st.name.toLocaleLowerCase('tr').indexOf(q) >= 0; }) : list;
        var html = shown.map(function (st) {
            var on = !S.sitesOff[st.id];
            return '<button type="button" class="pt-g' + (on ? ' is-on' : '') + '" data-site="' + esc(st.id) + '" aria-pressed="' + on + '" title="Tık: göster/gizle · Alt+tık: yalnızca bu grup">' +
                '<span class="cb"></span><span class="nm">' + esc(st.name) + '</span>' + (st.problems ? '<span class="pb">' + st.problems + '</span>' : '') + '<span class="ct">' + counts[st.id] + '</span></button>';
        }).join('');
        if (!shown.length) { html = '<div class="pt-muted" style="padding:8px">' + (q ? 'Eşleşen grup yok.' : 'Grup yok.') + '</div>'; }
        sitesBox.innerHTML = html;
        sitesBox.querySelectorAll('[data-site]').forEach(function (b) {
            b.addEventListener('click', function (ev) {
                var id = b.getAttribute('data-site');
                if (ev.altKey || ev.metaKey) { // yalnızca bu grup
                    groupList().forEach(function (x) { S.sitesOff[x.id] = x.id !== id; });
                } else { S.sitesOff[id] = !S.sitesOff[id]; }
                markMapDirty(); renderChrome(); render(false);
            });
        });
        var iconBox = $('pt-icons');
        if (iconBox && window.PharusIcons) {
            var present = {};
            d.nodes.forEach(function (n) { present[n.kind || 'generic'] = 1; });
            iconBox.innerHTML = window.PharusIcons.kinds.filter(function (k) { return present[k]; }).map(function (k) {
                return '<span>' + window.PharusIcons.svg(k, null, 26) + esc(window.PharusIcons.labels[k]) + '</span>';
            }).join('');
        }
        var c = '<span class="pt-counter"><i></i><b>' + (s.devices - s.devices_down) + '</b>/' + s.devices + ' cihaz up</span><span class="pt-counter"><b>' + s.links + '</b> link</span>';
        if (s.devices_down) { c += '<span class="pt-counter is-crit"><i></i><b>' + s.devices_down + '</b> cihaz down</span>'; }
        if (s.edges_down) { c += '<span class="pt-counter is-crit"><i></i><b>' + s.edges_down + '</b> link down</span>'; }
        if (s.edges_degraded) { c += '<span class="pt-counter is-warn"><i></i><b>' + s.edges_degraded + '</b> eksik bundle</span>'; }
        if (s.edges_high_util) { c += '<span class="pt-counter is-warn"><i></i><b>' + s.edges_high_util + '</b> yüksek doluluk</span>'; }
        $('pt-counters').innerHTML = c;
    }

    function applyFocus() {
        if (cfg.mapId) { openMap(cfg.mapId); return; }
        if (cfg.focus && nodeById('d' + cfg.focus)) {
            S.egoDepth = Math.min(3, Math.max(1, parseInt(cfg.depth, 10) || 2));
            enterEgo('d' + cfg.focus);
        }
    }

    function enterEgo(id) {
        S.ego = id;
        markMapDirty();
        S.selected = { type: 'node', id: id };
        syncUrl();
        renderEgoBar();
        render(false);
    }
    function exitEgo() {
        var last = S.ego;
        S.ego = null;
        syncUrl();
        renderEgoBar();
        render(false);
        if (last) { setTimeout(function () { focusNode(last); }, 30); }
    }
    function syncUrl() {
        try {
            var u = new URL(window.location.href);
            if (S.ego) { u.searchParams.set('device', S.ego.slice(1)); u.searchParams.set('depth', S.egoDepth); }
            else { u.searchParams.delete('device'); u.searchParams.delete('depth'); }
            if (S.map && S.map.id) { u.searchParams.set('map', S.map.id); u.searchParams.delete('device'); u.searchParams.delete('depth'); } else { u.searchParams.delete('map'); }
            window.history.replaceState(null, '', u.toString());
        } catch (e) { /* eski tarayıcı */ }
    }
    function renderEgoBar() {
        var bar = $('pt-ego');
        if (!S.ego || !nodeById(S.ego)) { bar.hidden = true; return; }
        var n = nodeById(S.ego);
        bar.hidden = false;
        bar.innerHTML = '<strong>' + esc(n.name) + '</strong> çevresi' +
            '<span class="pt-ego-sep"></span>Derinlik ' + [1, 2, 3].map(function (k) {
                return '<button type="button" class="pt-chip' + (S.egoDepth === k ? ' is-on' : '') + '" data-depth="' + k + '">' + k + ' atlama</button>';
            }).join('') +
            '<span class="pt-ego-sep"></span>' + (n.url ? '<a class="pt-btn" href="' + esc(n.url) + '">Cihaz sayfası</a>' : '') +
            '<button type="button" class="pt-btn pt-btn-light" id="pt-ego-exit">Tüm ağa dön</button>';
        bar.querySelectorAll('[data-depth]').forEach(function (b) {
            b.addEventListener('click', function () { S.egoDepth = parseInt(b.getAttribute('data-depth'), 10); syncUrl(); renderEgoBar(); render(false); });
        });
        $('pt-ego-exit').addEventListener('click', exitEgo);
    }

    // ---------- Düğmeler ----------
    document.querySelectorAll('[data-view]').forEach(function (b) {
        b.addEventListener('click', function () {
            if (S.view === b.getAttribute('data-view')) { return; }
            if (S.dirty && !window.confirm('Kaydedilmemiş yerleşim değişiklikleri kaybolacak. Devam edilsin mi?')) { return; }
            S.view = b.getAttribute('data-view');
            markMapDirty();
            document.querySelectorAll('[data-view]').forEach(function (x) { x.classList.toggle('is-on', x === b); });
            load(false);
        });
    });
    document.querySelectorAll('[data-toggle]').forEach(function (b) {
        b.addEventListener('click', function () {
            var k = b.getAttribute('data-toggle');
            S[k] = !S[k];
            b.classList.toggle('is-on', S[k]);
            b.setAttribute('aria-pressed', S[k]);
            if (k === 'showIsolated') { renderChrome(); }
            markMapDirty();
            // Görünen cihaz kümesi değişince yerleşimi baştan hesapla; yalnızca etiket değişince yerinde kal
            render(k === 'allLabels');
        });
    });
    var search = $('pt-search');
    search.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter') { return; }
        var q = search.value.trim().toLocaleLowerCase('tr');
        if (!q) { clearHighlight(); return; }
        var hit = S.data.nodes.filter(function (n) {
            return (n.name.toLocaleLowerCase('tr').indexOf(q) >= 0 || (n.ip || '').indexOf(q) >= 0 || (n.hostname || '').toLocaleLowerCase('tr').indexOf(q) >= 0);
        });
        hit.sort(function (a, b) { return (S.cy.getElementById(b.id).length ? 1 : 0) - (S.cy.getElementById(a.id).length ? 1 : 0); });
        if (hit.length) { focusNode(hit[0].id); } else { search.setCustomValidity('Bulunamadı'); search.reportValidity(); setTimeout(function () { search.setCustomValidity(''); }, 1500); }
    });

    var save = $('pt-save');
    if (save) {
        save.addEventListener('click', function () {
            if (S.map) { saveMap(S.map.id, S.map.name); return; }
            var positions = {};
            S.cy.nodes(':childless').forEach(function (n) { positions[n.id()] = n.position(); });
            Object.assign(positions, Object.assign({}, S.data.positions || {}, positions));
            save.disabled = true;
            fetch(cfg.saveUrl, {
                method: 'POST', credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': csrf },
                body: JSON.stringify({ view: S.view, positions: positions })
            }).then(function (r) {
                if (!r.ok) { throw new Error('HTTP ' + r.status); }
                S.data.positions = positions;
                setDirty(false);
                notify('Yerleşim kaydedildi', 'success');
            }).catch(function (e) { save.disabled = false; notify('Kaydedilemedi: ' + e.message, 'error'); });
        });
    }
    var reset = $('pt-reset');
    if (reset) {
        reset.addEventListener('click', function () {
            if (!window.confirm('Bu görünümün kayıtlı yerleşimi silinip otomatik yerleşime dönülecek. Emin misiniz?')) { return; }
            fetch(cfg.resetUrl, {
                method: 'POST', credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': csrf },
                body: JSON.stringify({ view: S.view })
            }).then(function () { load(false); });
        });
    }

    var exp = $('pt-export'), expList = $('pt-export-list');
    exp.addEventListener('click', function () { expList.hidden = !expList.hidden; exp.setAttribute('aria-expanded', String(!expList.hidden)); });
    document.addEventListener('click', function (ev) { if (!exp.contains(ev.target) && !expList.contains(ev.target)) { expList.hidden = true; } });
    expList.querySelectorAll('[data-export]').forEach(function (b) {
        b.addEventListener('click', function () {
            expList.hidden = true;
            var kind = b.getAttribute('data-export'), stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
            if (kind === 'png') { download(S.cy.png({ full: true, scale: 2, bg: theme().canvas, output: 'blob' }), 'topoloji-' + stamp + '.png'); }
            if (kind === 'svg' && S.cy.svg) { download(new Blob([S.cy.svg({ full: true, bg: theme().canvas })], { type: 'image/svg+xml' }), 'topoloji-' + stamp + '.svg'); }
            var title = (S.map ? S.map.name : (S.ego && nodeById(S.ego) ? nodeById(S.ego).name + ' topolojisi' : 'Ağ topolojisi'));
            if (kind === 'vsdx' && window.PharusExport) {
                notify('Visio dosyası hazırlanıyor…', 'success');
                window.PharusExport.vsdx(S.cy, S.data, title).then(function (b) { download(b, fileName(title) + '.vsdx'); })
                    .catch(function (e) { notify('Visio dışa aktarma başarısız: ' + e.message, 'error'); });
            }
            if (kind === 'drawio' && window.PharusExport) {
                window.PharusExport.drawio(S.cy, S.data, title).then(function (x) { download(new Blob([x], { type: 'application/xml' }), fileName(title) + '.drawio'); });
            }
            if (kind === 'json') { download(new Blob([JSON.stringify(S.data, null, 2)], { type: 'application/json' }), 'topoloji-' + stamp + '.json'); }
        });
    });
    function fileName(t) {
        return String(t).replace(/[^\p{L}\p{N} _.-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'topoloji';
    }
    function download(blob, name) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }
    function notify(msg, type) {
        if (window.toastr) { window.toastr[type === 'error' ? 'error' : 'success'](msg); } else { $('pt-sub').textContent = msg; }
    }

    // ---------- Kayıtlı haritalar ----------
    function currentState() {
        return { groupBy: S.groupBy, sitesOff: S.sitesOff, onlyProblems: S.onlyProblems, hideOob: S.hideOob, hideExternal: S.hideExternal,
            showIsolated: S.showIsolated, allLabels: S.allLabels, ego: S.ego, egoDepth: S.egoDepth, view: S.view,
            hidden: Object.keys(S.hidden).filter(function (k) { return S.hidden[k]; }) };
    }
    function applyState(st) {
        S.groupBy = st.groupBy || 'group';
        S.sitesOff = st.sitesOff && !Array.isArray(st.sitesOff) ? st.sitesOff : {};
        ['onlyProblems', 'hideOob', 'hideExternal', 'showIsolated', 'allLabels'].forEach(function (k) { S[k] = !!st[k]; });
        S.ego = st.ego || null;
        S.egoDepth = st.egoDepth || 2;
        S.view = st.view || 'layered';
        S.hidden = {};
        (st.hidden || []).forEach(function (k) { S.hidden[k] = true; });
        $('pt-groupby').value = S.groupBy;
        document.querySelectorAll('[data-toggle]').forEach(function (b) { var k = b.getAttribute('data-toggle'); b.classList.toggle('is-on', !!S[k]); });
        document.querySelectorAll('[data-view]').forEach(function (x) { x.classList.toggle('is-on', x.getAttribute('data-view') === S.view); });
    }
    function markMapDirty() {
        if (S.map) { S.mapDirty = true; renderMapBar(); }
    }
    function renderMapBar() {
        var t = $('pt-title'), btn = $('pt-maps-label');
        t.textContent = S.map ? (S.map.name || 'Adsız çizim') : 'Ağ topolojisi';
        btn.textContent = S.map ? (S.map.name || 'Adsız çizim') + (S.mapDirty ? ' •' : '') : 'Haritalar';
        var list = $('pt-maps-list');
        var h = '', manual = isManual();
        if (cfg.canMap) {
            h += '<button type="button" data-map-act="draw"><b>+ Yeni çizim</b><span class="pt-muted">boş sayfa</span></button>';
            if (!manual) { h += '<button type="button" data-map-act="new">+ Bu görünümü otomatik harita olarak kaydet</button>'; }
            if (S.map && !manual && S.map.id) { h += '<button type="button" data-map-act="update">Haritayı güncelle' + (S.mapDirty ? ' (değişiklik var)' : '') + '</button>'; }
            if (manual && window.PTEditor && !window.PTEditor.editing()) { h += '<button type="button" data-map-act="edit">Çizimi düzenle</button>'; }
            if (S.map && S.map.id) { h += '<button type="button" data-map-act="delete" class="pt-btn-danger">Haritayı sil</button>'; }
        }
        if (S.map) { h += '<button type="button" data-map-act="close">Haritayı kapat · tüm ağa dön</button>'; }
        h += '<div class="pt-menu-sep"></div><div class="pt-menu-h">Kayıtlı haritalar</div>';
        h += cfg.maps.length ? cfg.maps.map(function (m) {
            return '<button type="button" data-map-open="' + esc(m.id) + '"' + (S.map && S.map.id === m.id ? ' class="is-on"' : '') + '><span>' + esc(m.name) + '<span class="pt-muted"> · ' + esc(m.created_by || '') + '</span></span>' +
                '<span class="pt-map-tag' + (m.mode === 'manual' ? ' is-draw' : '') + '">' + (m.mode === 'manual' ? 'Çizim' : 'Otomatik') + '</span></button>';
        }).join('') : '<div class="pt-muted" style="padding:8px 10px">Henüz kayıtlı harita yok.</div>';
        list.innerHTML = h;
        list.querySelectorAll('[data-map-open]').forEach(function (b) { b.addEventListener('click', function () { list.hidden = true; if (isManual() && !window.PTEditor.confirmLeave()) { return; } openMap(b.getAttribute('data-map-open')); }); });
        list.querySelectorAll('[data-map-act]').forEach(function (b) {
            b.addEventListener('click', function () {
                list.hidden = true;
                var a = b.getAttribute('data-map-act');
                if (a === 'draw') { startDrawing(); }
                if (a === 'edit') { window.PTEditor.edit(); }
                if (a === 'new') { saveMap(null); }
                if (a === 'update') { saveMap(S.map.id, S.map.name); }
                if (a === 'close') { closeMap(); }
                if (a === 'delete') { deleteMap(); }
            });
        });
    }
    function startDrawing() {
        if (!window.PTEditor) { return; }
        if (isManual() && !window.PTEditor.confirmLeave()) { return; }
        var seed = null;
        if (S.cy && !isManual()) { // mevcut görünümü çizime kopyalamak için hazırla
            seed = { nodes: [], zones: [] };
            S.cy.nodes(':childless').forEach(function (n) { seed.nodes.push({ id: n.id(), x: n.position('x'), y: n.position('y') }); });
            S.cy.nodes('.site').forEach(function (z) { var bb = z.boundingBox({ includeLabels: false }); seed.zones.push({ name: z.data('label'), x: bb.x1 + bb.w / 2, y: bb.y1 + bb.h / 2, w: bb.w, h: bb.h }); });
        }
        S.ego = null; renderEgoBar();
        window.PTEditor.create(seed);
    }

    function positionsNow() {
        var pos = {};
        if (S.cy) { S.cy.nodes(':childless').forEach(function (n) { pos[n.id()] = n.position(); }); }
        return pos;
    }
    function api(method, url, body) {
        return fetch(url, { method: method, credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': csrf },
            body: body ? JSON.stringify(body) : undefined
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { throw new Error(j.message || ('HTTP ' + r.status)); } return j; });
        });
    }
    function saveMap(id, name) {
        if (!id) {
            var suggested = S.ego && nodeById(S.ego) ? nodeById(S.ego).name + ' çevresi' : '';
            name = window.prompt('Harita adı:', suggested);
            if (!name || !name.trim()) { return; }
        }
        api('POST', cfg.mapsUrl, { id: id, name: name.trim(), state: currentState(), positions: positionsNow() }).then(function (r) {
            var entry = { id: r.id, name: r.name, created_by: cfg.user, updated_at: new Date().toISOString() };
            cfg.maps = cfg.maps.filter(function (m) { return m.id !== r.id; }).concat([entry]).sort(function (a, b) { return a.name.localeCompare(b.name, 'tr'); });
            S.map = { id: r.id, name: r.name, positions: positionsNow() };
            S.mapDirty = false;
            syncUrl(); renderMapBar(); setDirty(false);
            notify('Harita kaydedildi: ' + r.name, 'success');
        }).catch(function (e) { notify('Kaydedilemedi: ' + e.message, 'error'); });
    }
    function openMap(id) {
        api('GET', cfg.mapsUrl + '/' + encodeURIComponent(id)).then(function (m) {
            if (m.mode === 'manual' && window.PTEditor) { S.ego = null; renderEgoBar(); window.PTEditor.open(m, false); return; }
            S.map = { id: m.id, name: m.name, positions: m.positions || {} };
            S.mapDirty = false;
            applyState(m.state || {});
            syncUrl(); renderMapBar(); renderEgoBar(); renderChrome(); render(false);
        }).catch(function (e) { notify('Harita açılamadı: ' + e.message, 'error'); });
    }
    function closeMap() {
        if (isManual() && !window.PTEditor.confirmLeave()) { return; }
        S.map = null; S.mapDirty = false;
        applyState({ groupBy: cfg.grouping || 'group' });
        syncUrl(); renderMapBar(); renderEgoBar(); renderChrome(); render(false);
    }
    function deleteMap() {
        if (!S.map || !window.confirm('"' + S.map.name + '" haritası silinsin mi? Bu işlem geri alınamaz.')) { return; }
        var id = S.map.id;
        api('DELETE', cfg.mapsUrl + '/' + encodeURIComponent(id)).then(function () {
            cfg.maps = cfg.maps.filter(function (m) { return m.id !== id; });
            if (window.PTEditor) { window.PTEditor.discard(); }
            closeMap();
            notify('Harita silindi', 'success');
        }).catch(function (e) { notify('Silinemedi: ' + e.message, 'error'); });
    }
    var mapsBtn = $('pt-maps'), mapsList = $('pt-maps-list');
    mapsBtn.addEventListener('click', function () { renderMapBar(); mapsList.hidden = !mapsList.hidden; });
    document.addEventListener('click', function (ev) { if (!mapsBtn.contains(ev.target) && !mapsList.contains(ev.target)) { mapsList.hidden = true; } });
    renderMapBar();

    if (['type', 'iso', 'vendor'].indexOf(S.iconStyle) < 0) { S.iconStyle = 'type'; }
    if (window.PharusIcons) { window.PharusIcons.setStyle(S.iconStyle); }
    document.querySelectorAll('[data-icons]').forEach(function (b) {
        b.classList.toggle('is-on', b.getAttribute('data-icons') === S.iconStyle);
        b.addEventListener('click', function () {
            S.iconStyle = b.getAttribute('data-icons');
            if (window.PharusIcons) { window.PharusIcons.setStyle(S.iconStyle); }
            try { localStorage.setItem('pt-icon-style', S.iconStyle); } catch (e) { /* tarayıcı depolaması kapalı */ }
            document.querySelectorAll('[data-icons]').forEach(function (x) { x.classList.toggle('is-on', x === b); });
            render(true); renderChrome();
        });
    });

    var gsel = $('pt-groupby');
    gsel.value = S.groupBy;
    gsel.addEventListener('change', function () {
        S.groupBy = gsel.value; S.sitesOff = {}; S.showAllSites = false; markMapDirty();
        renderChrome(); render(false);
    });

    // Harita kontrolleri
    document.querySelectorAll('[data-zoom]').forEach(function (b) {
        b.addEventListener('click', function () {
            var cy = S.cy, k = b.getAttribute('data-zoom');
            if (!cy) { return; }
            if (k === 'fit') { cy.animate({ fit: { eles: cy.elements(), padding: 40 }, duration: 250 }); return; }
            cy.animate({ zoom: { level: cy.zoom() * (k === 'in' ? 1.3 : 1 / 1.3), renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } }, duration: 150 });
        });
    });

    var flowBtn = $('pt-flow');
    if (flowBtn) {
        flowBtn.classList.toggle('is-on', S.flow);
        flowBtn.addEventListener('click', function () {
            S.flow = !S.flow;
            flowBtn.classList.toggle('is-on', S.flow);
            try { localStorage.setItem('pt-flow', S.flow ? '1' : '0'); } catch (e) { /* depolama kapalı */ }
            render(true);
        });
    }
    var drawBtn = $('pt-draw');
    if (drawBtn) { drawBtn.addEventListener('click', startDrawing); }
    function applyTheme() {
        $('pt-app').setAttribute('data-theme', S.theme);
        if (S.cy) { S.cy.style(styleFor()); }
    }
    $('pt-theme').addEventListener('click', function () {
        S.theme = S.theme === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem('pt-theme', S.theme); } catch (e) { /* depolama kapalı */ }
        applyTheme();
    });
    applyTheme();
    var lg = $('pt-legend');
    try { lg.setAttribute('data-open', localStorage.getItem('pt-legend') === '1' ? '1' : '0'); } catch (e) { /* depolama kapalı */ }
    $('pt-legend-toggle').addEventListener('click', function () {
        var open = lg.getAttribute('data-open') !== '1';
        lg.setAttribute('data-open', open ? '1' : '0');
        try { localStorage.setItem('pt-legend', open ? '1' : '0'); } catch (e) { /* depolama kapalı */ }
    });
    $('pt-group-filter').addEventListener('input', function (ev) { S.groupFilter = ev.target.value; renderChrome(); });
    document.querySelectorAll('[data-groups]').forEach(function (b) {
        b.addEventListener('click', function () {
            var all = b.getAttribute('data-groups') === 'all';
            S.sitesOff = {};
            if (!all) { groupList().forEach(function (x) { S.sitesOff[x.id] = true; }); }
            markMapDirty(); renderChrome(); render(false);
        });
    });

    // Çizim editörünün kullandığı iç işlevler
    window.PT = {
        S: S, cfg: cfg, C: C, $: $, esc: esc, pct: pct, stateText: stateText, nodeById: nodeById, edgeById: edgeById,
        nodeIcon: nodeIcon, nodeLabel: nodeLabel, edgeLabel: edgeLabel, edgeWidth: edgeWidth, edgeClasses: edgeClasses,
        styleFor: styleFor, theme: theme, nodePanel: nodePanel, edgePanel: edgePanel, showPanel: showPanel, renderMapBar: renderMapBar,
        renderChrome: renderChrome, api: api, notify: notify, syncUrl: syncUrl, closeMap: closeMap, render: render, setManualChrome: setManualChrome,
        layerName: layerName, flowData: flowData, startFlow: startFlow, bps: bps, heat: heat
    };

    load(false);
    S.timer = setInterval(function () { if (!document.hidden && !S.dirty && !(window.PTEditor && window.PTEditor.busy())) { load(true); } }, cfg.refresh * 1000);
})();
