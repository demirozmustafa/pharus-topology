/* Pharus Topology – elle harita çizimi.
 * Boş bir sayfaya Pharus cihazlarını ya da serbest şekilleri sürükleyip bırakma, bağlama, bölge ve not ekleme.
 * Pharus cihazlarının durumu ve aralarındaki LLDP/CDP linkleri canlı gelir; elle çizilen her şey haritayla saklanır. */
(function () {
    'use strict';
    var PT = window.PT;
    if (!PT || typeof cytoscape === 'undefined') { return; }
    var S = PT.S, cfg = PT.cfg, C = PT.C, $ = PT.$, esc = PT.esc;
    var Icons = window.PharusIcons;

    var GRID = 20;
    var ZONES = { blue: '#1787C9', green: '#2E9E4F', orange: '#E8930C', red: '#DD3B37', purple: '#7B1FA2', gray: '#78909C' };
    var ZONE_NAMES = { blue: 'Mavi', green: 'Yeşil', orange: 'Turuncu', red: 'Kırmızı', purple: 'Mor', gray: 'Gri' };
    var MEDIA = [['', 'Belirtilmemiş'], ['copper', 'Bakır'], ['fiber_sm', 'Fiber SM'], ['fiber_mm', 'Fiber MM'], ['fiber', 'Fiber'], ['dac', 'DAC'], ['wireless', 'Kablosuz'], ['virtual', 'Sanal / VPN / tünel']];
    var MEDIA_SHORT = { copper: 'Bakır', fiber_sm: 'SM', fiber_mm: 'MM', fiber: 'Fiber', dac: 'DAC', wireless: 'Kablosuz', virtual: 'VPN' };
    var STYLES = [['solid', 'Düz'], ['dashed', 'Kesikli'], ['dotted', 'Noktalı']];

    var E = {
        doc: null, editing: false, dirty: false, tool: 'select', undo: [], redo: [], snap: true, seed: null,
        palTab: 'devices', devQuery: '', armed: null, linkDrag: null, carry: null, rz: null, before: null, addN: 0,
        ports: {}, portLists: {}, thr: { warning: 70, critical: 90 }
    };
    function load(k, d) { try { var v = localStorage.getItem('pt-ed-' + k); return v === null ? d : v === '1'; } catch (e) { return d; } }
    function store(k, v) { try { localStorage.setItem('pt-ed-' + k, v ? '1' : '0'); } catch (e) { /* depolama kapalı */ } }
    E.snap = load('snap', true);

    function uid(p) { return p + Math.random().toString(36).slice(2, 10); }
    function snapshot() { syncDoc(); return JSON.stringify(E.doc); }
    function docNode(id) { for (var i = 0; i < E.doc.nodes.length; i++) { if (E.doc.nodes[i].id === id) { return E.doc.nodes[i]; } } return null; }
    function docEdge(id) { for (var i = 0; i < E.doc.edges.length; i++) { if (E.doc.edges[i].id === id) { return E.doc.edges[i]; } } return null; }
    function isManual() { return !!(S.map && S.map.mode === 'manual'); }
    function cy() { return S.cy; }
    function snapV(v) { return E.snap ? Math.round(v / GRID) * GRID : v; }
    function center() {
        var ext = cy().extent();
        E.addN = (E.addN + 1) % 6;
        return { x: snapV((ext.x1 + ext.x2) / 2 + E.addN * 30), y: snapV((ext.y1 + ext.y2) / 2 + E.addN * 30) };
    }
    function toModel(cx, cyy) {
        var r = $('pt-cy').getBoundingClientRect(), pan = cy().pan(), z = cy().zoom();
        return { x: (cx - r.left - pan.x) / z, y: (cyy - r.top - pan.y) / z };
    }

    // ---------- belge ↔ çizim ----------
    function syncDoc() {
        if (!E.doc || !cy()) { return; }
        E.doc.nodes.forEach(function (n) {
            var el = cy().getElementById(n.id);
            if (!el.length) { return; }
            var p = el.position();
            n.x = Math.round(p.x * 10) / 10; n.y = Math.round(p.y * 10) / 10;
            if (n.type === 'zone') { n.w = Math.round(el.data('w')); n.h = Math.round(el.data('h')); }
        });
    }
    function vendorCls(n) { return S.iconStyle === 'vendor' && !n.external && !n.kind_manual && n.icon ? ' vendor' : ''; }
    function nodeEl(n) {
        var el = { group: 'nodes', data: { id: n.id, etype: n.type }, position: { x: n.x || 0, y: n.y || 0 } };
        if (n.type === 'zone') {
            el.data.label = (n.name || '').toLocaleUpperCase('tr'); el.data.w = n.w || 320; el.data.h = n.h || 200; el.data.bc = ZONES[n.color] || ZONES.blue;
            el.classes = 'zone';
        } else if (n.type === 'note') {
            el.data.label = n.name || 'Not'; el.classes = 'note';
        } else if (n.type === 'shape') {
            el.data.label = (n.name || Icons.labels[n.kind] || 'Cihaz') + (n.ip ? '\n' + n.ip : '');
            el.data.icon = Icons.uri(n.kind || 'generic', null);
            el.data.kind = n.kind; el.data.name = n.name; el.data.ip = n.ip; el.data.status = 'manual';
            el.classes = 'shape';
        } else {
            var live = PT.nodeById(n.id);
            if (live) {
                el.data.label = PT.nodeLabel(live); el.data.icon = PT.nodeIcon(live); el.data.status = live.status;
                el.classes = 's-' + live.status + (live.external ? ' external' : '') + vendorCls(live);
            } else {
                el.data.label = n.id.replace(/^x:/, '') + '\n(Pharus\'ta bulunamadı)'; el.data.icon = Icons.uri('generic', 'external');
                el.data.kind = 'generic'; el.data.name = n.id; el.data.status = 'unknown';
                el.classes = 'external missing';
            }
        }
        return el;
    }
    function autoEdges() {
        if (!E.doc.auto_links) { return []; }
        var on = {};
        E.doc.nodes.forEach(function (n) { if (n.type === 'device') { on[n.id] = 1; } });
        return S.data.edges.filter(function (e) { return on[e.source] && on[e.target]; });
    }
    function autoEdgeEl(e) {
        return { group: 'edges', data: Object.assign({ id: e.id, source: e.source, target: e.target, label: PT.edgeLabel(e), w: PT.edgeWidth(e) }, PT.flowData(e)),
            classes: PT.edgeClasses(e).replace(/\bsamerow\b/, '') + ' auto' };
    }
    // ---------- gerçek port bağlantısı ----------
    // Elle çizilen linkin bir ya da iki ucuna Pharus'taki gerçek port bağlanır; link
    // trafiği, doluluğu ve durumu o portlardan okunur (kaynak portun çıkışı kaynaktan
    // hedefe akar). Yalnız hedef ucunda port varsa yönler onun giriş/çıkışından çevrilir.
    function portName(id, fallback) { var p = E.ports[id]; return p ? p.name : (fallback || ''); }
    function hizKisa(bps) {
        if (!bps) { return ''; }
        if (bps >= 1e9) { return (Math.round(bps / 1e8) / 10).toString().replace(/\.0$/, '') + 'G'; }
        if (bps >= 1e6) { return Math.round(bps / 1e6) + 'M'; }
        return Math.round(bps / 1e3) + 'K';
    }
    function linkLive(e) {
        var a = e.sport ? E.ports[e.sport] : null, b = e.tport ? E.ports[e.tport] : null;
        if (!a && !b) { return null; }
        var fwd = a ? a.out : b.in, rev = a ? a.in : b.out;
        var speed = a && b ? (Math.min(a.speed || b.speed, b.speed || a.speed) || 0) : (a || b).speed || 0;
        var util = speed ? Math.round(Math.max(fwd, rev) / speed * 1000) / 10 : null;
        var state = (a && (!a.up || !a.admin)) || (b && (!b.up || !b.admin)) ? 'down'
            : util != null && util >= E.thr.critical ? 'critical' : util != null && util >= E.thr.warning ? 'warning' : 'up';
        return { fwd: fwd, rev: rev, util: util, speed: speed, state: state, a: a, b: b };
    }
    function manualEdgeLabel(e, live) {
        var ports = [e.sport ? portName(e.sport, e.spname) : '', e.tport ? portName(e.tport, e.tpname) : ''];
        var portTxt = ports[0] && ports[1] ? ports[0] + ' ↔ ' + ports[1] : (ports[0] || ports[1]);
        var parts = [e.label || portTxt];
        var hiz = live && live.speed ? hizKisa(live.speed) : '';
        parts.push([MEDIA_SHORT[e.media], hiz].filter(Boolean).join(' '));
        if (live && live.state === 'down') { parts.push('DOWN'); } else if (live && live.util != null) { parts.push('%' + live.util); }
        return parts.filter(Boolean).join(' · ');
    }
    function manualEdgeEl(e) {
        var live = linkLive(e);
        var data = { id: e.id, source: e.source, target: e.target, label: manualEdgeLabel(e, live), w: 2, media: e.media, style: e.style || 'solid' };
        var cls = 'manual' + (e.media ? ' m-' + e.media : '') + ' ms-' + (e.style || 'solid');
        if (live) {
            var fake = { count: 1, speed: live.speed, util: live.util, bps_fwd: live.fwd, bps_rev: live.rev, state: live.state, media: e.media, oob: false, l3: false };
            data.w = PT.edgeWidth(fake);
            Object.assign(data, PT.flowData(fake));
            cls += ' st-' + live.state + ' lbl' + (S.flow && live.state !== 'down' && live.util != null && (live.fwd + live.rev) > 0 && e.media !== 'virtual' && e.media !== 'wireless' ? ' flow' : '');
        } else {
            cls += ' st-up';
        }
        return { group: 'edges', data: data, classes: cls };
    }
    // ---------- aynı iki uç arasındaki çoklu linkler (ör. SAN ↔ ESX iki port) ----------
    function pairKey(e) { return e.source < e.target ? e.source + '|' + e.target : e.target + '|' + e.source; }
    function pairEdges(e) { var k = pairKey(e); return E.doc.edges.filter(function (x) { return pairKey(x) === k; }); }
    function groupId(list) { return 'g:' + pairKey(list[0]); }
    function isGrouped(list) { return list.length > 1 && list.every(function (x) { return x.bundle; }); }
    function manualGroups() {
        var map = {}, out = [];
        E.doc.edges.forEach(function (e) { var k = pairKey(e); if (!map[k]) { map[k] = []; out.push(map[k]); } map[k].push(e); });
        return out;
    }
    function groupByElId(id) {
        if (String(id).indexOf('g:') !== 0) { return null; }
        var k = String(id).slice(2), list = E.doc.edges.filter(function (x) { return pairKey(x) === k; });
        return list.length ? list : null;
    }
    function shortP(n) { return PT.shortPort ? PT.shortPort(n) : n; }
    function groupLive(list) {
        // Her üyeyi grubun yönüne (list[0].source → target) çevir: ters çizilmiş linkin fwd/rev'i yer değiştirir
        var s0 = list[0].source, known = list.map(function (e) {
            var l = linkLive(e);
            return l && e.source !== s0 ? Object.assign({}, l, { fwd: l.rev, rev: l.fwd }) : l;
        }).filter(Boolean);
        if (!known.length) { return null; }
        var fwd = 0, rev = 0, speed = 0, down = 0;
        known.forEach(function (l) { if (l.state === 'down') { down++; return; } fwd += l.fwd; rev += l.rev; speed += l.speed || 0; });
        var util = speed ? Math.round(Math.max(fwd, rev) / speed * 1000) / 10 : null;
        var state = down === known.length ? 'down' : down ? 'degraded'
            : util != null && util >= E.thr.critical ? 'critical' : util != null && util >= E.thr.warning ? 'warning' : 'up';
        return { fwd: fwd, rev: rev, util: util, speed: speed, state: state, down: down, known: known.length };
    }
    function groupLabel(list, live) {
        var s0 = list[0].source, side = function (e, me) { var mine = e.source === me; var id = mine ? e.sport : e.tport, nm = mine ? e.spname : e.tpname; return id ? shortP(portName(id, nm)) : ''; };
        var tgt = list[0].target;
        var a = list.map(function (e) { return side(e, s0); }).filter(Boolean), b = list.map(function (e) { return side(e, tgt); }).filter(Boolean);
        var parts = [list.length + '× link'];
        if (a.length || b.length) { parts.push((a.join(',') || '?') + ' ↔ ' + (b.join(',') || '?')); }
        if (live && live.speed) { parts.push(hizKisa(live.speed)); }
        if (live && live.state === 'down') { parts.push('DOWN'); } else if (live && live.down) { parts.push(live.down + '/' + live.known + ' down'); } else if (live && live.util != null) { parts.push('%' + live.util); }
        return parts.join(' · ');
    }
    function groupEl(list) {
        var live = groupLive(list), e0 = list[0];
        var data = { id: groupId(list), source: e0.source, target: e0.target, label: groupLabel(list, live), w: 3, style: e0.style || 'solid' };
        var cls = 'manual mgroup bundle lbl ms-' + (e0.style || 'solid') + ' st-' + (live ? (live.state === 'degraded' ? 'warning st-degraded' : live.state) : 'up');
        if (live && live.speed) { var fake = { count: list.length, speed: live.speed, util: live.util, bps_fwd: live.fwd, bps_rev: live.rev, state: live.state, oob: false, l3: false }; Object.assign(data, PT.flowData(fake)); data.w = PT.edgeWidth(fake); }
        // Trafik akışı: tek linkteki kuralla aynı; üyelerden biri down (degraded) olsa da kalan trafik akar
        var media = e0.media;
        if (S.flow && live && live.state !== 'down' && live.util != null && (live.fwd + live.rev) > 0 && media !== 'virtual' && media !== 'wireless') { cls += ' flow'; }
        return { group: 'edges', data: data, classes: cls };
    }
    function manualEls(ids) {
        var out = [];
        manualGroups().forEach(function (list) {
            if (!ids[list[0].source] || !ids[list[0].target]) { return; }
            if (isGrouped(list)) { out.push(groupEl(list)); } else { list.forEach(function (e) { out.push(manualEdgeEl(e)); }); }
        });
        return out;
    }
    function edgePortIds() {
        var ids = [];
        E.doc.edges.forEach(function (e) { if (e.sport) { ids.push(e.sport); } if (e.tport) { ids.push(e.tport); } });
        return ids;
    }
    // Seçili portların anlık durumunu çek ve haritadaki elle çizilmiş linkleri güncelle
    function loadPortStats() {
        var ids = edgePortIds();
        if (!ids.length || !cfg.portStatsUrl) { return Promise.resolve(); }
        return PT.api('GET', cfg.portStatsUrl + '?ids=' + ids.join(',')).then(function (r) {
            E.ports = r.ports || {};
            if (r.thresholds) { E.thr = r.thresholds; }
            updateManualEdges();
        }).catch(function () { /* bir sonraki yenilemede tekrar denenir */ });
    }
    function updateManualEdges() {
        var c = cy();
        if (!c) { return; }
        manualGroups().forEach(function (list) {
            (isGrouped(list) ? [groupEl(list)] : list.map(manualEdgeEl)).forEach(function (fresh) {
                var el = c.getElementById(fresh.data.id);
                if (!el.length) { return; }
                el.data(fresh.data);
                var hadFlow = el.hasClass('flow');
                el.classes(fresh.classes + (el.hasClass('hover') ? ' hover' : ''));
                // Akış kalktıysa animasyonun bıraktığı degrade boyamayı temizle
                if (hadFlow && !el.hasClass('flow')) { el.removeStyle('line-fill line-gradient-stop-colors line-gradient-stop-positions'); }
            });
        });
        var sel = c.$('edge:selected');
        if (sel.length === 1 && docEdge(sel.id())) { liveBox(docEdge(sel.id())); }
        if (sel.length === 1 && groupByElId(sel.id())) { var gb = document.getElementById('pt-glive'); if (gb) { gb.innerHTML = groupMembersHtml(groupByElId(sel.id())); bindMembers(gb, groupByElId(sel.id())); } }
    }
    function devicePorts(devId) {
        var num = String(devId).replace(/^d/, '');
        if (E.portLists[devId]) { return Promise.resolve(E.portLists[devId]); }
        return PT.api('GET', cfg.portsUrl + '/' + encodeURIComponent(num) + '/ports').then(function (r) {
            E.portLists[devId] = r.ports || [];
            return E.portLists[devId];
        });
    }
    function elements() {
        var els = E.doc.nodes.map(nodeEl), ids = {};
        E.doc.nodes.forEach(function (n) { ids[n.id] = 1; });
        autoEdges().forEach(function (e) { els.push(autoEdgeEl(e)); });
        return els.concat(manualEls(ids));
    }

    function styles(t) {
        return [
            { selector: 'node.zone', style: {
                'shape': 'round-rectangle', 'width': 'data(w)', 'height': 'data(h)', 'background-image': 'none', 'background-color': 'data(bc)', 'background-opacity': 0.055,
                'border-width': 1.5, 'border-style': 'dashed', 'border-color': 'data(bc)', 'border-opacity': 0.75, 'corner-radius': 14,
                'label': 'data(label)', 'text-valign': 'top', 'text-halign': 'center', 'text-margin-y': 26, 'color': 'data(bc)', 'font-size': 12.5, 'font-weight': 700,
                'text-background-opacity': 0, 'z-index': 0, 'underlay-opacity': 0
            } },
            { selector: 'node.zone:selected', style: { 'border-style': 'solid', 'border-width': 2, 'underlay-opacity': 0, 'background-opacity': 0.09 } },
            { selector: 'node.note', style: {
                'shape': 'round-rectangle', 'width': 'label', 'height': 'label', 'padding': 12, 'background-image': 'none', 'background-opacity': 1,
                'background-color': t.note, 'border-width': 1, 'border-color': t.noteBorder, 'color': t.noteText, 'font-weight': 500, 'font-size': 12,
                'text-valign': 'center', 'text-halign': 'center', 'text-margin-y': 0, 'text-max-width': 240, 'text-background-opacity': 0, 'z-index': 12,
                'corner-radius': 8, 'underlay-opacity': 0
            } },
            { selector: 'node.note:selected', style: { 'border-color': C.accent, 'border-width': 2 } },
            { selector: 'node.handle', style: {
                'shape': 'round-rectangle', 'width': 13, 'height': 13, 'background-image': 'none', 'background-opacity': 1, 'background-color': '#FFFFFF',
                'border-width': 2, 'border-color': C.accent, 'label': '', 'z-index': 100, 'underlay-opacity': 0
            } },
            { selector: 'node.ghost', style: { 'width': 1, 'height': 1, 'opacity': 0, 'label': '', 'background-image': 'none' } },
            { selector: 'edge.ghost', style: { 'line-color': C.accent, 'line-style': 'dashed', 'line-dash-pattern': [7, 5], 'width': 2.5, 'label': '' } },
            { selector: 'node.missing', style: { 'opacity': 0.6 } },
            { selector: 'node.link-src', style: { 'underlay-color': C.accent, 'underlay-opacity': 0.3, 'underlay-padding': 10 } },
            { selector: 'edge.manual', style: { 'line-color': t.link, 'label': 'data(label)' } },
            { selector: 'edge.ms-dashed', style: { 'line-style': 'dashed', 'line-dash-pattern': [9, 6] } },
            { selector: 'edge.ms-dotted', style: { 'line-style': 'dotted', 'line-dash-pattern': [2, 5] } },
            // Elle gruplanan linkler: port-channel gibi çift çizgi
            { selector: 'edge.mgroup', style: { 'line-color': t.canvas, 'width': 2, 'underlay-color': t.link, 'underlay-opacity': 1, 'underlay-padding': 2.5, 'label': 'data(label)' } },
            { selector: 'edge.mgroup.st-warning', style: { 'underlay-color': t.warn } },
            { selector: 'edge.mgroup.st-critical, edge.mgroup.st-down', style: { 'underlay-color': t.crit } },
            { selector: 'edge.mgroup.flow', style: { 'underlay-color': 'data(fc)' } },
            // Bir üyesi down grup: kalan trafik akar ama dış kenar uyarı renginde kalır
            { selector: 'edge.mgroup.flow.st-degraded', style: { 'underlay-color': t.warn } },
            { selector: 'edge.mgroup:selected', style: { 'underlay-color': C.accent } }
        ];
    }

    // ---------- çizim ----------
    function render(keep) {
        PT.setManualChrome(true);
        $('pt-side-edit').hidden = !E.editing;
        $('pt-side-view').hidden = E.editing;
        $('pt-app').classList.toggle('is-drawing-view', !E.editing);
        var old = S.cy, vp = null, sel = [];
        if (keep && old) { vp = { zoom: old.zoom(), pan: Object.assign({}, old.pan()) }; sel = old.$(':selected').map(function (x) { return x.id(); }); }
        if (old) { old.destroy(); }
        var c = S.cy = cytoscape({
            container: $('pt-cy'), elements: elements(), style: PT.styleFor(), layout: { name: 'preset' },
            minZoom: 0.08, maxZoom: 3, wheelSensitivity: 0.25, boxSelectionEnabled: E.editing, autoungrabify: !E.editing
        });
        if (vp) { c.viewport(vp); }
        else if (E.doc.nodes.length) { c.fit(undefined, 60); if (c.zoom() > 1.15) { c.zoom({ level: 1.15, renderedPosition: { x: c.width() / 2, y: c.height() / 2 } }); } }
        else { c.zoom(1); c.center(); }
        sel.forEach(function (id) { c.getElementById(id).select(); });
        bind(c);
        PT.startFlow();
        loadPortStats();
        setTool(E.editing ? E.tool : 'select', true);
        toolbar(); palette(); panel(); emptyHint(); updateHandle();
    }
    function rebuild() { render(true); }

    function refresh() {
        var c = cy();
        if (!c || !E.doc) { return; }
        var want = autoEdges(), have = c.edges('.auto'), wantIds = {};
        want.forEach(function (e) { wantIds[e.id] = 1; });
        if (want.length !== have.length || have.some(function (x) { return !wantIds[x.id()]; })) { syncDoc(); rebuild(); return; }
        E.doc.nodes.forEach(function (n) {
            if (n.type !== 'device') { return; }
            var el = c.getElementById(n.id), fresh = nodeEl(n);
            if (!el.length) { return; }
            el.data({ label: fresh.data.label, icon: fresh.data.icon, status: fresh.data.status });
            el.classes(fresh.classes + (el.selected() ? '' : '') + (el.hasClass('link-src') ? ' link-src' : ''));
        });
        want.forEach(function (e) {
            var el = c.getElementById(e.id), fresh = autoEdgeEl(e);
            el.data(fresh.data);
            el.classes(fresh.classes);
        });
        loadPortStats();
        if (!E.editing) { panel(); }
        if (E.editing && E.palTab === 'devices') { devList(); }
    }

    // ---------- değişiklik kaydı ----------
    function changed(prev) {
        if (prev == null) { return; }
        var now = snapshot();
        if (now === prev) { return; }
        E.undo.push(prev);
        if (E.undo.length > 80) { E.undo.shift(); }
        E.redo = [];
        setDirty(true);
    }
    function setDirty(v) { E.dirty = v; S.mapDirty = v; toolbarState(); PT.renderMapBar(); }
    function undo() {
        if (!E.undo.length) { return; }
        E.redo.push(snapshot());
        E.doc = JSON.parse(E.undo.pop());
        setDirty(true); rebuild();
    }
    function redo() {
        if (!E.redo.length) { return; }
        E.undo.push(snapshot());
        E.doc = JSON.parse(E.redo.pop());
        setDirty(true); rebuild();
    }

    // ---------- ekleme ----------
    function addNode(n, select) {
        var prev = snapshot();
        E.doc.nodes.push(n);
        cy().add(nodeEl(n));
        if (n.type === 'device') { autoEdges().forEach(function (e) { if (!cy().getElementById(e.id).length) { cy().add(autoEdgeEl(e)); } }); }
        changed(prev);
        if (select !== false) { cy().$(':selected').unselect(); cy().getElementById(n.id).select(); }
        emptyHint(); palette(); panel();
        return n;
    }
    function addDevice(id, pos) {
        if (docNode(id)) {
            var el = cy().getElementById(id);
            cy().$(':selected').unselect(); el.select();
            cy().animate({ center: { eles: el }, duration: 250 });
            PT.notify('Bu cihaz zaten haritada', 'success');
            return;
        }
        pos = pos || center();
        addNode({ id: id, type: 'device', x: snapV(pos.x), y: snapV(pos.y) });
    }
    function addShape(kind, pos) {
        pos = pos || center();
        addNode({ id: uid('n:'), type: 'shape', kind: kind || 'generic', name: Icons.labels[kind] || 'Cihaz', ip: '', note: '', x: snapV(pos.x), y: snapV(pos.y) });
        focusField('name');
    }
    function addNote(pos) {
        pos = pos || center();
        addNode({ id: uid('n:'), type: 'note', name: 'Not', x: snapV(pos.x), y: snapV(pos.y) });
        focusField('name');
    }
    function addZone(pos, name, w, h) {
        pos = pos || center();
        addNode({ id: uid('z:'), type: 'zone', name: name || 'Yeni bölge', color: 'blue', w: w || 360, h: h || 240, note: '', x: snapV(pos.x), y: snapV(pos.y) });
        updateHandle();
        if (!name) { focusField('name'); }
    }
    function addLink(a, b) {
        if (a === b) { return; }
        var prev = snapshot();
        var e = { id: uid('m:'), source: a, target: b, label: '', media: '', style: 'solid' };
        var sib = pairEdges(e);
        // Aynı iki uç arasına ikinci/üçüncü link (ör. SAN ↔ ESX iki port): onay sormadan yan yana çizilir.
        // Grup halindeyse yeni üye düzenlenebilsin diye grup açılır; port seçilince yeniden gruplanabilir.
        if (sib.length) { e.media = sib[0].media; e.style = sib[0].style; sib.forEach(function (x) { delete x.bundle; }); }
        E.doc.edges.push(e);
        if (sib.length) { rebuild(); } else { cy().add(manualEdgeEl(e)); }
        changed(prev);
        if (sib.length) { PT.notify('Bu ikili arasında ' + (sib.length + 1) + '. link eklendi — portlarını seçin', 'success'); }
        cy().$(':selected').unselect();
        cy().getElementById(e.id).select();
        panel();
        if (/^d\d/.test(a) || /^d\d/.test(b)) {
            setTimeout(function () { var f = document.querySelector('#pt-panel [data-port]'); if (f) { f.focus(); } }, 60);
        }
    }
    // Bir grubun bütün cihazlarını katman sırasıyla, çevresine bölge çizerek ekle
    function addGroup(gid, pos) {
        var g = (S.data.groups || []).filter(function (x) { return x.id === gid; })[0];
        if (!g) { return; }
        var devs = S.data.nodes.filter(function (n) { return !n.external && (n.groups || []).indexOf(gid) >= 0 && !docNode(n.id); });
        if (!devs.length) { PT.notify('Bu grubun bütün cihazları zaten haritada', 'success'); return; }
        var order = {};
        (S.data.layers || []).forEach(function (l, i) { order[l.id] = i; });
        var rows = {};
        devs.forEach(function (n) { var k = order[n.layer] != null ? order[n.layer] : 99; (rows[k] = rows[k] || []).push(n); });
        var keys = Object.keys(rows).map(Number).sort(function (a, b) { return a - b; });
        var lines = [];
        keys.forEach(function (k) {
            var r = rows[k].sort(function (a, b) { return a.name.localeCompare(b.name, 'tr'); });
            for (var i = 0; i < r.length; i += 8) { lines.push(r.slice(i, i + 8)); }
        });
        var DX = 160, DY = 150, wMax = Math.max.apply(null, lines.map(function (l) { return l.length; }));
        pos = pos || center();
        var prev = snapshot();
        var top = pos.y - (lines.length - 1) * DY / 2;
        lines.forEach(function (l, ri) {
            l.forEach(function (n, i) {
                var x = pos.x + (i - (l.length - 1) / 2) * DX, y = top + ri * DY;
                E.doc.nodes.push({ id: n.id, type: 'device', x: snapV(x), y: snapV(y) });
            });
        });
        var w = wMax * DX + 80, h = lines.length * DY + 70;
        E.doc.nodes.unshift({ id: uid('z:'), type: 'zone', name: g.name, color: 'blue', w: w, h: h, note: '', x: snapV(pos.x), y: snapV(pos.y + 12) });
        changed(prev);
        rebuild();
        cy().animate({ fit: { eles: cy().elements(), padding: 60 }, duration: 300 });
    }
    // Seçili cihazın Pharus'taki komşularını, haritada yoksa altına ekle
    function addNeighbours(id) {
        var src = cy().getElementById(id), p = src.position();
        var nb = [];
        S.data.edges.forEach(function (e) {
            var o = e.source === id ? e.target : e.target === id ? e.source : null;
            if (o && !docNode(o) && nb.indexOf(o) < 0) { nb.push(o); }
        });
        if (!nb.length) { PT.notify('Eklenecek komşu yok: hepsi haritada ya da hiç komşusu yok', 'success'); return; }
        var prev = snapshot();
        nb.forEach(function (o, i) {
            E.doc.nodes.push({ id: o, type: 'device', x: snapV(p.x + (i - (nb.length - 1) / 2) * 150), y: snapV(p.y + 170) });
        });
        changed(prev);
        rebuild();
        PT.notify(nb.length + ' komşu eklendi', 'success');
    }
    function copySeed() {
        var sd = E.seed;
        if (!sd) { return; }
        var prev = snapshot();
        sd.zones.forEach(function (z) { E.doc.nodes.push({ id: uid('z:'), type: 'zone', name: z.name, color: 'blue', w: Math.round(z.w), h: Math.round(z.h), note: '', x: z.x, y: z.y }); });
        sd.nodes.forEach(function (n) { if (PT.nodeById(n.id) && !docNode(n.id)) { E.doc.nodes.push({ id: n.id, type: 'device', x: n.x, y: n.y }); } });
        E.seed = null;
        changed(prev);
        render(false);
    }

    function removeSelected() {
        var c = cy(), sel = c.$(':selected').not('.handle, .ghost');
        if (!sel.length) { return; }
        var autos = sel.filter('edge.auto');
        var prev = snapshot();
        var ids = {};
        sel.forEach(function (x) { ids[x.id()] = 1; var g = groupByElId(x.id()); if (g) { g.forEach(function (m) { ids[m.id] = 1; }); } });
        E.doc.nodes = E.doc.nodes.filter(function (n) { return !ids[n.id]; });
        E.doc.edges = E.doc.edges.filter(function (e) { return !ids[e.id] && !ids[e.source] && !ids[e.target]; });
        changed(prev);
        rebuild();
        if (autos.length && autos.length === sel.length) { PT.notify('LLDP/CDP\'den gelen linkler silinemez. Hepsini gizlemek için araç çubuğundaki "LLDP linkleri"ni kapatın.', 'error'); }
    }
    function duplicateSelected() {
        var sel = cy().$('node:selected').not('.handle');
        var copies = [];
        var prev = snapshot();
        sel.forEach(function (el) {
            var n = docNode(el.id());
            if (!n || n.type === 'device') { return; }
            var c = JSON.parse(JSON.stringify(n));
            c.id = uid(n.type === 'zone' ? 'z:' : 'n:'); c.x += 40; c.y += 40;
            E.doc.nodes.push(c); copies.push(c.id);
        });
        if (!copies.length) { PT.notify('Pharus cihazları kopyalanamaz; şekil, not ve bölgeler kopyalanabilir.', 'error'); return; }
        changed(prev);
        rebuild();
        cy().$(':selected').unselect();
        copies.forEach(function (id) { cy().getElementById(id).select(); });
    }

    // ---------- hizalama ----------
    function align(kind) {
        var sel = cy().$('node:selected').not('.handle, .ghost');
        if (sel.length < 2) { PT.notify('Hizalamak için en az iki öğe seçin (Shift ile tıklayın ya da Shift + sürükleyerek alan seçin)', 'error'); return; }
        var prev = snapshot();
        var bbs = sel.map(function (n) { return { n: n, b: n.boundingBox({ includeLabels: false }) }; });
        var min = function (f) { return Math.min.apply(null, bbs.map(f)); }, max = function (f) { return Math.max.apply(null, bbs.map(f)); };
        if (kind === 'left') { var L = min(function (o) { return o.b.x1; }); bbs.forEach(function (o) { o.n.position('x', L + o.b.w / 2); }); }
        if (kind === 'right') { var R = max(function (o) { return o.b.x2; }); bbs.forEach(function (o) { o.n.position('x', R - o.b.w / 2); }); }
        if (kind === 'hcenter') { var cx = bbs.reduce(function (a, o) { return a + o.n.position('x'); }, 0) / bbs.length; bbs.forEach(function (o) { o.n.position('x', snapV(cx)); }); }
        if (kind === 'top') { var T = min(function (o) { return o.b.y1; }); bbs.forEach(function (o) { o.n.position('y', T + o.b.h / 2); }); }
        if (kind === 'bottom') { var B = max(function (o) { return o.b.y2; }); bbs.forEach(function (o) { o.n.position('y', B - o.b.h / 2); }); }
        if (kind === 'vcenter') { var cyy = bbs.reduce(function (a, o) { return a + o.n.position('y'); }, 0) / bbs.length; bbs.forEach(function (o) { o.n.position('y', snapV(cyy)); }); }
        if (kind === 'hdist' || kind === 'vdist') {
            var ax = kind === 'hdist' ? 'x' : 'y';
            var arr = bbs.slice().sort(function (a, b) { return a.n.position(ax) - b.n.position(ax); });
            var a0 = arr[0].n.position(ax), a1 = arr[arr.length - 1].n.position(ax), step = (a1 - a0) / (arr.length - 1);
            arr.forEach(function (o, i) { o.n.position(ax, a0 + step * i); });
        }
        changed(prev);
        updateHandle();
    }

    // ---------- bölge boyutlandırma tutamacı ----------
    function updateHandle() {
        var c = cy();
        if (!c) { return; }
        var sel = c.$('node.zone:selected');
        var h = c.getElementById('__handle');
        if (!E.editing || sel.length !== 1) { if (h.length) { h.remove(); } return; }
        var z = sel[0], p = z.position(), pos = { x: p.x + z.data('w') / 2, y: p.y + z.data('h') / 2 };
        if (!h.length) { h = c.add({ group: 'nodes', data: { id: '__handle', zone: z.id() }, position: pos, classes: 'handle', selectable: false }); }
        else { h.data('zone', z.id()); if (!E.rz) { h.position(pos); } }
    }
    function zoneBox(z) {
        var p = z.position(), w = z.data('w'), h = z.data('h');
        return { x1: p.x - w / 2, x2: p.x + w / 2, y1: p.y - h / 2, y2: p.y + h / 2 };
    }
    function inside(p, b) { return p.x >= b.x1 && p.x <= b.x2 && p.y >= b.y1 && p.y <= b.y2; }

    // ---------- bağlama ----------
    function linkable(n) { return n && n.isNode && n.isNode() && !n.hasClass('zone') && !n.hasClass('note') && !n.hasClass('handle') && !n.hasClass('ghost'); }
    function nodeAt(pos) {
        var hit = null;
        cy().nodes().forEach(function (n) { if (linkable(n) && inside(pos, n.boundingBox({ includeLabels: false }))) { hit = n; } });
        return hit;
    }
    function ghost(src, pos) {
        var c = cy(), g = c.getElementById('__ghost');
        if (!g.length) {
            c.add([{ group: 'nodes', data: { id: '__ghost' }, position: pos, classes: 'ghost', selectable: false, grabbable: false },
                { group: 'edges', data: { id: '__ghostedge', source: src, target: '__ghost' }, classes: 'ghost', selectable: false }]);
        } else { g.position(pos); }
    }
    function dropGhost() { var c = cy(); if (c) { c.remove('#__ghost, #__ghostedge'); } }
    function arm(id) {
        E.armed = id;
        cy().nodes('.link-src').removeClass('link-src');
        if (id) { cy().getElementById(id).addClass('link-src'); } else { dropGhost(); }
        hint();
    }

    function setTool(t, silent) {
        E.tool = t;
        arm(null);
        var c = cy();
        if (c) {
            c.autoungrabify(!E.editing || t === 'link');
            c.boxSelectionEnabled(E.editing && t === 'select');
            if (t === 'note' || t === 'zone' || t === 'link') { c.nodes('.zone').unselectify(); } else { c.nodes('.zone').selectify(); }
        }
        $('pt-app').classList.toggle('is-linking', E.editing && t === 'link');
        if (!silent) { toolbarState(); }
        hint();
    }
    function hint() {
        var box = $('pt-trace');
        var msg = '';
        if (E.editing && E.tool === 'link') { msg = E.armed ? 'Şimdi bağlanacak öğeye tıklayın · Esc: vazgeç' : 'Bir cihazdan diğerine sürükleyin ya da sırayla iki cihaza tıklayın'; }
        if (E.editing && E.tool === 'note') { msg = 'Notun yerine tıklayın'; }
        if (E.editing && E.tool === 'zone') { msg = 'Bölgenin ortasına tıklayın · sonra köşesinden boyutlandırın'; }
        if (!msg) { if (box.getAttribute('data-ed') === '1') { box.hidden = true; box.removeAttribute('data-ed'); } return; }
        box.hidden = false; box.setAttribute('data-ed', '1');
        box.innerHTML = '<span>' + esc(msg) + '</span><button type="button" class="pt-btn pt-btn-sm pt-btn-ghost" id="pt-hint-x">Bitti</button>';
        $('pt-hint-x').onclick = function () { setTool('select'); };
    }

    // ---------- olaylar ----------
    function bind(c) {
        c.on('tap', function (ev) {
            var onZone = ev.target !== c && ev.target.isNode && ev.target.isNode() && ev.target.hasClass('zone');
            if (onZone && E.editing && (E.tool === 'note' || E.tool === 'zone')) { ev.target.unselect(); }
            else if (ev.target !== c) { return; }
            var at = { x: ev.position.x, y: ev.position.y };
            // seçim işlemi bu olaydan sonra gelir: bölge seçilmesin diye ekleme bir sonraki adımda
            if (E.editing && E.tool === 'note') { setTimeout(function () { setTool('select'); addNote(at); }, 0); return; }
            if (E.editing && E.tool === 'zone') { setTimeout(function () { setTool('select'); addZone(at); }, 0); return; }
            if (E.armed) { arm(null); }
        });
        var pend = null;
        c.on('select unselect', function () { clearTimeout(pend); pend = setTimeout(function () { updateHandle(); panel(); }, 15); });
        c.on('dbltap', 'node', function (ev) { if (E.editing && !ev.target.hasClass('handle')) { focusField('name'); } });
        c.on('mouseover', 'edge', function (ev) { ev.target.addClass('hover'); });
        c.on('mouseout', 'edge', function (ev) { ev.target.removeClass('hover'); });
        // Sağ tık: Pharus cihazında simge (her haritada aynı), elle eklenen cihazda çizimdeki tip
        c.on('cxttap', 'node', function (ev) {
            var el = ev.target, n = docNode(el.id());
            if (!n || !window.PharusIcons || !window.PharusIcons.badge) { return; }
            var spec = null;
            if (n.type === 'device') {
                var live = PT.nodeById(n.id);
                if (live && PT.canSetKind()) { spec = PT.liveKindSpec(live); }
            } else if (n.type === 'shape' && E.editing) {
                spec = { title: n.name || Icons.labels[n.kind], auto: null, current: n.kind, pick: function (k) { if (k) { setShapeKind(n, el, k); } } };
            }
            if (!spec) { return; }
            var at = PT.ctxPoint(ev);
            if (!el.selected()) { c.$(':selected').unselect(); el.select(); }
            PT.openKindMenu(spec, at.x, at.y);
        });
        c.on('pan zoom', PT.closeKindMenu);
        if (!E.editing) { return; }

        // bağlama: sürükle-bırak ya da iki tık
        c.on('tapstart', function (ev) {
            if (E.tool !== 'link') { return; }
            var t = ev.target !== c && linkable(ev.target) ? ev.target : nodeAt(ev.position); // bölgenin üstünden de tutulabilsin
            if (!t) { return; }
            E.linkDrag = { src: t.id(), moved: false };
            c.userPanningEnabled(false);
            c.boxSelectionEnabled(false);
        });
        c.on('tapdrag', function (ev) {
            if (!E.linkDrag) { return; }
            E.linkDrag.moved = true;
            ghost(E.linkDrag.src, ev.position);
        });
        c.on('mousemove', function (ev) { if (E.armed && !E.linkDrag) { ghost(E.armed, ev.position); } });
        c.on('tapend', function (ev) {
            if (!E.linkDrag) { return; }
            var d = E.linkDrag; E.linkDrag = null;
            c.userPanningEnabled(true);
            ev.preventDefault && ev.preventDefault();
            dropGhost();
            var tgt = nodeAt(ev.position);
            if (d.moved) {
                if (tgt && tgt.id() !== d.src) { arm(null); addLink(d.src, tgt.id()); } else { arm(null); }
                return;
            }
            if (E.armed && E.armed !== d.src) { var a = E.armed; arm(null); addLink(a, d.src); } else { arm(d.src); }
        });

        // taşıma: bölge içindekileri de götürür, ızgaraya yapışır
        c.on('grab', 'node', function (ev) {
            var n = ev.target;
            E.before = snapshot();
            if (n.hasClass('handle')) {
                var z = c.getElementById(n.data('zone')), b = zoneBox(z);
                E.rz = { zone: z, left: b.x1, top: b.y1 };
                return;
            }
            if (n.hasClass('zone')) {
                var bb = zoneBox(n), moving = c.$(':selected');
                E.carry = { zone: n.id(), start: Object.assign({}, n.position()), items: c.nodes().not('.zone, .handle, .ghost').filter(function (m) {
                    return !moving.contains(m) && inside(m.position(), bb);
                }).map(function (m) { return { el: m, p: Object.assign({}, m.position()) }; }) };
            }
        });
        c.on('drag', 'node', function (ev) {
            var n = ev.target;
            if (n.hasClass('handle') && E.rz) {
                var p = n.position(), w = Math.max(140, p.x - E.rz.left), h = Math.max(90, p.y - E.rz.top);
                E.rz.zone.data({ w: w, h: h });
                E.rz.zone.position({ x: E.rz.left + w / 2, y: E.rz.top + h / 2 });
                return;
            }
            if (E.carry && n.id() === E.carry.zone) {
                var dx = n.position('x') - E.carry.start.x, dy = n.position('y') - E.carry.start.y;
                E.carry.items.forEach(function (i) { i.el.position({ x: i.p.x + dx, y: i.p.y + dy }); });
            }
            if (n.hasClass('zone')) { updateHandle(); }
        });
        c.on('free', 'node', function (ev) {
            var n = ev.target;
            if (n.hasClass('handle')) {
                if (E.rz) {
                    var z = E.rz.zone, w = Math.round(snapV(z.data('w'))), h = Math.round(snapV(z.data('h')));
                    z.data({ w: w, h: h }); z.position({ x: E.rz.left + w / 2, y: E.rz.top + h / 2 });
                }
                E.rz = null; updateHandle(); changed(E.before); E.before = null;
                return;
            }
            if (E.snap) {
                var moved = c.$(':selected').union(n);
                if (E.carry) { moved = moved.union(c.collection(E.carry.items.map(function (i) { return i.el; }))); }
                moved.nodes().not('.handle, .ghost').forEach(function (m) { m.position({ x: snapV(m.position('x')), y: snapV(m.position('y')) }); });
            }
            E.carry = null;
            updateHandle();
            changed(E.before); E.before = null;
        });

        // paletten sürükle-bırak
        var box = $('pt-cy');
        if (!box.getAttribute('data-dnd')) {
            box.setAttribute('data-dnd', '1');
            box.addEventListener('dragover', function (ev) { if (E.editing && isManual()) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; } });
            box.addEventListener('drop', function (ev) {
                if (!E.editing || !isManual()) { return; }
                ev.preventDefault();
                var d;
                try { d = JSON.parse(ev.dataTransfer.getData('text/plain')); } catch (e) { return; }
                var pos = toModel(ev.clientX, ev.clientY);
                if (d.t === 'dev') { addDevice(d.id, pos); }
                if (d.t === 'shape') { addShape(d.kind, pos); }
                if (d.t === 'note') { addNote(pos); }
                if (d.t === 'zone') { addZone(pos); }
                if (d.t === 'group') { addGroup(d.id, pos); }
            });
        }
    }

    document.addEventListener('keydown', function (ev) {
        if (!isManual() || !E.editing || !cy()) { return; }
        var tag = (ev.target.tagName || '').toLowerCase();
        var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || ev.target.isContentEditable;
        var mod = ev.ctrlKey || ev.metaKey;
        if (mod && ev.key.toLowerCase() === 's') { ev.preventDefault(); save(); return; }
        if (typing) { if (ev.key === 'Escape') { ev.target.blur(); } return; }
        if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); if (ev.shiftKey) { redo(); } else { undo(); } return; }
        if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
        if (mod && ev.key.toLowerCase() === 'd') { ev.preventDefault(); duplicateSelected(); return; }
        if (mod && ev.key.toLowerCase() === 'a') { ev.preventDefault(); cy().nodes().not('.handle, .ghost').select(); return; }
        if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); removeSelected(); return; }
        if (ev.key === 'Escape') { if (E.tool !== 'select' || E.armed) { setTool('select'); } else { cy().$(':selected').unselect(); } return; }
        var k = ev.key.toLowerCase();
        if (!mod && k === 'v') { setTool('select'); }
        if (!mod && k === 'l') { setTool('link'); }
        if (!mod && k === 'n') { setTool('note'); }
        if (!mod && k === 'b') { setTool('zone'); }
        if (!mod && k === 'g') { E.snap = !E.snap; store('snap', E.snap); toolbarState(); }
        if (ev.key.indexOf('Arrow') === 0) {
            var sel = cy().$('node:selected').not('.handle');
            if (!sel.length) { return; }
            ev.preventDefault();
            var st = ev.shiftKey ? GRID : 2, dx = ev.key === 'ArrowLeft' ? -st : ev.key === 'ArrowRight' ? st : 0, dy = ev.key === 'ArrowUp' ? -st : ev.key === 'ArrowDown' ? st : 0;
            var prev = snapshot();
            sel.forEach(function (n) { n.position({ x: n.position('x') + dx, y: n.position('y') + dy }); });
            changed(prev); updateHandle();
        }
    });
    window.addEventListener('beforeunload', function (ev) { if (isManual() && E.editing && E.dirty) { ev.preventDefault(); ev.returnValue = ''; } });

    // ---------- araç çubuğu ----------
    var I = {
        select: '<path d="M5 3.5 18 11l-6 1.6L9.2 19z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
        link: '<circle cx="6" cy="17" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="18" cy="7" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.2 15.2 15.8 8.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
        note: '<path d="M5 4h14v10l-5 6H5z M14 20v-6h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
        zone: '<rect x="3.5" y="5" width="17" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2.4"/>',
        undo: '<path d="M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
        redo: '<path d="M15 7l4.5 4.5L15 16M19 11.5h-9a5 5 0 0 0 0 10h2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
        left: '<path d="M4 3v18" stroke="currentColor" stroke-width="1.8"/><rect x="7" y="6" width="10" height="4" rx="1" fill="currentColor"/><rect x="7" y="14" width="6" height="4" rx="1" fill="currentColor"/>',
        hcenter: '<path d="M12 3v18" stroke="currentColor" stroke-width="1.8"/><rect x="6" y="6" width="12" height="4" rx="1" fill="currentColor"/><rect x="8.5" y="14" width="7" height="4" rx="1" fill="currentColor"/>',
        top: '<path d="M3 4h18" stroke="currentColor" stroke-width="1.8"/><rect x="6" y="7" width="4" height="10" rx="1" fill="currentColor"/><rect x="14" y="7" width="4" height="6" rx="1" fill="currentColor"/>',
        vcenter: '<path d="M3 12h18" stroke="currentColor" stroke-width="1.8"/><rect x="6" y="6" width="4" height="12" rx="1" fill="currentColor"/><rect x="14" y="8.5" width="4" height="7" rx="1" fill="currentColor"/>',
        hdist: '<path d="M3 4v16M21 4v16" stroke="currentColor" stroke-width="1.8"/><rect x="10" y="7" width="4" height="10" rx="1" fill="currentColor"/>',
        vdist: '<path d="M4 3h16M4 21h16" stroke="currentColor" stroke-width="1.8"/><rect x="7" y="10" width="10" height="4" rx="1" fill="currentColor"/>',
        grid: '<path d="M4 9h16M4 15h16M9 4v16M15 4v16" stroke="currentColor" stroke-width="1.5"/>',
        lldp: '<path d="M4 12h4l2-5 4 10 2-5h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
        del: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
        dup: '<rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" fill="none" stroke="currentColor" stroke-width="1.8"/>'
    };
    function ic(k) { return '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">' + I[k] + '</svg>'; }
    function toolBtn(id, label, key, icon, title) {
        return '<button type="button" class="pt-tool" data-tool="' + id + '" title="' + esc(title || label) + (key ? ' (' + key + ')' : '') + '">' + ic(icon) + (label ? '<span>' + esc(label) + '</span>' : '') + (key && label ? '<span class="pt-kbd">' + key + '</span>' : '') + '</button>';
    }
    function actBtn(act, icon, title, label) {
        return '<button type="button" class="pt-tool" data-act="' + act + '" title="' + esc(title) + '">' + ic(icon) + (label ? '<span>' + esc(label) + '</span>' : '') + '</button>';
    }
    function toolbar() {
        var bar = $('pt-edbar');
        if (!E.editing) {
            var m = (cfg.maps || []).filter(function (x) { return x.id === S.map.id; })[0] || {};
            bar.innerHTML = '<strong style="font-size:14px;margin:0 6px">' + esc(S.map.name || 'Adsız çizim') + '</strong><span class="pt-badge-s st-manual">Çizim</span>' +
                '<span class="pt-saved">' + esc(m.created_by ? m.created_by + ' tarafından' : '') + ' · cihaz durumları ve LLDP linkleri canlı</span><span class="pt-spacer"></span>' +
                (cfg.canMap ? '<button type="button" class="pt-btn pt-btn-primary" data-act="edit">' + ic('select') + 'Düzenle</button>' : '') +
                '<button type="button" class="pt-btn" data-act="close">Kapat</button>';
        } else {
            bar.innerHTML = '<input class="pt-name-input" id="pt-ed-name" value="' + esc(S.map.name || 'Adsız çizim') + '" aria-label="Harita adı" title="Harita adı — tıklayıp değiştirin">' +
                '<span class="pt-tsep"></span>' +
                toolBtn('select', 'Seç', 'V', 'select', 'Seç ve taşı · Shift+sürükle: alan seçimi') + toolBtn('link', 'Bağla', 'L', 'link', 'İki öğeyi bağla') +
                toolBtn('note', 'Not', 'N', 'note', 'Not ekle') + toolBtn('zone', 'Bölge', 'B', 'zone', 'Bölge (kutu) ekle') +
                '<span class="pt-tsep"></span>' + actBtn('undo', 'undo', 'Geri al (Ctrl+Z)') + actBtn('redo', 'redo', 'Yinele (Ctrl+Shift+Z)') +
                '<span class="pt-tsep"></span>' + actBtn('left', 'left', 'Sola hizala') + actBtn('hcenter', 'hcenter', 'Yatayda ortala') + actBtn('top', 'top', 'Üste hizala') +
                actBtn('vcenter', 'vcenter', 'Dikeyde ortala') + actBtn('hdist', 'hdist', 'Yatayda eşit dağıt') + actBtn('vdist', 'vdist', 'Dikeyde eşit dağıt') +
                '<span class="pt-tsep"></span>' + actBtn('dup', 'dup', 'Çoğalt (Ctrl+D)') + actBtn('del', 'del', 'Sil (Delete)') +
                '<span class="pt-tsep"></span>' + actBtn('snap', 'grid', 'Izgaraya yapıştır (G)', 'Izgara') + actBtn('auto', 'lldp', 'Pharus cihazları arasındaki LLDP/CDP linklerini otomatik göster', 'LLDP linkleri') +
                '<span class="pt-spacer"></span><span class="pt-saved" id="pt-ed-saved"></span>' +
                (S.map.id ? '<button type="button" class="pt-btn pt-btn-ghost" data-act="cancel">Vazgeç</button>' : '') +
                '<button type="button" class="pt-btn pt-btn-primary" data-act="save" title="Kaydet (Ctrl+S)">Kaydet</button>' +
                '<button type="button" class="pt-btn" data-act="done">Bitti</button>';
            var nm = $('pt-ed-name');
            nm.addEventListener('input', function () { S.map.name = nm.value; setDirty(true); $('pt-title').textContent = nm.value || 'Adsız çizim'; });
            nm.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { nm.blur(); } });
        }
        bar.querySelectorAll('[data-tool]').forEach(function (b) { b.addEventListener('click', function () { setTool(b.getAttribute('data-tool')); }); });
        bar.querySelectorAll('[data-act]').forEach(function (b) {
            b.addEventListener('click', function () {
                var a = b.getAttribute('data-act');
                if (a === 'edit') { edit(); }
                if (a === 'close') { PT.closeMap(); }
                if (a === 'undo') { undo(); }
                if (a === 'redo') { redo(); }
                if (a === 'del') { removeSelected(); }
                if (a === 'dup') { duplicateSelected(); }
                if (['left', 'hcenter', 'top', 'vcenter', 'hdist', 'vdist'].indexOf(a) >= 0) { align(a); }
                if (a === 'snap') { E.snap = !E.snap; store('snap', E.snap); toolbarState(); }
                if (a === 'auto') { var prev = snapshot(); E.doc.auto_links = !E.doc.auto_links; changed(prev); rebuild(); }
                if (a === 'save') { save(); }
                if (a === 'done') { finish(); }
                if (a === 'cancel') { cancelEdit(); }
            });
        });
        toolbarState();
    }
    function toolbarState() {
        var bar = $('pt-edbar');
        if (!E.editing || !bar) { return; }
        bar.querySelectorAll('[data-tool]').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-tool') === E.tool); });
        var u = bar.querySelector('[data-act="undo"]'), r = bar.querySelector('[data-act="redo"]');
        if (u) { u.disabled = !E.undo.length; }
        if (r) { r.disabled = !E.redo.length; }
        var sn = bar.querySelector('[data-act="snap"]'), au = bar.querySelector('[data-act="auto"]');
        if (sn) { sn.classList.toggle('is-on', E.snap); }
        if (au) { au.classList.toggle('is-on', !!(E.doc && E.doc.auto_links)); }
        var sv = $('pt-ed-saved');
        if (sv) { sv.textContent = E.dirty ? 'Kaydedilmemiş değişiklikler' : (S.map.id ? 'Tüm değişiklikler kaydedildi' : 'Henüz kaydedilmedi'); }
    }

    // ---------- palet ----------
    var svgCache = {};
    function mini(kind, st, size) {
        var k = kind + '|' + st + '|' + size;
        if (!svgCache[k]) { svgCache[k] = Icons.svg(kind, st, size); }
        return svgCache[k];
    }
    function palette() {
        var side = $('pt-side-edit');
        if (!E.editing) { side.innerHTML = ''; return; }
        if (!side.getAttribute('data-built')) {
            side.setAttribute('data-built', '1');
            side.innerHTML = '<div class="pt-pal-tabs"><button type="button" data-pal="devices">Pharus cihazları</button><button type="button" data-pal="shapes">Şekiller</button></div>' +
                '<div class="pt-pal" id="pt-pal"></div>';
            side.querySelectorAll('[data-pal]').forEach(function (b) { b.addEventListener('click', function () { E.palTab = b.getAttribute('data-pal'); palette(); }); });
        }
        side.querySelectorAll('[data-pal]').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-pal') === E.palTab); });
        var pal = $('pt-pal');
        if (E.palTab === 'shapes') {
            var h = '<div class="pt-pal-help">Haritaya sürükleyin ya da tıklayın. Pharus\'ta olmayan cihazlar (ISP, karşı taraf, planlanan cihaz) için kullanın.</div><div class="pt-shapes">';
            Icons.kinds.forEach(function (k) { h += '<div class="pt-shape" draggable="true" data-shape="' + k + '" title="' + esc(Icons.labels[k]) + '">' + mini(k, null, 44) + '<span>' + esc(Icons.labels[k]) + '</span></div>'; });
            h += '<div class="pt-shape" draggable="true" data-note="1" title="Not"><svg viewBox="0 0 24 24" width="44" height="44">' + I.note + '</svg><span>Not</span></div>';
            h += '<div class="pt-shape" draggable="true" data-zone="1" title="Bölge"><svg viewBox="0 0 24 24" width="44" height="44">' + I.zone + '</svg><span>Bölge</span></div>';
            h += '</div><div class="pt-pal-help" style="margin-top:14px"><b>Kısayollar</b><br>' +
                '<span class="pt-kbd">V</span> seç · <span class="pt-kbd">L</span> bağla · <span class="pt-kbd">N</span> not · <span class="pt-kbd">B</span> bölge<br>' +
                '<span class="pt-kbd">Del</span> sil · <span class="pt-kbd">Ctrl+Z</span> geri al · <span class="pt-kbd">Ctrl+D</span> çoğalt<br>' +
                '<span class="pt-kbd">Shift</span>+sürükle alan seçimi · ok tuşları ince ayar · <span class="pt-kbd">G</span> ızgara</div>';
            pal.innerHTML = h;
            pal.querySelectorAll('.pt-shape').forEach(function (el) {
                var d = el.getAttribute('data-shape') ? { t: 'shape', kind: el.getAttribute('data-shape') } : el.getAttribute('data-note') ? { t: 'note' } : { t: 'zone' };
                el.addEventListener('dragstart', function (ev) { ev.dataTransfer.setData('text/plain', JSON.stringify(d)); ev.dataTransfer.effectAllowed = 'copy'; });
                el.addEventListener('click', function () { if (d.t === 'shape') { addShape(d.kind); } else if (d.t === 'note') { addNote(); } else { addZone(); } });
            });
            return;
        }
        var groups = (S.data.groups || []).filter(function (g) { return g.id !== 'g0' && g.devices; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'tr'); });
        pal.innerHTML = '<div class="pt-pal-help">Cihazı haritaya sürükleyin ya da <b>+</b> ile ekleyin. Haritadaki Pharus cihazları arasındaki LLDP/CDP linkleri kendiliğinden çizilir.</div>' +
            '<select class="pt-select" id="pt-add-group"><option value="">Bir grubun tümünü ekle…</option>' + groups.map(function (g) {
                return '<option value="' + esc(g.id) + '">' + esc(g.name) + ' (' + g.devices + ')</option>';
            }).join('') + '</select>' +
            '<input type="search" class="pt-input pt-input-sm" id="pt-dev-q" placeholder="Cihaz, IP ya da model ara…" style="margin-top:10px" value="' + esc(E.devQuery) + '" autocomplete="off">' +
            '<div class="pt-devlist" id="pt-devlist"></div>';
        $('pt-add-group').addEventListener('change', function (ev) { var v = ev.target.value; ev.target.value = ''; if (v) { addGroup(v); } });
        var q = $('pt-dev-q');
        q.addEventListener('input', function () { E.devQuery = q.value; devList(); });
        devList();
    }
    function devList() {
        var box = $('pt-devlist');
        if (!box) { return; }
        var q = (E.devQuery || '').toLocaleLowerCase('tr');
        var all = S.data.nodes.filter(function (n) {
            if (!q) { return !n.external; }
            return (n.name + ' ' + (n.ip || '') + ' ' + (n.hardware || '') + ' ' + (n.hostname || '')).toLocaleLowerCase('tr').indexOf(q) >= 0;
        }).sort(function (a, b) { return (!!docNode(a.id) - !!docNode(b.id)) || (a.external - b.external) || a.name.localeCompare(b.name, 'tr'); });
        var LIM = 150, list = all.slice(0, LIM);
        var h = list.map(function (n) {
            var used = !!docNode(n.id);
            return '<div class="pt-dev' + (used ? ' is-used' : '') + '" draggable="' + (!used) + '" data-dev="' + esc(n.id) + '" title="' + esc(n.hardware || '') + '">' +
                mini(n.kind || 'generic', n.external ? 'external' : null, 30) +
                '<span class="pt-dev-main"><span class="nm">' + esc(n.name) + '</span><span class="ip">' + esc(n.ip || (n.external ? 'Pharus dışı komşu' : '')) + (used ? ' · haritada' : '') + '</span></span>' +
                (n.external ? '' : '<span class="st s-' + esc(n.status) + '"></span>') +
                '<button type="button" class="pt-dev-add" data-add="' + esc(n.id) + '" title="' + (used ? 'Haritada göster' : 'Haritaya ekle') + '">' + (used ? '↗' : '+') + '</button></div>';
        }).join('');
        if (all.length > LIM) { h += '<div class="pt-muted" style="padding:8px">' + (all.length - LIM) + ' cihaz daha var — aramayı daraltın.</div>'; }
        if (!all.length) { h = '<div class="pt-muted" style="padding:8px">Eşleşen cihaz yok.</div>'; }
        box.innerHTML = h;
        box.querySelectorAll('[data-dev]').forEach(function (el) {
            el.addEventListener('dragstart', function (ev) { ev.dataTransfer.setData('text/plain', JSON.stringify({ t: 'dev', id: el.getAttribute('data-dev') })); ev.dataTransfer.effectAllowed = 'copy'; });
        });
        box.querySelectorAll('[data-add]').forEach(function (b) { b.addEventListener('click', function () { addDevice(b.getAttribute('data-add')); }); });
    }

    function emptyHint() {
        var box = $('pt-empty-hint');
        if (!E.editing || E.doc.nodes.length) { box.hidden = true; return; }
        box.hidden = false;
        var n = E.seed ? E.seed.nodes.filter(function (x) { return PT.nodeById(x.id); }).length : 0;
        box.innerHTML = '<div class="pt-empty-card"><h3>Boş bir çizim</h3><p>Soldaki listeden Pharus cihazlarını sürükleyip bırakın ya da bir grubun tamamını ekleyin. Bağlamak için <b>Bağla</b> aracıyla bir cihazdan diğerine sürükleyin.</p>' +
            (n ? '<button type="button" class="pt-btn pt-btn-primary" id="pt-seed">Ekrandaki görünümü kopyala (' + n + ' cihaz)</button>' : '') +
            '<button type="button" class="pt-btn" id="pt-pick-group">Bir grup ekle</button><button type="button" class="pt-btn" id="pt-pick-shape">Şekiller</button></div>';
        if ($('pt-seed')) { $('pt-seed').onclick = copySeed; }
        $('pt-pick-group').onclick = function () { E.palTab = 'devices'; palette(); var g = $('pt-add-group'); if (g) { g.focus(); try { g.showPicker(); } catch (e) { /* eski tarayıcı */ } } };
        $('pt-pick-shape').onclick = function () { E.palTab = 'shapes'; palette(); };
    }

    // ---------- sağ panel ----------
    function field(label, html) { return '<div class="pt-field"><label>' + esc(label) + '</label>' + html + '</div>'; }
    function focusField(name) {
        setTimeout(function () { var f = document.querySelector('#pt-panel [data-f="' + name + '"]'); if (f) { f.focus(); if (f.select) { f.select(); } } }, 40);
    }
    function panel() {
        var p = $('pt-panel'), c = cy();
        if (!c || !E.doc) { return; }
        var sel = c.$(':selected').not('.handle, .ghost');
        if (sel.length > 1) {
            p.innerHTML = '<h2>' + sel.length + ' öğe seçili</h2><div class="pt-muted" style="margin-top:4px">Hizalamak, dağıtmak ya da silmek için:</div>' +
                '<div class="pt-actions">' + ['left', 'hcenter', 'top', 'vcenter', 'hdist', 'vdist'].map(function (a) { return actBtn(a, a, { left: 'Sola hizala', hcenter: 'Yatayda ortala', top: 'Üste hizala', vcenter: 'Dikeyde ortala', hdist: 'Yatayda dağıt', vdist: 'Dikeyde dağıt' }[a]); }).join('') + '</div>' +
                '<div class="pt-actions"><button type="button" class="pt-btn pt-btn-danger" data-x="del">Seçilenleri sil</button></div>';
            p.querySelectorAll('[data-act]').forEach(function (b) { b.addEventListener('click', function () { align(b.getAttribute('data-act')); }); });
            p.querySelector('[data-x="del"]').onclick = removeSelected;
            return;
        }
        if (!sel.length) { p.innerHTML = E.editing ? helpPanel() : viewSummary(); bindHelp(p); return; }
        var el = sel[0], id = el.id();
        if (el.isEdge()) {
            var me = docEdge(id);
            if (me) { p.innerHTML = edgeForm(me, el); bindEdgeForm(p, me); return; }
            var grp = groupByElId(id);
            if (grp) { p.innerHTML = groupForm(grp, el); bindGroupForm(p, grp); return; }
            var ae = PT.edgeById(id);
            if (ae) { p.innerHTML = PT.edgePanel(ae) + '<div class="pt-alert is-info">Bu link Pharus\'taki LLDP/CDP verisinden gelir ve canlı güncellenir.</div>'; bindLive(p); }
            return;
        }
        var n = docNode(id);
        if (!n) { return; }
        if (n.type === 'device') {
            var live = PT.nodeById(id);
            if (!live) {
                p.innerHTML = '<h2>' + esc(id) + '</h2><div class="pt-alert">Bu cihaz artık Pharus\'ta görünmüyor (silinmiş ya da yetkiniz yok).</div>' +
                    (E.editing ? '<div class="pt-actions"><button type="button" class="pt-btn pt-btn-danger" data-x="del">Haritadan kaldır</button></div>' : '');
                var d0 = p.querySelector('[data-x="del"]'); if (d0) { d0.onclick = removeSelected; }
                return;
            }
            p.innerHTML = PT.nodePanel(live);
            p.querySelectorAll('[data-ego], [data-hide], [data-trace]').forEach(function (b) { b.remove(); });
            PT.bindKindSelect(p);
            if (E.editing) {
                var acts = p.querySelector('.pt-actions');
                acts.insertAdjacentHTML('beforeend', '<button type="button" class="pt-btn" data-x="nb">Komşularını ekle</button><button type="button" class="pt-btn pt-btn-danger" data-x="del">Haritadan kaldır</button>');
                p.querySelector('[data-x="nb"]').onclick = function () { addNeighbours(id); };
                p.querySelector('[data-x="del"]').onclick = removeSelected;
            }
            bindLive(p);
            return;
        }
        if (!E.editing) { p.innerHTML = viewItem(n); return; }
        if (n.type === 'shape') {
            p.innerHTML = '<div class="pt-ph"><span class="pt-kind">' + mini(n.kind, null, 42) + '</span><div class="pt-ph-main"><h2>' + esc(n.name || Icons.labels[n.kind]) + '</h2><div class="pt-muted">Elle eklenen cihaz · Pharus\'ta izlenmiyor</div></div></div>' +
                field('Ad', '<input class="pt-input" data-f="name" value="' + esc(n.name || '') + '">') +
                field('Tip', '<div class="pt-shapes" style="grid-template-columns:repeat(4,1fr)">' + Icons.kinds.map(function (k) {
                    return '<div class="pt-shape' + (k === n.kind ? ' is-on' : '') + '" data-kind="' + k + '" title="' + esc(Icons.labels[k]) + '" style="cursor:pointer;padding:5px 2px;' + (k === n.kind ? 'border-color:' + C.accent + ';background:var(--accent-soft)' : '') + '">' + mini(k, null, 30) + '<span style="font-size:10.5px">' + esc(Icons.labels[k]) + '</span></div>';
                }).join('') + '</div>') +
                field('IP / adres', '<input class="pt-input" data-f="ip" value="' + esc(n.ip || '') + '" placeholder="isteğe bağlı">') +
                field('Açıklama', '<textarea class="pt-input" data-f="note" placeholder="Devre no, sözleşme, kontak…">' + esc(n.note || '') + '</textarea>') +
                '<div class="pt-actions"><button type="button" class="pt-btn" data-x="dup">Çoğalt</button><button type="button" class="pt-btn pt-btn-danger" data-x="del">Sil</button></div>';
        } else if (n.type === 'note') {
            p.innerHTML = '<h2>Not</h2>' + field('Metin', '<textarea class="pt-input" data-f="name" rows="6">' + esc(n.name || '') + '</textarea>') +
                '<div class="pt-actions"><button type="button" class="pt-btn" data-x="dup">Çoğalt</button><button type="button" class="pt-btn pt-btn-danger" data-x="del">Sil</button></div>';
        } else {
            p.innerHTML = '<h2>Bölge</h2><div class="pt-muted" style="margin-top:2px">Bölgeyi taşıdığınızda içindekiler de taşınır. Sağ alt köşedeki tutamaçla boyutlandırın.</div>' +
                field('Ad', '<input class="pt-input" data-f="name" value="' + esc(n.name || '') + '">') +
                field('Renk', '<div class="pt-swatches">' + Object.keys(ZONES).map(function (k) {
                    return '<button type="button" data-color="' + k + '" title="' + ZONE_NAMES[k] + '" class="' + (n.color === k ? 'is-on' : '') + '" style="background:' + ZONES[k] + '"></button>';
                }).join('') + '</div>') +
                field('Açıklama', '<textarea class="pt-input" data-f="note">' + esc(n.note || '') + '</textarea>') +
                '<div class="pt-actions"><button type="button" class="pt-btn" data-x="fit">İçeriğe sığdır</button><button type="button" class="pt-btn pt-btn-danger" data-x="del">Bölgeyi sil</button></div>';
        }
        bindNodeForm(p, n, el);
    }
    function setShapeKind(n, el, kind) {
        if (!kind || kind === n.kind) { return; }
        var prev = snapshot(), old = n.kind;
        n.kind = kind;
        if (!n.name || n.name === Icons.labels[old]) { n.name = Icons.labels[n.kind]; }
        var fresh = nodeEl(n);
        el.data({ icon: fresh.data.icon, label: fresh.data.label, kind: n.kind, name: n.name });
        changed(prev); panel();
    }
    function bindNodeForm(p, n, el) {
        p.querySelectorAll('[data-f]').forEach(function (f) {
            var key = f.getAttribute('data-f');
            f.addEventListener('focus', function () { E.before = snapshot(); });
            f.addEventListener('input', function () {
                n[key] = f.value;
                var fresh = nodeEl(n);
                el.data('label', fresh.data.label);
                if (n.type === 'shape') { el.data({ name: n.name, ip: n.ip }); var h2 = p.querySelector('h2'); if (h2 && key === 'name') { h2.textContent = n.name || Icons.labels[n.kind]; } }
                setDirty(true);
            });
            f.addEventListener('change', function () { changed(E.before); E.before = null; });
        });
        p.querySelectorAll('[data-kind]').forEach(function (b) {
            b.addEventListener('click', function () { setShapeKind(n, el, b.getAttribute('data-kind')); });
        });
        p.querySelectorAll('[data-color]').forEach(function (b) {
            b.addEventListener('click', function () { var prev = snapshot(); n.color = b.getAttribute('data-color'); el.data('bc', ZONES[n.color]); changed(prev); panel(); });
        });
        var del = p.querySelector('[data-x="del"]'); if (del) { del.onclick = removeSelected; }
        var dup = p.querySelector('[data-x="dup"]'); if (dup) { dup.onclick = duplicateSelected; }
        var fit = p.querySelector('[data-x="fit"]');
        if (fit) {
            fit.onclick = function () {
                var b = zoneBox(el), inner = cy().nodes().not('.zone, .handle, .ghost').filter(function (m) { return inside(m.position(), b); });
                if (!inner.length) { PT.notify('Bölgenin içinde öğe yok', 'error'); return; }
                var bb = inner.boundingBox({ includeLabels: true }), prev = snapshot();
                var w = snapV(bb.w + 80), h = snapV(bb.h + 90);
                el.data({ w: w, h: h }); el.position({ x: bb.x1 + bb.w / 2, y: bb.y1 + bb.h / 2 - 12 });
                changed(prev); updateHandle();
            };
        }
    }
    function isDevice(id) { return /^d\d+$/.test(id) && docNode(id) && docNode(id).type === 'device'; }
    function portField(e, uc, nodeId, nodeName) {
        if (!isDevice(nodeId)) {
            return field(nodeName + ' portu', '<div class="pt-muted" style="font-size:12px">Elle eklenen şekil — Pharus\'ta izlenmiyor. Trafik diğer uçtaki porttan okunur.</div>');
        }
        var cur = e[uc + 'port'] || '';
        return field(nodeName + ' portu', '<input type="search" class="pt-input pt-input-sm" data-portq="' + uc + '" placeholder="Port ara (ad, açıklama)…" autocomplete="off" style="margin-bottom:4px">' +
            '<select class="pt-select" data-port="' + uc + '" data-node="' + esc(nodeId) + '"><option value="">' + (cur ? esc(portName(cur, e[uc + 'pname'])) : 'Yükleniyor…') + '</option></select>');
    }
    function liveHtml(e) {
        var l = linkLive(e);
        if (!l) {
            return e.sport || e.tport ? '<div class="pt-alert is-info">Port verisi bekleniyor…</div>'
                : '<div class="pt-alert is-info">Bu linke port bağlanmadı; trafik gösterilmez. Uçlardan birine Pharus portu seçin.</div>';
        }
        var a = cy().getElementById(e.source), b = cy().getElementById(e.target);
        var nm = function (x) { return x.data('name') || String(x.data('label') || '').split('\n')[0]; };
        var st = { up: 'Up', warning: 'Yüksek doluluk', critical: 'Kritik doluluk', down: 'Down' }[l.state];
        var bar = function (v) { var u = l.speed ? Math.min(100, v / l.speed * 100) : 0; return '<div class="pt-bar"><i style="width:' + Math.max(1, u) + '%;background:' + PT.heat(u) + '"></i></div>'; };
        return '<h3>Canlı trafik</h3><div style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><span class="pt-badge-s st-' + l.state + '">' + st + '</span>' +
            '<span class="pt-muted">' + (l.speed ? hizKisa(l.speed) + ' · ' : '') + (l.util != null ? '%' + l.util + ' doluluk' : 'hız bilinmiyor') + '</span></div>' +
            '<div class="pt-mono">' + esc(nm(a)) + ' → ' + esc(nm(b)) + ': <b>' + esc(PT.bps(l.fwd)) + '</b></div>' + bar(l.fwd) +
            '<div class="pt-mono" style="margin-top:8px">' + esc(nm(b)) + ' → ' + esc(nm(a)) + ': <b>' + esc(PT.bps(l.rev)) + '</b></div>' + bar(l.rev) +
            '<div class="pt-actions">' + (l.a ? '<a class="pt-btn pt-btn-sm" href="' + esc(l.a.url) + '" target="_blank" rel="noopener">' + esc(l.a.name) + ' grafiği</a>' : '') +
            (l.b ? '<a class="pt-btn pt-btn-sm" href="' + esc(l.b.url) + '" target="_blank" rel="noopener">' + esc(l.b.name) + ' grafiği</a>' : '') + '</div>';
    }
    function liveBox(e) { var box = document.getElementById('pt-live'); if (box) { box.innerHTML = liveHtml(e); } }
    function setGrouped(list, on) {
        var prev = snapshot();
        list.forEach(function (x) { if (on) { x.bundle = true; } else { delete x.bundle; } });
        changed(prev); rebuild();
        cy().$(':selected').unselect();
        var t = cy().getElementById(on ? groupId(list) : list[0].id); if (t.length) { t.select(); }
        panel();
    }
    function groupMembersHtml(list) {
        var s0 = list[0].source;
        return '<div class="pt-glist">' + list.map(function (e, i) {
            var mine = e.source === s0, l = linkLive(e);
            var pa = (mine ? e.sport : e.tport) ? shortP(portName(mine ? e.sport : e.tport, mine ? e.spname : e.tpname)) : '—';
            var pb = (mine ? e.tport : e.sport) ? shortP(portName(mine ? e.tport : e.sport, mine ? e.tpname : e.spname)) : '—';
            var st = !l ? '<span class="pt-muted">port yok</span>' : l.state === 'down' ? '<span class="pt-badge-s st-down">Down</span>'
                : '<span class="pt-mono">' + (l.speed ? hizKisa(l.speed) : '') + (l.util != null ? ' · %' + l.util : '') + '</span>';
            return '<div class="pt-grow" data-member="' + esc(e.id) + '"><span class="pt-mono">' + (i + 1) + '. ' + esc(pa) + ' ↔ ' + esc(pb) + '</span>' + st + '</div>';
        }).join('') + '</div>';
    }
    function groupForm(list, el) {
        var a = el.source(), b = el.target(), live = groupLive(list);
        var nm = function (x) { return x.data('name') || String(x.data('label') || '').split('\n')[0]; };
        var st = live ? { up: 'Up', warning: 'Yüksek doluluk', critical: 'Kritik doluluk', down: 'Down', degraded: live.down + '/' + live.known + ' üye down' }[live.state] : '';
        return '<h2>' + esc(nm(a)) + ' ↔ ' + esc(nm(b)) + '</h2><div class="pt-muted" style="margin-top:2px">' + list.length + '× link · elle çizilen grup</div>' +
            (live ? '<div style="display:flex;gap:8px;align-items:center;margin:10px 0"><span class="pt-badge-s st-' + (live.state === 'degraded' ? 'warning' : live.state) + '">' + esc(st) + '</span><span class="pt-muted">' +
                (live.speed ? hizKisa(live.speed) + ' toplam · ' : '') + (live.util != null ? '%' + live.util + ' doluluk' : '') + '</span></div>' : '') +
            '<h3>Üyeler</h3><div id="pt-glive">' + groupMembersHtml(list) + '</div>' +
            (E.editing ? '<div class="pt-actions"><button type="button" class="pt-btn" data-x="ungroup">Ayrı ayrı göster</button><button type="button" class="pt-btn" data-x="more">+ Link ekle</button></div>' +
                '<div class="pt-actions"><button type="button" class="pt-btn pt-btn-danger" data-x="del">Grubu sil</button></div>' : '');
    }
    function bindGroupForm(p, list) {
        var u = p.querySelector('[data-x="ungroup"]'); if (u) { u.onclick = function () { setGrouped(list, false); }; }
        var m = p.querySelector('[data-x="more"]'); if (m) { m.onclick = function () { addLink(list[0].source, list[0].target); }; }
        var d = p.querySelector('[data-x="del"]'); if (d) { d.onclick = removeSelected; }
        bindMembers(p, list);
    }
    function bindMembers(p, list) {
        if (E.editing) {
            p.querySelectorAll('[data-member]').forEach(function (row) {
                row.style.cursor = 'pointer'; row.title = 'Bu linki düzenle (grup açılır)';
                row.addEventListener('click', function () {
                    var id = row.getAttribute('data-member');
                    setGrouped(list, false);
                    cy().$(':selected').unselect(); cy().getElementById(id).select(); panel();
                });
            });
        }
    }
    function edgeForm(e, el) {
        var a = el.source(), b = el.target();
        var nm = function (x) { return x.data('name') || String(x.data('label') || '').split('\n')[0]; };
        var lldp = isDevice(e.source) && isDevice(e.target) && S.data.edges.some(function (x) { return (x.source === e.source && x.target === e.target) || (x.source === e.target && x.target === e.source); });
        return '<h2>' + esc(nm(a)) + ' ↔ ' + esc(nm(b)) + '</h2><div class="pt-muted" style="margin-top:2px">Elle çizilen link</div>' +
            (lldp ? '<div class="pt-alert is-info">Bu iki cihaz arasında LLDP/CDP linki zaten var ve otomatik çiziliyor.</div>' : '') +
            '<div id="pt-live">' + liveHtml(e) + '</div>' +
            (E.editing ? '<h3>Bağlantı</h3>' + portField(e, 's', e.source, nm(a)) + portField(e, 't', e.target, nm(b)) +
                field('Etiket', '<input class="pt-input" data-f="label" value="' + esc(e.label || '') + '" placeholder="boş bırakılırsa port adları yazılır">') +
                field('Kablo / bağlantı tipi', '<select class="pt-select" data-f="media">' + MEDIA.map(function (m) { return '<option value="' + m[0] + '"' + (m[0] === (e.media || '') ? ' selected' : '') + '>' + m[1] + '</option>'; }).join('') + '</select>') +
                field('Çizgi', '<div class="pt-seg">' + STYLES.map(function (s) { return '<button type="button" data-style="' + s[0] + '" class="' + ((e.style || 'solid') === s[0] ? 'is-on' : '') + '">' + s[1] + '</button>'; }).join('') + '</div>') +
                (pairEdges(e).length > 1 ? '<div class="pt-alert is-info">Bu iki uç arasında ' + pairEdges(e).length + ' link var. Haritada yan yana çizilir; isterseniz tek bir "' + pairEdges(e).length + '× link" olarak gösterin.</div>' : '') +
                '<div class="pt-actions"><button type="button" class="pt-btn" data-x="more">+ Bu ikiliye link ekle</button>' +
                (pairEdges(e).length > 1 ? '<button type="button" class="pt-btn" data-x="group">Tek link olarak grupla</button>' : '') + '</div>' +
                '<div class="pt-actions"><button type="button" class="pt-btn" data-x="swap">Yönü çevir</button><button type="button" class="pt-btn pt-btn-danger" data-x="del">Linki sil</button></div>'
                : '<dl class="pt-dl">' + (e.label ? '<dt>Etiket</dt><dd>' + esc(e.label) + '</dd>' : '') + '<dt>Tip</dt><dd>' + esc((MEDIA.filter(function (m) { return m[0] === (e.media || ''); })[0] || MEDIA[0])[1]) + '</dd></dl>');
    }
    function bindEdgeForm(p, e) {
        var el = cy().getElementById(e.id);
        p.querySelectorAll('[data-f]').forEach(function (f) {
            var key = f.getAttribute('data-f');
            f.addEventListener('focus', function () { E.before = snapshot(); });
            var apply = function () { e[key] = f.value; var fresh = manualEdgeEl(e); el.data({ label: fresh.data.label, media: e.media }); el.classes(fresh.classes); setDirty(true); };
            f.addEventListener('input', apply);
            f.addEventListener('change', function () { apply(); changed(E.before); E.before = null; });
        });
        p.querySelectorAll('[data-style]').forEach(function (b) {
            b.addEventListener('click', function () { var prev = snapshot(); e.style = b.getAttribute('data-style'); var fresh = manualEdgeEl(e); el.classes(fresh.classes); el.data('style', e.style); changed(prev); panel(); });
        });
        var del = p.querySelector('[data-x="del"]'); if (del) { del.onclick = removeSelected; }
        var more = p.querySelector('[data-x="more"]'); if (more) { more.onclick = function () { addLink(e.source, e.target); }; }
        var grpB = p.querySelector('[data-x="group"]'); if (grpB) { grpB.onclick = function () { setGrouped(pairEdges(e), true); }; }
        var sw = p.querySelector('[data-x="swap"]');
        if (sw) {
            sw.onclick = function () {
                var prev = snapshot();
                var t = e.source; e.source = e.target; e.target = t;
                var sp = e.sport, sn = e.spname; e.sport = e.tport; e.spname = e.tpname; e.tport = sp; e.tpname = sn;
                ['sport', 'tport', 'spname', 'tpname'].forEach(function (k) { if (!e[k]) { delete e[k]; } });
                changed(prev); rebuild();
            };
        }
        p.querySelectorAll('select[data-port]').forEach(function (sel) {
            var uc = sel.getAttribute('data-port'), node = sel.getAttribute('data-node');
            var q = p.querySelector('[data-portq="' + uc + '"]');
            var doldur = function (list) {
                var f = (q && q.value || '').toLocaleLowerCase('tr'), cur = String(e[uc + 'port'] || '');
                var rows = list.filter(function (x) { return !f || (x.name + ' ' + x.alias).toLocaleLowerCase('tr').indexOf(f) >= 0 || String(x.id) === cur; });
                var used = {};
                E.doc.edges.forEach(function (o) { if (o.id === e.id) { return; } if (o.source === node && o.sport) { used[o.sport] = 1; } if (o.target === node && o.tport) { used[o.tport] = 1; } });
                sel.innerHTML = '<option value="">— port seçilmedi —</option>' + rows.map(function (x) {
                    var t = x.name + (x.speed ? ' · ' + hizKisa(x.speed) : '') + (x.up ? '' : ' · down') + (used[x.id] ? ' · başka linkte' : '') + (x.alias ? ' — ' + x.alias : '');
                    return '<option value="' + x.id + '"' + (String(x.id) === cur ? ' selected' : '') + '>' + esc(t) + '</option>';
                }).join('');
            };
            devicePorts(node).then(doldur).catch(function () { sel.innerHTML = '<option value="">Port listesi alınamadı</option>'; });
            if (q) { q.addEventListener('input', function () { if (E.portLists[node]) { doldur(E.portLists[node]); } }); }
            sel.addEventListener('change', function () {
                var prev = snapshot(), v = parseInt(sel.value, 10) || 0;
                if (v) {
                    e[uc + 'port'] = v;
                    var pp = (E.portLists[node] || []).filter(function (x) { return x.id === v; })[0];
                    e[uc + 'pname'] = pp ? pp.name : '';
                } else { delete e[uc + 'port']; delete e[uc + 'pname']; }
                changed(prev);
                loadPortStats().then(function () { var fresh = manualEdgeEl(e); el.data(fresh.data); el.classes(fresh.classes); liveBox(e); });
                var fresh = manualEdgeEl(e); el.data(fresh.data); el.classes(fresh.classes);
            });
        });
    }
    function bindLive(p) {
        p.querySelectorAll('[data-go]').forEach(function (el) {
            el.addEventListener('click', function () { var t = cy().getElementById(el.getAttribute('data-go')); if (t.length) { cy().$(':selected').unselect(); t.select(); cy().animate({ center: { eles: t }, duration: 250 }); } });
        });
        p.querySelectorAll('[data-edge]').forEach(function (el) {
            el.addEventListener('click', function () { var t = cy().getElementById(el.getAttribute('data-edge')); if (t.length) { cy().$(':selected').unselect(); t.select(); } });
        });
    }
    function viewItem(n) {
        if (n.type === 'shape') {
            return '<div class="pt-ph"><span class="pt-kind">' + mini(n.kind, null, 42) + '</span><div class="pt-ph-main"><h2>' + esc(n.name || Icons.labels[n.kind]) + '</h2><div class="pt-muted">' + esc(Icons.labels[n.kind]) + ' · Pharus\'ta izlenmiyor</div></div></div>' +
                '<dl class="pt-dl">' + (n.ip ? '<dt>IP</dt><dd class="pt-mono">' + esc(n.ip) + '</dd>' : '') + (n.note ? '<dt>Açıklama</dt><dd>' + esc(n.note) + '</dd>' : '') + '</dl>';
        }
        if (n.type === 'zone') { return '<h2>' + esc(n.name) + '</h2>' + (n.note ? '<p class="pt-muted" style="margin-top:8px">' + esc(n.note) + '</p>' : ''); }
        return '<h2>Not</h2><p style="margin-top:8px;white-space:pre-wrap">' + esc(n.name) + '</p>';
    }
    function counts() {
        var dev = 0, sh = 0, down = 0;
        E.doc.nodes.forEach(function (n) {
            if (n.type === 'device') { dev++; var l = PT.nodeById(n.id); if (l && (l.status === 'down' || l.status === 'critical')) { down++; } }
            if (n.type === 'shape') { sh++; }
        });
        return { dev: dev, sh: sh, down: down, auto: autoEdges().length, man: E.doc.edges.length };
    }
    function viewSummary() {
        var k = counts();
        var h = '<h2>' + esc(S.map.name || 'Çizim') + '</h2><div class="pt-muted" style="margin-top:2px">Elle çizilmiş harita · Pharus cihazları canlı</div>' +
            '<div class="pt-kpis"><div class="pt-kpi"><b>' + k.dev + '</b><span>Pharus cihazı</span></div><div class="pt-kpi' + (k.down ? ' is-crit' : '') + '"><b>' + k.down + '</b><span>sorunlu cihaz</span></div>' +
            '<div class="pt-kpi"><b>' + (k.auto + k.man) + '</b><span>link</span></div><div class="pt-kpi"><b>' + k.sh + '</b><span>elle eklenen cihaz</span></div></div>';
        var bad = E.doc.nodes.map(function (n) { return n.type === 'device' ? PT.nodeById(n.id) : null; }).filter(function (l) { return l && l.status !== 'up'; });
        if (bad.length) {
            h += '<h3>Sorunlar (' + bad.length + ')</h3>' + bad.map(function (l) {
                return '<button type="button" class="pt-problem" data-go="' + esc(l.id) + '"><span class="pt-badge-s st-' + esc(l.status) + '">' + esc(PT.stateText(l.status)) + '</span> <strong>' + esc(l.name) + '</strong></button>';
            }).join('');
        }
        return h;
    }
    function helpPanel() {
        var k = counts();
        return '<h2>Çizim</h2><div class="pt-muted" style="margin-top:2px">Bir öğeye tıklayarak özelliklerini düzenleyin.</div>' +
            '<div class="pt-kpis"><div class="pt-kpi"><b>' + k.dev + '</b><span>Pharus cihazı</span></div><div class="pt-kpi"><b>' + k.sh + '</b><span>elle eklenen</span></div>' +
            '<div class="pt-kpi"><b>' + k.auto + '</b><span>LLDP linki (otomatik)</span></div><div class="pt-kpi"><b>' + k.man + '</b><span>elle çizilen link</span></div></div>' +
            '<h3>Nasıl çizilir?</h3><ol style="padding-left:18px;margin:0;color:var(--text2);line-height:1.7">' +
            '<li>Soldan cihaz sürükleyin ya da <b>bir grubun tamamını</b> ekleyin.</li>' +
            '<li><b>Bağla</b> (L) ile bir cihazdan diğerine sürükleyin.</li>' +
            '<li>Pharus\'ta olmayanlar için <b>Şekiller</b> sekmesini kullanın.</li>' +
            '<li><b>Bölge</b> (B) ile lokasyon / VLAN / müşteri kutusu çizin.</li>' +
            '<li><b>Kaydet</b> — harita, Haritalar menüsünde herkesle paylaşılır.</li></ol>' +
            '<div class="pt-alert is-info">Pharus cihazlarının durumu, alarmları ve aralarındaki LLDP/CDP linkleri bu haritada da canlı güncellenir.</div>';
    }
    function bindHelp(p) { bindLive(p); }

    // ---------- kaydet / aç / kapat ----------
    function save() {
        syncDoc();
        var name = (S.map.name || '').trim() || 'Adsız çizim';
        var btn = document.querySelector('#pt-edbar [data-act="save"]');
        if (btn) { btn.disabled = true; }
        return PT.api('POST', cfg.mapsUrl, { id: S.map.id, name: name, state: {}, positions: {}, mode: 'manual', doc: E.doc }).then(function (r) {
            S.map.id = r.id; S.map.name = r.name;
            var entry = { id: r.id, name: r.name, created_by: cfg.user, updated_at: new Date().toISOString(), mode: 'manual' };
            var old = (cfg.maps || []).filter(function (m) { return m.id === r.id; })[0];
            if (old) { entry.created_by = old.created_by; }
            cfg.maps = (cfg.maps || []).filter(function (m) { return m.id !== r.id; }).concat([entry]).sort(function (a, b) { return a.name.localeCompare(b.name, 'tr'); });
            E.saved = JSON.stringify(E.doc); E.savedName = r.name;
            setDirty(false);
            PT.syncUrl(); PT.renderMapBar(); toolbar();
            PT.notify('Harita kaydedildi: ' + r.name, 'success');
            return true;
        }).catch(function (e) {
            if (btn) { btn.disabled = false; }
            PT.notify('Kaydedilemedi: ' + e.message, 'error');
            return false;
        });
    }
    function open(m, editing) {
        S.map = { id: m.id, name: m.name, mode: 'manual' };
        S.mapDirty = false;
        var d = m.doc || {};
        E.doc = { nodes: d.nodes || [], edges: d.edges || [], auto_links: d.auto_links !== false };
        E.saved = JSON.stringify(E.doc); E.savedName = m.name;
        E.editing = !!editing; E.dirty = false; E.undo = []; E.redo = []; E.seed = null; E.tool = 'select';
        PT.syncUrl(); PT.renderMapBar();
        $('pt-side-edit').removeAttribute('data-built');
        render(false);
    }
    function create(seed) {
        S.map = { id: null, name: 'Adsız çizim', mode: 'manual' };
        S.mapDirty = false;
        E.doc = { nodes: [], edges: [], auto_links: true };
        E.saved = null; E.savedName = null;
        E.editing = true; E.dirty = false; E.undo = []; E.redo = []; E.seed = seed && seed.nodes.length ? seed : null; E.tool = 'select'; E.palTab = 'devices';
        PT.syncUrl(); PT.renderMapBar();
        $('pt-side-edit').removeAttribute('data-built');
        render(false);
        setTimeout(function () { var nm = $('pt-ed-name'); if (nm) { nm.focus(); nm.select(); } }, 60);
    }
    function edit() { E.editing = true; E.tool = 'select'; $('pt-side-edit').removeAttribute('data-built'); PT.renderMapBar(); render(true); }
    function finish() {
        if (E.dirty) {
            save().then(function (ok) { if (ok) { E.editing = false; setTool('select', true); PT.renderMapBar(); render(true); } });
            return;
        }
        if (!S.map.id) { if (window.confirm('Bu çizim hiç kaydedilmedi. Kapatılsın mı?')) { discard(); PT.closeMap(); } return; }
        E.editing = false; PT.renderMapBar(); render(true);
    }
    function cancelEdit() {
        if (E.dirty && !window.confirm('Son kayıttan sonraki değişiklikler geri alınacak. Emin misiniz?')) { return; }
        if (E.saved) { E.doc = JSON.parse(E.saved); S.map.name = E.savedName; }
        E.editing = false; E.undo = []; E.redo = []; setDirty(false);
        render(true);
    }
    function confirmLeave() {
        if (E.editing && E.dirty && !window.confirm('Çizimdeki kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?')) { return false; }
        discard();
        return true;
    }
    function discard() { $('pt-app').classList.remove('is-drawing-view'); E.editing = false; E.dirty = false; E.undo = []; E.redo = []; E.tool = 'select'; $('pt-app').classList.remove('is-linking'); var b = $('pt-trace'); if (b.getAttribute('data-ed')) { b.hidden = true; b.removeAttribute('data-ed'); } }

    window.PTEditor = {
        styles: styles, render: render, refresh: refresh, panel: panel, open: open, create: create, edit: edit,
        confirmLeave: confirmLeave, discard: discard,
        editing: function () { return E.editing; },
        busy: function () { return !!(E.linkDrag || E.carry || E.rz); }
    };
})();
