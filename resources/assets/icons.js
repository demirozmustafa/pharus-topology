/* Pharus Topology – ağ cihazı simgeleri (özgün, 24×24 çizgi simgeler) */
(function () {
    'use strict';
    var A = 'fill="none" stroke="C" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
    var P = {
        // Switch: gövde + karşılıklı oklar
        switch: '<rect x="2" y="7" width="20" height="10" rx="2" ' + A + '/>' +
            '<path d="M6 10.5h11M15 9l2 1.5-2 1.5M18 13.5H7M9 12l-2 1.5 2 1.5" ' + A + '/>',
        // Core / L3 switch: iki katlı gövde
        l3switch: '<rect x="2" y="4" width="20" height="7" rx="1.8" ' + A + '/><rect x="2" y="13" width="20" height="7" rx="1.8" ' + A + '/>' +
            '<path d="M6 7.5h11M15 6.3l2 1.2-2 1.2M18 16.5H7M9 15.3l-2 1.2 2 1.2" ' + A + '/>',
        // Router: daire + dört yönlü oklar
        router: '<circle cx="12" cy="12" r="9.2" ' + A + '/>' +
            '<path d="M13.6 10.4l3.6-3.6M14.6 6.8h2.6v2.6M10.4 13.6l-3.6 3.6M9.4 17.2H6.8v-2.6M6.8 6.8l3.4 3.4M10.2 7.8v2.4H7.8M17.2 17.2l-3.4-3.4M13.8 16.2v-2.4h2.4" ' + A + '/>',
        // Firewall: tuğla duvar
        firewall: '<rect x="3" y="5" width="18" height="14" rx="1.5" ' + A + '/>' +
            '<path d="M3 9.7h18M3 14.3h18M9 5v4.7M15 5v4.7M6 9.7v4.6M12 9.7v4.6M18 9.7v4.6M9 14.3V19M15 14.3V19" ' + A + '/>',
        // Load balancer: bir giriş, üç çıkış
        lb: '<rect x="2" y="4" width="20" height="16" rx="2" ' + A + '/>' +
            '<path d="M5 12h5M10 12l7-4.5M10 12h7M10 12l7 4.5" ' + A + '/><circle cx="10" cy="12" r="1.3" fill="C"/>',
        // Sunucu: kule
        server: '<rect x="6" y="2.5" width="12" height="19" rx="1.6" ' + A + '/>' +
            '<path d="M9 6.5h6M9 9.5h6" ' + A + '/><circle cx="12" cy="17" r="1.2" fill="C"/>',
        // Hypervisor: içinde sanal makineler
        hypervisor: '<rect x="3" y="3" width="18" height="18" rx="2.2" ' + A + '/>' +
            '<rect x="6.2" y="6.2" width="4.8" height="4.8" rx=".8" ' + A + '/><rect x="13" y="6.2" width="4.8" height="4.8" rx=".8" ' + A + '/>' +
            '<rect x="6.2" y="13" width="4.8" height="4.8" rx=".8" ' + A + '/><rect x="13" y="13" width="4.8" height="4.8" rx=".8" ' + A + '/>',
        // Depolama: silindir
        storage: '<ellipse cx="12" cy="6" rx="7" ry="2.6" ' + A + '/>' +
            '<path d="M5 6v12c0 1.45 3.1 2.6 7 2.6s7-1.15 7-2.6V6M5 12c0 1.45 3.1 2.6 7 2.6s7-1.15 7-2.6" ' + A + '/>',
        // Kablosuz erişim noktası
        ap: '<path d="M8.6 13.6a4.8 4.8 0 0 1 6.8 0M5.6 10.6a9 9 0 0 1 12.8 0M2.8 7.7a13 13 0 0 1 18.4 0" ' + A + '/><circle cx="12" cy="17.2" r="1.6" fill="C"/>',
        // ISP / dış ağ: bulut
        cloud: '<path d="M7 18.5h10.2a4.2 4.2 0 0 0 .6-8.36A6.2 6.2 0 0 0 5.9 9.4 4.6 4.6 0 0 0 7 18.5z" ' + A + '/>',
        generic: '<rect x="4" y="4" width="16" height="16" rx="3" ' + A + '/><circle cx="12" cy="12" r="2.2" ' + A + '/>'
    };
    var LABELS = {
        switch: 'Switch', l3switch: 'Core / L3 switch', router: 'Router', firewall: 'Firewall', lb: 'Load balancer',
        server: 'Sunucu', hypervisor: 'Hypervisor', storage: 'Depolama', ap: 'Kablosuz AP', cloud: 'ISP / dış ağ', generic: 'Diğer'
    };
    var cache = {};

    function svg(kind, color, size) {
        var body = (P[kind] || P.generic).replace(/"C"/g, '"' + (color || '#D6E6F5') + '"');
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="' + (size || 24) + '" height="' + (size || 24) + '">' + body + '</svg>';
    }
    function uri(kind, color) {
        var k = kind + '|' + color;
        if (!cache[k]) { cache[k] = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg(kind, color, 48)); }
        return cache[k];
    }

    window.PharusIcons = { svg: svg, uri: uri, labels: LABELS, kinds: Object.keys(P) };
})();
