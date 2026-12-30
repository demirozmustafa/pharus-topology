<div class="row">
    <div class="col-md-12">
        <section class="ptn-card" data-theme="dark" data-ptn-card>
            <div class="ptn-h">
                <h2>Komşular</h2>
                <span class="ptn-sub" data-ptn-sub>{{ $device->displayName() ?: $device->hostname }} · LLDP / CDP</span>
                <span class="ptn-spacer"></span>
                <a href="{{ route('pharus-topology.page', ['device' => $device->device_id]) }}">Topolojide aç →</a>
            </div>
            <div class="ptn" data-ptn data-name="{{ $device->displayName() ?: $device->hostname }}" data-url="{{ route('pharus-topology.neighbors', ['device' => $device->device_id]) }}">
                <div class="ptn-map" data-ptn-map role="img" aria-label="{{ $device->displayName() ?: $device->hostname }} komşuluk haritası"></div>
                <div class="ptn-table">
                    <table>
                        <thead><tr><th>Yerel port</th><th>Komşu</th><th>Uzak port</th><th class="ptn-u">Doluluk</th></tr></thead>
                        <tbody data-ptn-rows><tr><td colspan="4" class="ptn-muted">Yükleniyor…</td></tr></tbody>
                    </table>
                </div>
            </div>
        </section>
    </div>
</div>
<style>
    .ptn-card { --c-bg: #0E1626; --c-map: #0B1220; --c-grid: #1A2538; --c-line: #1F2A3D; --c-row: #1A2538; --c-text: #E6EDF7; --c-text2: #A7B3C7; --c-muted: #8A97AD; --c-dim: #5E6B82; --c-link: #5DB6EA;
        --c-ok: #4FAF5A; --c-warn: #F2A93B; --c-crit: #F0524F; --c-crit-text: #FFB4B2; --c-bar: #1A2538;
        background: var(--c-bg); color: var(--c-text); border: 1px solid var(--c-line); border-radius: 12px; margin-bottom: 20px;
        font-family: Inter, "Segoe UI", system-ui, -apple-system, sans-serif; font-size: 13px; line-height: 1.45; }
    .ptn-card[data-theme="light"] { --c-bg: #FFFFFF; --c-map: #FBFCFD; --c-grid: #E3E8EF; --c-line: #E3E8EF; --c-row: #EEF1F5; --c-text: #17212F; --c-text2: #3C4A5C; --c-muted: #6B7A8D; --c-dim: #9AA6B5; --c-link: #0F6FA8;
        --c-ok: #2E9E4F; --c-warn: #E8930C; --c-crit: #DD3B37; --c-crit-text: #B42318; --c-bar: #E3E8EF; }
    .ptn-h { display: flex; align-items: center; gap: 12px; padding: 14px 18px; border-bottom: 1px solid var(--c-line); flex-wrap: wrap; }
    .ptn-h h2 { margin: 0; font-size: 14px; font-weight: 600; color: var(--c-text); }
    .ptn-sub { color: var(--c-muted); }
    .ptn-spacer { flex: 1; }
    .ptn-card a { color: var(--c-link); text-decoration: none; font-weight: 500; }
    .ptn-card a:hover { text-decoration: underline; }
    .ptn { display: flex; flex-wrap: wrap; gap: 16px; padding: 16px 18px; align-items: flex-start; }
    .ptn-map { flex: 1 1 240px; max-width: 360px; height: 330px; border-radius: 10px; background-color: var(--c-map);
        background-image: radial-gradient(var(--c-grid) 1px, transparent 1px); background-size: 18px 18px; }
    .ptn-table { flex: 1 1 290px; min-width: 0; overflow-x: auto; }
    @media (max-width: 560px) { .ptn-map { max-width: none; height: 280px; } }
    .ptn-table table { width: 100%; border-collapse: collapse; background: transparent !important; margin: 0; }
    .ptn-table tr, .ptn-table th, .ptn-table td { background: transparent !important; }
    .ptn-table th { color: var(--c-muted); font-size: 11px; font-weight: 600; text-align: left; padding: 0 8px 10px 0; white-space: nowrap; }
    .ptn-table td { padding: 11px 8px 11px 0; border-top: 1px solid var(--c-row); white-space: nowrap; vertical-align: top; }
    .ptn-table .ptn-u { width: 84px; padding-right: 0; }
    .ptn-mono { font-family: "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace; font-size: 11.5px; }
    .ptn-r { color: var(--c-text2); }
    .ptn-nb { font-weight: 500; }
    .ptn-muted { color: var(--c-muted); }
    .ptn-ext { color: var(--c-text2); }
    .ptn-bar { height: 6px; background: var(--c-bar); border-radius: 3px; }
    .ptn-bar i { display: block; height: 6px; border-radius: 3px; }
    .ptn-pct { font-family: "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace; font-size: 10.5px; color: var(--c-text2); margin-top: 4px; }
    .ptn-down { color: var(--c-crit-text); font-weight: 600; font-family: "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace; font-size: 11px; }
    .ptn-mgmt { color: var(--c-dim); font-size: 11px; }
</style>
<script>
    window.PTN_ASSETS = window.PTN_ASSETS || {
        cy: @json(route('pharus-topology.asset', ['file' => 'cytoscape.min.js']) . '?v=' . $version),
        icons: @json(route('pharus-topology.asset', ['file' => 'icons.js']) . '?v=' . $version),
        app: @json(route('pharus-topology.asset', ['file' => 'neighbors.js']) . '?v=' . $version)
    };
    (function () {
        try { var t = localStorage.getItem('pt-theme') || 'dark'; document.querySelectorAll('[data-ptn-card]').forEach(function (c) { c.setAttribute('data-theme', t); }); } catch (e) { /* depolama kapalı */ }
        function add(src, cb) { var s = document.createElement('script'); s.src = src; s.onload = cb; document.body.appendChild(s); }
        function go() { if (window.PharusNeighbors) { window.PharusNeighbors.init(); } else { add(window.PTN_ASSETS.app); } }
        function icons() { if (window.PharusIcons) { go(); } else { add(window.PTN_ASSETS.icons, go); } }
        if (window.cytoscape) { icons(); } else { add(window.PTN_ASSETS.cy, icons); }
    })();
</script>
