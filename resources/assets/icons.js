/* Pharus Topology – ağ cihazı simgeleri.
 * İki özgün stil: düz yuvarlak (varsayılan; tip rengi + beyaz glif) ve renkli izometrik (3B).
 * PharusIcons.svg(kind, status|null, size)  → satır içi SVG
 * PharusIcons.uri(kind, status)              → data: URI (Cytoscape düğüm görseli)
 * status: up | warning | critical | down | maintenance | external | null (rozetsiz)
 */
(function () {
    'use strict';

    var BASE = {
        switch: '#1E88E5', l3switch: '#283593', router: '#00897B', firewall: '#E53935', lb: '#F57C00',
        server: '#546E7A', hypervisor: '#7B1FA2', storage: '#C2185B', ap: '#43A047', cloud: '#78909C', generic: '#78909C',
        vpn: '#00796B', ipsec: '#006978', sslvpn: '#1565C0', mfa: '#3949AB', auth: '#455A64', waf: '#B71C1C', proxy: '#5D6B1E', pc: '#546E7A'
    };
    var LABELS = {
        switch: 'Switch', l3switch: 'Core / L3 switch', router: 'Router', firewall: 'Firewall', lb: 'Load balancer',
        server: 'Sunucu', hypervisor: 'Hypervisor', storage: 'Depolama', ap: 'Kablosuz AP', cloud: 'ISP / dış ağ', generic: 'Diğer',
        vpn: 'VPN gateway', ipsec: 'IPsec tünel', sslvpn: 'SSL VPN', mfa: 'MFA / OTP', auth: 'Kimlik sunucusu', waf: 'WAF', proxy: 'Proxy', pc: 'İstemci / PC'
    };
    // Menülerdeki sıra: altyapı, güvenlik/erişim, uç, dış ağ, diğer
    var KINDS = ['switch', 'l3switch', 'router', 'firewall', 'lb', 'server', 'hypervisor', 'storage', 'ap',
        'vpn', 'ipsec', 'sslvpn', 'mfa', 'auth', 'waf', 'proxy', 'pc', 'cloud', 'generic'];
    var BADGE = { warning: '#FB8C00', critical: '#E53935', down: '#E53935', maintenance: '#1E88E5' };

    function hex(c) { var n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    function mix(c, t, k) {
        var a = hex(c), b = hex(t);
        return '#' + a.map(function (v, i) { var x = Math.round(v + (b[i] - v) * k); return (x < 16 ? '0' : '') + x.toString(16); }).join('');
    }
    function gray(c) { var a = hex(c), l = Math.round(a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11); return mix('#' + [l, l, l].map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join(''), '#FFFFFF', 0.25); }

    // ---- izometrik çizim yardımcıları ----
    function Ctx() { this.out = []; this.minX = 1e9; this.minY = 1e9; this.maxX = -1e9; this.maxY = -1e9; }
    Ctx.prototype.p = function (x, y, z) {
        var sx = (x - y) * 0.866, sy = (x + y) * 0.5 - z;
        if (sx < this.minX) { this.minX = sx; } if (sx > this.maxX) { this.maxX = sx; }
        if (sy < this.minY) { this.minY = sy; } if (sy > this.maxY) { this.maxY = sy; }
        return sx.toFixed(2) + ',' + sy.toFixed(2);
    };
    Ctx.prototype.poly = function (pts, fill, extra) {
        var self = this;
        this.out.push('<polygon points="' + pts.map(function (q) { return self.p(q[0], q[1], q[2]); }).join(' ') + '" fill="' + fill + '"' + (extra || '') + '/>');
    };
    Ctx.prototype.line = function (pts, stroke, w, extra) {
        var self = this;
        this.out.push('<polyline points="' + pts.map(function (q) { return self.p(q[0], q[1], q[2]); }).join(' ') + '" fill="none" stroke="' + stroke + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"' + (extra || '') + '/>');
    };
    // Kutu: x0..x0+w, y0..y0+d, z0..z0+h
    Ctx.prototype.box = function (x0, y0, z0, w, d, h, c) {
        var x1 = x0 + w, y1 = y0 + d, z1 = z0 + h;
        this.poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], c.front);
        this.poly([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], c.side);
        this.poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], c.top);
        // ince kenar parlaklığı
        this.line([[x0, y1, z1], [x1, y1, z1], [x1, y0, z1]], 'rgba(255,255,255,.55)', 0.6);
    };
    // Ön yüz (y = sabit) üzerinde dikdörtgen: x, z aralığı
    Ctx.prototype.frontRect = function (y, xa, xb, za, zb, fill) { this.poly([[xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb]], fill); };
    Ctx.prototype.sideRect = function (x, ya, yb, za, zb, fill) { this.poly([[x, ya, za], [x, yb, za], [x, yb, zb], [x, ya, zb]], fill); };
    // Silindir (xy düzleminde daire)
    Ctx.prototype.cyl = function (cx, cy, z0, r, h, c) {
        var rx = r * 1.2247, ry = r * 0.7071;
        var t = this.p(cx, cy, z0 + h).split(',').map(Number), b = this.p(cx, cy, z0).split(',').map(Number);
        this.p(cx + r, cy + r, z0); this.p(cx - r, cy - r, z0 + h); this.p(cx + r, cy - r, z0); this.p(cx - r, cy + r, z0);
        var L = (t[0] - rx).toFixed(2), R = (t[0] + rx).toFixed(2);
        this.out.push('<path d="M' + L + ',' + t[1].toFixed(2) + ' L' + L + ',' + b[1].toFixed(2) + ' A' + rx.toFixed(2) + ',' + ry.toFixed(2) + ' 0 0 0 ' + R + ',' + b[1].toFixed(2) +
            ' L' + R + ',' + t[1].toFixed(2) + ' Z" fill="' + c.front + '"/>');
        this.out.push('<path d="M' + t[0].toFixed(2) + ',' + (t[1] + ry).toFixed(2) + ' A' + rx.toFixed(2) + ',' + ry.toFixed(2) + ' 0 0 0 ' + R + ',' + b[1].toFixed(2) + ' L' + R + ',' + t[1].toFixed(2) + ' A' + rx.toFixed(2) + ',' + ry.toFixed(2) + ' 0 0 1 ' + t[0].toFixed(2) + ',' + (t[1] + ry).toFixed(2) + ' Z" fill="' + c.side + '" opacity=".55"/>');
        this.out.push('<ellipse cx="' + t[0].toFixed(2) + '" cy="' + t[1].toFixed(2) + '" rx="' + rx.toFixed(2) + '" ry="' + ry.toFixed(2) + '" fill="' + c.top + '" stroke="rgba(255,255,255,.55)" stroke-width=".6"/>');
        return { x: t[0], y: t[1], rx: rx, ry: ry };
    };
    // Üst yüzde ok (xy düzleminde)
    Ctx.prototype.arrow = function (x1, y1, x2, y2, z, col, w) {
        var dx = x2 - x1, dy = y2 - y1, L = Math.sqrt(dx * dx + dy * dy), ux = dx / L, uy = dy / L, hs = 3.2;
        this.line([[x1, y1, z], [x2, y2, z]], col, w);
        this.line([[x2 - ux * hs - uy * hs * 0.8, y2 - uy * hs + ux * hs * 0.8, z], [x2, y2, z], [x2 - ux * hs + uy * hs * 0.8, y2 - uy * hs - ux * hs * 0.8, z]], col, w);
    };

    function shades(base) { return { top: mix(base, '#FFFFFF', 0.28), front: base, side: mix(base, '#000000', 0.22), dark: mix(base, '#000000', 0.55), light: mix(base, '#FFFFFF', 0.7) }; }

    var DRAW = {
        switch: function (g, c) {
            g.box(0, 0, 0, 46, 26, 9, c);
            for (var i = 0; i < 12; i++) {
                var x = 4 + i * 3.2;
                g.frontRect(26, x, x + 2.2, 4.8, 7.2, c.dark);
                g.frontRect(26, x, x + 2.2, 1.6, 4.0, c.dark);
            }
            g.frontRect(26, 42, 44, 5.2, 6.6, '#7CFC9A');
            var z = 9, W = '#FFFFFF';
            g.arrow(10, 9, 34, 9, z, W, 1.7); g.arrow(36, 17, 12, 17, z, W, 1.7);
        },
        l3switch: function (g, c) {
            g.box(0, 0, 0, 46, 26, 15, c);
            for (var r = 0; r < 3; r++) {
                for (var i = 0; i < 12; i++) { var x = 4 + i * 3.2; g.frontRect(26, x, x + 2.2, 1.6 + r * 4.3, 3.9 + r * 4.3, c.dark); }
            }
            g.frontRect(26, 42, 44, 11, 12.6, '#7CFC9A');
            var z = 15, W = '#FFFFFF';
            g.arrow(9, 8, 33, 8, z, W, 1.6); g.arrow(37, 18, 13, 18, z, W, 1.6);
            g.arrow(23, 3, 23, 12, z, W, 1.3); g.arrow(23, 23, 23, 14, z, W, 1.3);
        },
        router: function (g, c) {
            var t = g.cyl(16, 16, 0, 17, 12, c);
            var z = 12, W = '#FFFFFF';
            g.arrow(4, 16, 12, 16, z, W, 1.7); g.arrow(28, 16, 20, 16, z, W, 1.7);
            g.arrow(16, 13, 16, 3, z, W, 1.7); g.arrow(16, 19, 16, 29, z, W, 1.7);
            return t;
        },
        firewall: function (g, c) {
            var w = 40, d = 12, h = 26;
            g.box(0, 0, 0, w, d, h, c);
            var mortar = c.light, rows = 5, bh = h / rows;
            for (var r = 1; r < rows; r++) {
                g.line([[0, d, r * bh], [w, d, r * bh], [w, 0, r * bh]], mortar, 0.9);
            }
            for (var rr = 0; rr < rows; rr++) {
                var off = rr % 2 ? 5 : 0;
                for (var x = off + 10; x < w; x += 10) { g.line([[x, d, rr * bh], [x, d, (rr + 1) * bh]], mortar, 0.9); }
                for (var y = (rr % 2 ? 6 : 3); y < d; y += 6) { g.line([[w, y, rr * bh], [w, y, (rr + 1) * bh]], mortar, 0.9); }
            }
            g.line([[0, 0, h], [w, 0, h]], 'rgba(255,255,255,.4)', 0.6);
        },
        lb: function (g, c) {
            g.box(0, 0, 0, 44, 28, 10, c);
            for (var i = 0; i < 6; i++) { g.frontRect(28, 5 + i * 5, 8 + i * 5, 3, 7, c.dark); }
            var z = 10, W = '#FFFFFF';
            g.line([[6, 14, z], [18, 14, z]], W, 1.7);
            g.arrow(18, 14, 36, 5, z, W, 1.5); g.arrow(18, 14, 38, 14, z, W, 1.5); g.arrow(18, 14, 36, 23, z, W, 1.5);
        },
        server: function (g, c) {
            g.box(0, 0, 0, 18, 30, 36, c);
            for (var i = 0; i < 5; i++) { g.frontRect(30, 3, 15, 22 - i * 4.2, 24.6 - i * 4.2, c.dark); g.frontRect(30, 12.5, 14, 22.7 - i * 4.2, 23.9 - i * 4.2, '#7CFC9A'); }
            g.frontRect(30, 3, 15, 29, 33, c.light);
            for (var s = 0; s < 6; s++) { g.line([[18, 4 + s * 4, 6], [18, 4 + s * 4, 32]], c.dark, 0.7, ' opacity=".6"'); }
        },
        hypervisor: function (g, c) {
            g.box(0, 0, 0, 44, 30, 16, c);
            for (var r = 0; r < 3; r++) { g.frontRect(30, 4, 30, 2.5 + r * 4.2, 5 + r * 4.2, c.dark); g.frontRect(30, 32, 34, 3 + r * 4.2, 4.6 + r * 4.2, '#7CFC9A'); }
            var z = 16, L = c.light;
            [[5, 5], [23, 5], [5, 17], [23, 17]].forEach(function (q) {
                g.poly([[q[0], q[1], z], [q[0] + 15, q[1], z], [q[0] + 15, q[1] + 9, z], [q[0], q[1] + 9, z]], L, ' opacity=".95"');
            });
        },
        storage: function (g, c) {
            g.cyl(14, 14, 0, 15, 8, c);
            g.cyl(14, 14, 10, 15, 8, c);
            g.cyl(14, 14, 20, 15, 8, c);
        },
        ap: function (g, c) {
            var body = { top: '#FAFAFA', front: '#CFD8DC', side: '#90A4AE' };
            var t = g.cyl(14, 14, 0, 16, 5, body);
            g.out.push('<ellipse cx="' + t.x.toFixed(2) + '" cy="' + t.y.toFixed(2) + '" rx="' + (t.rx * 0.32).toFixed(2) + '" ry="' + (t.ry * 0.32).toFixed(2) + '" fill="' + c.front + '"/>');
            var cx = t.x, cy = t.y - 4;
            [8, 14, 20].forEach(function (r, i) {
                g.out.push('<path d="M' + (cx - r * 0.8).toFixed(2) + ',' + (cy - r * 0.35).toFixed(2) + ' A' + r + ',' + r + ' 0 0 1 ' + (cx + r * 0.8).toFixed(2) + ',' + (cy - r * 0.35).toFixed(2) + '" fill="none" stroke="' + c.front + '" stroke-width="' + (2.6 - i * 0.3) + '" stroke-linecap="round"/>');
            });
            g.minY = Math.min(g.minY, cy - 22);
        },
        cloud: function (g, c) {
            g.out.push('<path d="M-14,10 h32 a9,9 0 0 0 1-17.9 a12,12 0 0 0-23-3.5 a9,9 0 0 0-10,21.4z" fill="' + c.top + '" stroke="' + c.side + '" stroke-width="1.4"/>' +
                '<path d="M-14,10 h32 a9,9 0 0 0 4.5-3.5 h-38 a9,9 0 0 0 1.5,3.5z" fill="' + c.front + '" opacity=".55"/>');
            g.minX = -24; g.maxX = 28; g.minY = -19; g.maxY = 11;
        },
        generic: function (g, c) {
            g.box(0, 0, 0, 30, 30, 18, c);
            g.frontRect(30, 4, 26, 6, 12, c.dark);
        }
    };
    // 3B stilde güvenlik/erişim türleri kendi renginde kutu (düz stilde her birinin glifi var)
    ['vpn', 'ipsec', 'sslvpn', 'mfa', 'auth', 'waf', 'proxy', 'pc'].forEach(function (k) {
        DRAW[k] = function (g, c) { g.box(0, 0, 0, 30, 30, 18, c); g.frontRect(30, 4, 26, 6, 12, c.dark); g.frontRect(30, 22, 25, 13.5, 15, '#7CFC9A'); };
    });

    // ---- düz (yuvarlak) simgeler: haritada küçük boyutta en okunaklı stil ----
    var FLAT = {
        switch: '#F2994A', l3switch: '#D9721C', router: '#3DB86B', firewall: '#EB5545', lb: '#8E6FDB',
        server: '#3AAFD3', hypervisor: '#EDB23A', storage: '#7A6CC9', ap: '#E9679A', cloud: '#FFFFFF', generic: '#97A6B9',
        vpn: '#21A08E', ipsec: '#16849A', sslvpn: '#3F86D9', mfa: '#5468D8', auth: '#62788F', waf: '#C0392B', proxy: '#7E8D2E', pc: '#6B7A8F'
    };
    var GL = 'fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
    var GT = 'fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
    var SHIELD = '<path d="M12 3 19 5.8v5.4c0 4.5-3 7.7-7 9.8-4-2.1-7-5.3-7-9.8V5.8z" ' + GL + '/>';
    var GLYPH = {
        vpn: SHIELD + '<rect x="9.2" y="11.2" width="5.6" height="4.4" rx="1" fill="#fff"/><path d="M10.4 11.2V9.9a1.6 1.6 0 0 1 3.2 0v1.3" ' + GT + '/>',
        ipsec: '<ellipse cx="6.2" cy="12" rx="2.6" ry="5.6" ' + GL + '/><path d="M6.2 6.4h11.6a2.6 5.6 0 0 1 0 11.2H6.2" ' + GL + '/><path d="M10 12h6.5M14.3 9.8l2.2 2.2-2.2 2.2" ' + GT + '/>',
        sslvpn: '<circle cx="10.5" cy="10.5" r="7" ' + GL + '/><path d="M3.5 10.5h14M10.5 3.5c-2.4 2.2-2.4 11.8 0 14M10.5 3.5c2.4 2.2 2.4 11.8 0 14" ' + GT + '/><rect x="14.6" y="15.2" width="6.8" height="5.4" rx="1.2" fill="#fff"/><path d="M16.1 15.2v-1.1a1.9 1.9 0 0 1 3.8 0v1.1" ' + GT + '/>',
        mfa: '<rect x="7" y="3" width="10" height="18" rx="2.2" ' + GL + '/><path d="M9.8 11.6l1.6 1.6 2.9-3.1M11 17.6h2" ' + GL + '/>',
        auth: '<circle cx="9" cy="8" r="3.2" ' + GL + '/><path d="M3.5 19.5c.4-3.4 2.6-5.4 5.5-5.4 1.2 0 2.2.3 3.1.9" ' + GL + '/><circle cx="16.4" cy="14.4" r="2.3" ' + GL + '/><path d="m18 16 3 3M19.6 17.6l-1.3 1.3" ' + GL + '/>',
        waf: SHIELD + '<path d="M8.4 9.6l1.3 5 2.3-3.8 2.3 3.8 1.3-5" ' + GT + '/>',
        proxy: '<rect x="9" y="7.5" width="6" height="9" rx="1.5" ' + GL + '/><path d="M2.5 12H9M15 12h6.5M18.6 9.1l2.9 2.9-2.9 2.9" ' + GL + '/>',
        pc: '<rect x="3.5" y="4.5" width="17" height="11" rx="1.6" ' + GL + '/><path d="M9 19.5h6M12 15.5v4" ' + GL + '/>',
        switch: '<path d="M4 8.5h13M14 5.5l3 3-3 3M20 15.5H7M10 12.5l-3 3 3 3" ' + GL + '/>',
        l3switch: '<path d="M4 7h12M13.5 4.5 16 7l-2.5 2.5M20 17H8M10.5 14.5 8 17l2.5 2.5M19 4v6M17 8l2 2 2-2" ' + GL + '/>',
        router: '<path d="M12 3v6M9.5 6.5 12 9l2.5-2.5M12 21v-6M9.5 17.5 12 15l2.5 2.5M3 12h6M6.5 9.5 9 12l-2.5 2.5M21 12h-6M17.5 9.5 15 12l2.5 2.5" ' + GL + '/>',
        firewall: '<path d="M12 21c-4 0-6.5-2.6-6.5-6.1 0-3.6 3-5.4 3.8-9.4 1.9 1.4 2.9 3.2 3 5 1-.9 1.6-2.1 1.7-3.4 2.4 2 4.5 4.8 4.5 7.9 0 3.5-2.5 6-6.5 6z" ' + GL + '/><path d="M12 21c-1.7 0-2.8-1.1-2.8-2.7 0-1.6 1.4-2.5 2.2-4.2 1.7 1.3 3.4 2.6 3.4 4.3 0 1.5-1.1 2.6-2.8 2.6z" fill="#fff" opacity=".9"/>',
        lb: '<path d="M3.5 12H9M9 12l8-6M9 12h8.5M9 12l8 6M15 4.5 17.5 6 16 8.5M15.5 10l2 2-2 2M16 15.5 17.5 18 15 19.5" ' + GL + '/>',
        server: '<rect x="5" y="4" width="14" height="6" rx="1.5" ' + GL + '/><rect x="5" y="14" width="14" height="6" rx="1.5" ' + GL + '/><path d="M8.5 7h.01M8.5 17h.01" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>',
        hypervisor: '<path d="m12 3.5 8.5 4.3-8.5 4.3-8.5-4.3z" ' + GL + '/><path d="m3.5 12 8.5 4.3 8.5-4.3M3.5 16.2l8.5 4.3 8.5-4.3" ' + GL + '/>',
        storage: '<ellipse cx="12" cy="6" rx="7" ry="2.6" ' + GL + '/><path d="M5 6v12c0 1.45 3.1 2.6 7 2.6s7-1.15 7-2.6V6M5 12c0 1.45 3.1 2.6 7 2.6s7-1.15 7-2.6" ' + GL + '/>',
        ap: '<path d="M8.6 13.4a4.8 4.8 0 0 1 6.8 0M5.6 10.4a9 9 0 0 1 12.8 0M2.8 7.5a13 13 0 0 1 18.4 0" ' + GL + '/><circle cx="12" cy="17.2" r="1.8" fill="#fff"/>',
        generic: '<rect x="5" y="5" width="14" height="14" rx="3" ' + GL + '/><circle cx="12" cy="12" r="2.2" fill="#fff"/>'
    };
    var CLOUD_GLYPH = '<path d="M7.2 18h9.6a4.1 4.1 0 0 0 .7-8.15A5.6 5.6 0 0 0 7 9.6 4.2 4.2 0 0 0 7.2 18z" ' + GL + '/>';
    var BADGE_BG = { cloud: '#78909C' };
    // Kart görünümündeki küçük rozet: renkli kare + beyaz çizgi simge (24 birim)
    function badgeBody(kind, size) {
        kind = FLAT[kind] ? kind : 'generic';
        var s = (size || 24) / 24, g = kind === 'cloud' ? CLOUD_GLYPH : GLYPH[kind];
        return '<g transform="scale(' + s + ')"><rect width="24" height="24" rx="6" fill="' + (BADGE_BG[kind] || FLAT[kind]) + '"/>' +
            '<g transform="translate(3 3) scale(.75)">' + g + '</g></g>';
    }
    function badge(kind, size) {
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (size || 24) + ' ' + (size || 24) + '" width="' + (size || 24) + '" height="' + (size || 24) + '" aria-hidden="true">' + badgeBody(kind, size) + '</svg>';
    }
    function flat(kind, status, size) {
        kind = FLAT[kind] ? kind : 'generic';
        var ext = status === 'external', body;
        if (kind === 'cloud') {
            body = '<path d="M14 46h36a10 10 0 0 0 1.5-19.9A14 14 0 0 0 24.6 22 11 11 0 0 0 14 46z" fill="' + (ext ? '#F4F6F9' : '#FFFFFF') + '" stroke="' + (ext ? '#B5BFCC' : '#8A9AAE') + '" stroke-width="2.4" stroke-linejoin="round"/>';
        } else {
            var col = ext ? gray(FLAT[kind]) : FLAT[kind];
            body = '<circle cx="32" cy="32" r="29" fill="' + col + '" opacity=".22"/>' +
                '<circle cx="32" cy="32" r="23.5" fill="' + col + '"/>' +
                '<circle cx="32" cy="32" r="23.5" fill="url(#ptf)" />' +
                '<g transform="translate(18.5 18.5) scale(1.125)">' + GLYPH[kind] + '</g>';
        }
        if (BADGE[status]) {
            body += '<circle cx="52" cy="12" r="8" fill="' + BADGE[status] + '" stroke="#fff" stroke-width="2.4"/>';
            body += status === 'maintenance' ? '<path d="M48.5 12h7" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>'
                : '<path d="M52 7.8v5.2" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle cx="52" cy="16" r="1.35" fill="#fff"/>';
        }
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="' + (size || 64) + '" height="' + (size || 64) + '">' +
            '<defs><linearGradient id="ptf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".08"/></linearGradient></defs>' + body + '</svg>';
    }
    var STYLE = 'flat';

    var cache = {}, uid = 0;

    function build(kind, status, size) {
        kind = DRAW[kind] ? kind : 'generic';
        var base = BASE[kind], ext = status === 'external';
        var c = shades(ext ? gray(base) : base);
        if (kind === 'cloud') { c = { top: ext ? '#F1F3F5' : '#ECF2F7', front: ext ? '#CDD3DA' : '#B7C9D9', side: ext ? '#9AA5B1' : '#7E98B0', light: '#fff', dark: '#555' }; }
        var g = new Ctx();
        DRAW[kind](g, c);
        var pad = 3, vw = 64, bw = g.maxX - g.minX, bh = g.maxY - g.minY;
        var sc = Math.min((vw - 2 * pad) / bw, (vw - 2 * pad - 4) / bh);
        var tx = (vw - bw * sc) / 2 - g.minX * sc, ty = (vw - bh * sc) / 2 - g.minY * sc + 2;
        var id = 'pti' + (++uid);
        var body = '<defs><radialGradient id="' + id + '" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>' +
            '<ellipse cx="32" cy="' + (vw - 4) + '" rx="' + (bw * sc * 0.46).toFixed(1) + '" ry="3.2" fill="url(#' + id + ')"/>' +
            '<g transform="translate(' + tx.toFixed(2) + ',' + ty.toFixed(2) + ') scale(' + sc.toFixed(4) + ')">' + g.out.join('') + '</g>';
        if (BADGE[status]) {
            body += '<circle cx="54" cy="10" r="8" fill="' + BADGE[status] + '" stroke="#fff" stroke-width="2.4"/>';
            body += status === 'maintenance' ? '<path d="M50.5 10h7" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>'
                : '<path d="M54 5.8v5.2" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle cx="54" cy="14" r="1.35" fill="#fff"/>';
        }
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="' + (size || 64) + '" height="' + (size || 64) + '">' + body + '</svg>';
    }

    // Geriye uyum: ikinci argüman renk ("#...") olarak verilirse rozetsiz çizilir
    function svg(kind, status, size) {
        if (typeof status === 'string' && status.charAt(0) === '#') { status = null; }
        return STYLE === 'iso' ? build(kind, status, size) : flat(kind, status, size);
    }
    function uri(kind, status) {
        if (typeof status === 'string' && status.charAt(0) === '#') { status = null; }
        var k = STYLE + '|' + kind + '|' + status;
        if (!cache[k]) { cache[k] = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg(kind, status, 128)); }
        return cache[k];
    }

    window.PharusIcons = {
        svg: svg, uri: uri, badge: badge, badgeBody: badgeBody, labels: LABELS, kinds: KINDS, colors: FLAT,
        setStyle: function (s) { STYLE = s === 'iso' ? 'iso' : 'flat'; }, style: function () { return STYLE; }
    };
})();
