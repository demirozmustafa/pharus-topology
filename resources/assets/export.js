/* Pharus Topology – Visio (.vsdx) ve draw.io (.drawio) dışa aktarma.
 * Ekranda görünen (filtrelenmiş) topoloji, ekrandaki yerleşimiyle düzenlenebilir bir çizime dönüştürülür. */
(function () {
    'use strict';

    var PX_PER_IN = 96;
    var STATE_COLOR = { up: '#3E9B4F', warning: '#E0962A', critical: '#D9433F', degraded: '#E0962A', down: '#D9433F' };
    var NODE_RING = { up: '#3B5F86', warning: '#E0962A', critical: '#D9433F', down: '#D9433F', maintenance: '#3BA3E0', external: '#9AA8BF' };

    function xml(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c];
        });
    }
    function f(n) { return (Math.round(n * 10000) / 10000).toString(); }
    function hexToRgb(h) {
        var n = parseInt(h.slice(1), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    // Simgeyi beyaz zeminli PNG'ye çevir (Visio/draw.io sayfasında okunaklı; bazı Visio sürümleri ve LibreOffice saydamlığı koyu gösterir)
    function iconPng(kind, status, external) {
        return new Promise(function (resolve) {
            var size = 128, c = document.createElement('canvas');
            c.width = c.height = size;
            var g = c.getContext('2d');
            g.fillStyle = '#FFFFFF';
            g.fillRect(0, 0, size, size);
            var img = new Image();
            img.onload = function () {
                g.drawImage(img, 0, 0, size, size);
                c.toBlob(function (b) { resolve(b); }, 'image/png');
            };
            img.onerror = function () { c.toBlob(function (b) { resolve(b); }, 'image/png'); };
            var st = external ? 'external' : (status === 'up' || status === 'manual' ? null : status);
            img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(window.PharusIcons.svg(kind, st, size));
        });
    }
    function blobToBase64(b) {
        return new Promise(function (res) {
            var fr = new FileReader();
            fr.onload = function () { res(String(fr.result).split(',')[1]); };
            fr.readAsDataURL(b);
        });
    }

    // ---------- Model: ekrandaki görünüm ----------
    function model(cy, data, title) {
        var byId = {};
        data.nodes.forEach(function (n) { byId[n.id] = n; });
        var edgesById = {};
        data.edges.forEach(function (e) { edgesById[e.id] = e; });
        var nodes = cy.nodes(':childless').not('.zone, .note, .handle, .ghost').map(function (el) {
            var n = byId[el.id()] || { name: el.data('name') || el.data('label') || '', ip: el.data('ip') || '', kind: el.data('kind'), status: el.data('status') || 'manual', external: false }, p = el.position();
            return { id: el.id(), name: n.name, ip: n.ip && n.ip !== n.name ? n.ip : '', kind: n.kind || 'generic', status: n.status, external: n.external,
                x: p.x, y: p.y, os: [n.os, n.version].filter(Boolean).join(' '), hardware: n.hardware, location: n.location, layer: n.layer };
        });
        var groups = cy.nodes('.site, .zone, .note').map(function (el) {
            var bb = el.boundingBox({ includeLabels: false });
            return { id: el.id(), name: el.data('label'), x: bb.x1, y: bb.y1, w: bb.w, h: bb.h, note: el.hasClass('note') };
        });
        var edges = cy.edges().not('.ghost').map(function (el) {
            var e = edgesById[el.id()] || { state: 'up', media: el.data('media'), manual: true, members: [], count: 1 };
            if (e.manual && el.data('style') && el.data('style') !== 'solid') { e.oob = el.data('style') === 'dotted'; e.l3 = el.data('style') === 'dashed'; }
            var dashed = e.state === 'down' || e.state === 'degraded' || e.oob || e.external || e.l3 || e.media === 'virtual' || e.media === 'wireless';
            var color = STATE_COLOR[e.state] || '#3E9B4F';
            if (e.state === 'up') { color = e.oob || e.external || e.l3 ? '#8796AD' : '#5B6B80'; }
            var m = (e.members || [])[0] || {};
            var label = el.data('label') || '';
            var ports = e.count > 1 ? '' : (m.local_port ? m.local_port + ' ↔ ' + m.remote_port : '');
            if (m.xcvr && e.count === 1) { ports += (ports ? '\n' : '') + m.xcvr; }
            return { id: el.id(), source: el.source().id(), target: el.target().id(), label: label, ports: ports, color: color,
                dashed: dashed, dotted: !!e.oob, width: Math.max(1, Math.min(4, (el.data('w') || 2) * 0.75)), state: e.state };
        });
        var bb = cy.elements().boundingBox({ includeLabels: true });
        return { title: title, nodes: nodes, edges: edges, groups: groups, bb: bb };
    }

    // ---------- draw.io ----------
    function drawio(cy, data, title) {
        var md = model(cy, data, title);
        var NODE = 56, ox = -md.bb.x1 + 40, oy = -md.bb.y1 + 40;
        var kinds = {};
        md.nodes.forEach(function (n) { kinds[n.kind + '|' + n.status + '|' + (n.external ? 1 : 0)] = n; });
        var keys = Object.keys(kinds);
        return Promise.all(keys.map(function (k) {
            var n = kinds[k];
            return iconPng(n.kind, n.status, n.external).then(blobToBase64);
        })).then(function (b64s) {
            var img = {};
            keys.forEach(function (k, i) { img[k] = b64s[i]; });
            var cells = ['<mxCell id="0"/>', '<mxCell id="1" parent="0"/>'];
            md.groups.forEach(function (g, i) {
                cells.push('<mxCell id="grp' + i + '" value="' + xml(g.name) + '" style="' + (g.note ? 'rounded=1;arcSize=8;whiteSpace=wrap;html=1;fillColor=#FFF6CC;strokeColor=#E9D47A;fontColor=#5B4A00;fontSize=12;' : 'rounded=1;arcSize=3;whiteSpace=wrap;html=1;dashed=1;fillColor=#F4F8FC;strokeColor=#9AB0C8;verticalAlign=top;fontStyle=1;fontColor=#1F5E8C;fontSize=13;spacingTop=6;') + '" vertex="1" parent="1">' +
                    '<mxGeometry x="' + f(g.x + ox) + '" y="' + f(g.y + oy) + '" width="' + f(g.w) + '" height="' + f(g.h) + '" as="geometry"/></mxCell>');
            });
            var cid = {};
            md.nodes.forEach(function (n, i) {
                var id = 'n' + i;
                cid[n.id] = id;
                var k = n.kind + '|' + n.status + '|' + (n.external ? 1 : 0);
                var label = xml(xml(n.name) + (n.ip ? '<br><span style="color:#5E6B82;font-size:10px">' + xml(n.ip) + '</span>' : ''));
                cells.push('<UserObject id="' + id + '" label="' + label + '" ip="' + xml(n.ip) + '" os="' + xml(n.os) + '" donanim="' + xml(n.hardware) + '" lokasyon="' + xml(n.location) + '" katman="' + xml(n.layer) + '">' +
                    '<mxCell style="shape=image;html=1;imageAspect=0;aspect=fixed;image=data:image/png,' + img[k] + ';verticalLabelPosition=bottom;verticalAlign=top;labelBackgroundColor=#FFFFFF;fontSize=11;fontStyle=1;" vertex="1" parent="1">' +
                    '<mxGeometry x="' + f(n.x - NODE / 2 + ox) + '" y="' + f(n.y - NODE / 2 + oy) + '" width="' + NODE + '" height="' + NODE + '" as="geometry"/></mxCell></UserObject>');
            });
            md.edges.forEach(function (e, i) {
                if (!cid[e.source] || !cid[e.target]) { return; }
                var style = 'endArrow=none;html=1;rounded=0;strokeColor=' + e.color + ';strokeWidth=' + f(e.width) + ';fontSize=10;fontFamily=Courier New;labelBackgroundColor=#FFFFFF;' +
                    (e.dashed ? 'dashed=1;' + (e.dotted ? 'dashPattern=1 4;' : '') : '');
                var val = xml([e.label].concat(String(e.ports || '').split('\n')).filter(Boolean).map(xml).join('<br>'));
                cells.push('<mxCell id="e' + i + '" value="' + val + '" style="' + style + '" edge="1" parent="1" source="' + cid[e.source] + '" target="' + cid[e.target] + '">' +
                    '<mxGeometry relative="1" as="geometry"/></mxCell>');
            });
            var w = Math.ceil(md.bb.w + 80), h = Math.ceil(md.bb.h + 80);
            return '<?xml version="1.0" encoding="UTF-8"?>\n<mxfile host="PharusTopology"><diagram id="topoloji" name="' + xml(title) + '">' +
                '<mxGraphModel dx="' + w + '" dy="' + h + '" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="' + w + '" pageHeight="' + h + '" math="0" shadow="0">' +
                '<root>' + cells.join('') + '</root></mxGraphModel></diagram></mxfile>';
        });
    }

    // ---------- Visio (.vsdx) ----------
    var NS = 'http://schemas.microsoft.com/office/visio/2012/main';
    var RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    function cell(n, v, u) { return '<Cell N="' + n + '" V="' + v + '"' + (u ? ' U="' + u + '"' : '') + '/>'; }
    function color(h) { return h; }

    function vsdx(cy, data, title) {
        if (!window.JSZip) { return Promise.reject(new Error('JSZip yüklenemedi')); }
        var md = model(cy, data, title);
        var M = 0.5; // kenar boşluğu (inç)
        var pw = md.bb.w / PX_PER_IN + 2 * M, ph = md.bb.h / PX_PER_IN + 2 * M;
        var X = function (px) { return (px - md.bb.x1) / PX_PER_IN + M; };
        var Y = function (px) { return ph - ((px - md.bb.y1) / PX_PER_IN + M); };
        var NODE = 56 / PX_PER_IN;

        var kinds = {};
        md.nodes.forEach(function (n) { kinds[n.kind + '|' + n.status + '|' + (n.external ? 1 : 0)] = n; });
        var keys = Object.keys(kinds);

        return Promise.all(keys.map(function (k) { var n = kinds[k]; return iconPng(n.kind, n.status, n.external); })).then(function (blobs) {
            var zip = new window.JSZip();
            var relOf = {}, pageRels = [];
            keys.forEach(function (k, i) {
                relOf[k] = 'rId' + (i + 1);
                zip.file('visio/media/image' + (i + 1) + '.png', blobs[i]);
                pageRels.push('<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image' + (i + 1) + '.png"/>');
            });

            var shapes = [], connects = [], id = 1, sid = {};
            // Grup kutuları (en arkada)
            md.groups.forEach(function (g) {
                var w = g.w / PX_PER_IN, h = g.h / PX_PER_IN;
                shapes.push('<Shape ID="' + id + '" NameU="Grup.' + id + '" Name="' + xml(g.name) + '" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">' +
                    cell('PinX', f(X(g.x) + w / 2), 'IN') + cell('PinY', f(Y(g.y) - h / 2), 'IN') + cell('Width', f(w), 'IN') + cell('Height', f(h), 'IN') +
                    cell('LocPinX', f(w / 2), 'IN') + cell('LocPinY', f(h / 2), 'IN') + cell('Angle', '0', 'DEG') +
                    cell('FillForegnd', g.note ? '#FFF6CC' : '#F4F8FC') + cell('FillPattern', '1') + cell('LineColor', g.note ? '#E9D47A' : '#9AB0C8') + cell('LinePattern', g.note ? '1' : '2') + cell('LineWeight', '0.0139', 'PT') +
                    cell('Rounding', '0.08', 'IN') + cell('VerticalAlign', g.note ? '1' : '0') + cell('TxtPinX', f(w / 2), 'IN') + cell('TxtPinY', f(g.note ? h / 2 : h - 0.15), 'IN') +
                    cell('TxtWidth', f(w), 'IN') + cell('TxtHeight', f(g.note ? h : 0.3), 'IN') + cell('TxtLocPinX', f(w / 2), 'IN') + cell('TxtLocPinY', f(g.note ? h / 2 : 0.15), 'IN') +
                    '<Section N="Character"><Row IX="0">' + cell('Color', g.note ? '#5B4A00' : '#1F5E8C') + cell('Size', '0.1528', 'PT') + cell('Style', g.note ? '0' : '1') + '</Row></Section>' +
                    '<Section N="Geometry" IX="0">' + cell('NoFill', '0') + cell('NoLine', '0') +
                    '<Row T="MoveTo" IX="1">' + cell('X', '0') + cell('Y', '0') + '</Row><Row T="LineTo" IX="2">' + cell('X', f(w)) + cell('Y', '0') + '</Row>' +
                    '<Row T="LineTo" IX="3">' + cell('X', f(w)) + cell('Y', f(h)) + '</Row><Row T="LineTo" IX="4">' + cell('X', '0') + cell('Y', f(h)) + '</Row>' +
                    '<Row T="LineTo" IX="5">' + cell('X', '0') + cell('Y', '0') + '</Row></Section>' +
                    '<Text>' + xml(g.name) + '</Text></Shape>');
                id++;
            });
            // Cihazlar (simge + ad/IP + cihaz verisi)
            md.nodes.forEach(function (n) {
                var k = n.kind + '|' + n.status + '|' + (n.external ? 1 : 0);
                sid[n.id] = id;
                var props = [['IP', n.ip], ['OS', n.os], ['Donanim', n.hardware], ['Lokasyon', n.location], ['Katman', n.layer], ['Durum', n.status]];
                shapes.push('<Shape ID="' + id + '" NameU="Cihaz.' + id + '" Name="' + xml(n.name) + '" Type="Foreign" LineStyle="0" FillStyle="0" TextStyle="0">' +
                    cell('PinX', f(X(n.x)), 'IN') + cell('PinY', f(Y(n.y)), 'IN') + cell('Width', f(NODE), 'IN') + cell('Height', f(NODE), 'IN') +
                    cell('LocPinX', f(NODE / 2), 'IN') + cell('LocPinY', f(NODE / 2), 'IN') + cell('Angle', '0', 'DEG') +
                    cell('ImgOffsetX', '0', 'IN') + cell('ImgOffsetY', '0', 'IN') + cell('ImgWidth', f(NODE), 'IN') + cell('ImgHeight', f(NODE), 'IN') +
                    cell('LinePattern', '0') + cell('LineColor', '#FFFFFF') + cell('LineWeight', '0', 'PT') + cell('FillPattern', '0') +
                    cell('TxtPinX', f(NODE / 2), 'IN') + cell('TxtPinY', '-0.04', 'IN') + cell('TxtWidth', '1.9', 'IN') + cell('TxtHeight', '0.34', 'IN') +
                    cell('TxtLocPinX', '0.95', 'IN') + cell('TxtLocPinY', '0.34', 'IN') + cell('VerticalAlign', '0') +
                    '<Section N="Character"><Row IX="0">' + cell('Color', '#16263A') + cell('Size', '0.1111', 'PT') + cell('Style', '1') + '</Row>' +
                    '<Row IX="1">' + cell('Color', '#5E6B82') + cell('Size', '0.0972', 'PT') + cell('Style', '0') + '</Row></Section>' +
                    '<Section N="Property">' + props.map(function (p, i) {
                        return '<Row N="' + p[0] + '">' + cell('Label', xml(p[0])) + '<Cell N="Value" V="' + xml(p[1] || '') + '" U="STR"/>' + cell('Type', '0') + '</Row>';
                    }).join('') + '</Section>' +
                    '<Text><cp IX="0"/>' + xml(n.name) + (n.ip ? '\n<cp IX="1"/>' + xml(n.ip) : '') + '</Text>' +
                    '<ForeignData ForeignType="Bitmap" CompressionType="PNG"><Rel r:id="' + relOf[k] + '"/></ForeignData></Shape>');
                id++;
            });
            // Bağlantılar (1D şekil; uçları cihazlara yapışık, Visio'da cihaz taşınınca takip eder)
            md.edges.forEach(function (e) {
                if (!sid[e.source] || !sid[e.target]) { return; }
                var s = md.nodes.filter(function (n) { return n.id === e.source; })[0], t = md.nodes.filter(function (n) { return n.id === e.target; })[0];
                var bx = X(s.x), by = Y(s.y), ex = X(t.x), ey = Y(t.y);
                var dx = ex - bx, dy = ey - by, len = Math.max(0.01, Math.sqrt(dx * dx + dy * dy)), ang = Math.atan2(dy, dx);
                var label = [e.label, e.ports].filter(Boolean).join('\n');
                shapes.push('<Shape ID="' + id + '" NameU="Baglanti.' + id + '" Name="Bağlantı" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">' +
                    cell('PinX', f((bx + ex) / 2), 'IN') + cell('PinY', f((by + ey) / 2), 'IN') + cell('Width', f(len), 'IN') + cell('Height', '0', 'IN') +
                    cell('LocPinX', f(len / 2), 'IN') + cell('LocPinY', '0', 'IN') + cell('Angle', f(ang), 'RAD') +
                    cell('BeginX', f(bx), 'IN') + cell('BeginY', f(by), 'IN') + cell('EndX', f(ex), 'IN') + cell('EndY', f(ey), 'IN') +
                    cell('ObjType', '2') + cell('LineColor', color(e.color)) + cell('LineWeight', f(e.width / 72), 'PT') +
                    cell('LinePattern', e.dashed ? (e.dotted ? '3' : '2') : '1') + cell('BeginArrow', '0') + cell('EndArrow', '0') +
                    cell('TxtPinX', f(len / 2), 'IN') + cell('TxtPinY', '0', 'IN') + cell('TxtWidth', '1.6', 'IN') + cell('TxtHeight', '0.3', 'IN') +
                    cell('TxtLocPinX', '0.8', 'IN') + cell('TxtLocPinY', '0.15', 'IN') + cell('TxtAngle', f(-ang), 'RAD') + cell('TextBkgnd', '#FFFFFF') +
                    '<Section N="Character"><Row IX="0">' + cell('Color', '#33475B') + cell('Size', '0.0972', 'PT') + cell('Font', '0') + '</Row></Section>' +
                    '<Section N="Geometry" IX="0">' + cell('NoFill', '1') + cell('NoLine', '0') +
                    '<Row T="MoveTo" IX="1">' + cell('X', '0') + cell('Y', '0') + '</Row><Row T="LineTo" IX="2">' + cell('X', f(len)) + cell('Y', '0') + '</Row></Section>' +
                    (label ? '<Text>' + xml(label) + '</Text>' : '') + '</Shape>');
                connects.push('<Connect FromSheet="' + id + '" FromCell="BeginX" FromPart="9" ToSheet="' + sid[e.source] + '" ToCell="PinX" ToPart="3"/>');
                connects.push('<Connect FromSheet="' + id + '" FromCell="EndX" FromPart="12" ToSheet="' + sid[e.target] + '" ToCell="PinX" ToPart="3"/>');
                id++;
            });

            var stamp = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
            zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
                '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
                '<Default Extension="png" ContentType="image/png"/>' +
                '<Override PartName="/visio/document.xml" ContentType="application/vnd.ms-visio.drawing.main+xml"/>' +
                '<Override PartName="/visio/pages/pages.xml" ContentType="application/vnd.ms-visio.pages+xml"/>' +
                '<Override PartName="/visio/pages/page1.xml" ContentType="application/vnd.ms-visio.page+xml"/>' +
                '<Override PartName="/visio/windows.xml" ContentType="application/vnd.ms-visio.windows+xml"/>' +
                '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
                '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>');
            zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
                '<Relationship Id="rId1" Type="http://schemas.microsoft.com/visio/2010/relationships/document" Target="visio/document.xml"/>' +
                '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
                '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>');
            zip.file('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
                '<dc:title>' + xml(title) + '</dc:title><dc:creator>Pharus Topology</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + stamp + '</dcterms:created></cp:coreProperties>');
            zip.file('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Pharus Topology</Application></Properties>');
            zip.file('visio/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
                '<Relationship Id="rId1" Type="http://schemas.microsoft.com/visio/2010/relationships/pages" Target="pages/pages.xml"/>' +
                '<Relationship Id="rId2" Type="http://schemas.microsoft.com/visio/2010/relationships/windows" Target="windows.xml"/></Relationships>');
            zip.file('visio/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<VisioDocument xmlns="' + NS + '" xmlns:r="' + RNS + '" xml:space="preserve">' +
                '<DocumentSettings TopPage="0" DefaultTextStyle="0" DefaultLineStyle="0" DefaultFillStyle="0" DefaultGuideStyle="0">' + cell('GlueSettings', '9') + cell('SnapSettings', '65847') + '</DocumentSettings>' +
                '<Colors><ColorEntry IX="0" RGB="#000000"/><ColorEntry IX="1" RGB="#FFFFFF"/></Colors>' +
                '<FaceNames><FaceName NameU="Calibri" UnicodeRanges="-536859905 -1073732485 9 0" CharSets="536871423 0" Panose="2 15 5 2 2 2 4 3 2 4" Flags="325"/></FaceNames>' +
                '<StyleSheets><StyleSheet ID="0" NameU="No Style" Name="No Style">' +
                cell('EnableLineProps', '1') + cell('EnableFillProps', '1') + cell('EnableTextProps', '1') +
                cell('LineWeight', '0.01041666666666667', 'PT') + cell('LineColor', '#000000') + cell('LinePattern', '1') + cell('Rounding', '0') +
                cell('BeginArrow', '0') + cell('EndArrow', '0') + cell('LineCap', '0') +
                cell('FillForegnd', '#FFFFFF') + cell('FillBkgnd', '#000000') + cell('FillPattern', '1') +
                cell('LeftMargin', '0.05555555555555555', 'PT') + cell('RightMargin', '0.05555555555555555', 'PT') + cell('TopMargin', '0.05555555555555555', 'PT') +
                cell('BottomMargin', '0.05555555555555555', 'PT') + cell('VerticalAlign', '1') + cell('TextBkgnd', '0') +
                '<Section N="Character"><Row IX="0">' + cell('Font', '0') + cell('Color', '#000000') + cell('Style', '0') + cell('Size', '0.1666666666666667', 'PT') + '</Row></Section>' +
                '<Section N="Paragraph"><Row IX="0">' + cell('HorzAlign', '1') + '</Row></Section>' +
                '</StyleSheet></StyleSheets></VisioDocument>');
            zip.file('visio/windows.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Windows ClientWidth="1600" ClientHeight="900" xmlns="' + NS + '" xmlns:r="' + RNS + '" xml:space="preserve">' +
                '<Window ID="0" WindowType="Drawing" WindowState="1073741824" WindowLeft="-8" WindowTop="-31" WindowWidth="1616" WindowHeight="939" ContainerType="Page" Page="0" ViewScale="-1" ViewCenterX="' + f(pw / 2) + '" ViewCenterY="' + f(ph / 2) + '">' +
                '<ShowRulers>1</ShowRulers><ShowGrid>0</ShowGrid><ShowPageBreaks>0</ShowPageBreaks><ShowGuides>1</ShowGuides><ShowConnectionPoints>1</ShowConnectionPoints><GlueSettings>9</GlueSettings><SnapSettings>65847</SnapSettings></Window></Windows>');
            zip.file('visio/pages/_rels/pages.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
                '<Relationship Id="rId1" Type="http://schemas.microsoft.com/visio/2010/relationships/page" Target="page1.xml"/></Relationships>');
            zip.file('visio/pages/pages.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Pages xmlns="' + NS + '" xmlns:r="' + RNS + '" xml:space="preserve">' +
                '<Page ID="0" NameU="Topoloji" Name="' + xml(title.slice(0, 30)) + '" ViewScale="-1" ViewCenterX="' + f(pw / 2) + '" ViewCenterY="' + f(ph / 2) + '"><PageSheet LineStyle="0" FillStyle="0" TextStyle="0">' +
                cell('PageWidth', f(pw), 'IN') + cell('PageHeight', f(ph), 'IN') + cell('ShdwOffsetX', '0.125', 'IN') + cell('ShdwOffsetY', '-0.125', 'IN') +
                cell('PageScale', '1', 'IN') + cell('DrawingScale', '1', 'IN') + cell('DrawingSizeType', '0') + cell('DrawingScaleType', '0') + cell('InhibitSnap', '0') +
                cell('PageLockReplace', '0', 'BOOL') + cell('PageLockDuplicate', '0', 'BOOL') + cell('UIVisibility', '0') + cell('ShdwType', '0') + cell('ShdwObliqueAngle', '0') +
                cell('ShdwScaleFactor', '1') + cell('DrawingResizeType', '1') + cell('PageShapeSplit', '1') +
                '</PageSheet><Rel r:id="rId1"/></Page></Pages>');
            zip.file('visio/pages/_rels/page1.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + pageRels.join('') + '</Relationships>');
            zip.file('visio/pages/page1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<PageContents xmlns="' + NS + '" xmlns:r="' + RNS + '" xml:space="preserve">' +
                '<Shapes>' + shapes.join('') + '</Shapes>' + (connects.length ? '<Connects>' + connects.join('') + '</Connects>' : '') + '</PageContents>');
            return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.ms-visio.drawing', compression: 'DEFLATE' });
        });
    }

    window.PharusExport = { vsdx: vsdx, drawio: drawio, model: model };
})();
