<div class="row">
    <div class="col-md-12">
        <div class="panel panel-default panel-condensed ptn-panel">
            <div class="panel-heading">
                <i class="fa fa-sitemap fa-lg icon-theme" aria-hidden="true"></i>
                <strong>Komşular</strong>
                <span class="ptn-sub" data-ptn-sub>LLDP / CDP</span>
                <a class="pull-right" href="{{ route('pharus-topology.page', ['device' => $device->device_id]) }}">Topolojide aç →</a>
            </div>
            <div class="panel-body">
                <div class="ptn" data-ptn data-url="{{ route('pharus-topology.neighbors', ['device' => $device->device_id]) }}">
                    <div class="ptn-map" data-ptn-map role="img" aria-label="{{ $device->displayName() }} komşuluk haritası"></div>
                    <div class="ptn-table">
                        <table class="table table-condensed table-hover">
                            <thead><tr><th>Yerel port</th><th>Komşu</th><th>Uzak port</th><th>Hız</th><th style="width:110px">Doluluk</th></tr></thead>
                            <tbody data-ptn-rows><tr><td colspan="5" class="text-muted">Yükleniyor…</td></tr></tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    </div>
</div>
<style>
    .ptn { display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start; }
    .ptn-map { flex: 0 0 380px; max-width: 100%; height: 300px; border-radius: 8px; background-color: #FBFCFD; border: 1px solid #E3E8EF;
        background-image: radial-gradient(#E3E8EF 1.2px, transparent 1.2px); background-size: 18px 18px; }
    .ptn-table { flex: 1 1 360px; min-width: 0; overflow-x: auto; }
    .ptn-table td, .ptn-table th { white-space: nowrap; }
    .ptn-mono { font-family: "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace; font-size: 12px; }
    .ptn-sub { margin-left: 8px; opacity: .65; font-size: 12px; }
    .ptn-bar { height: 5px; background: rgba(127,127,127,.25); border-radius: 3px; margin-top: 3px; }
    .ptn-bar i { display: block; height: 5px; border-radius: 3px; }
    .ptn-state { font-weight: 600; }
</style>
<script>
    window.PTN_ASSETS = window.PTN_ASSETS || {
        cy: @json(route('pharus-topology.asset', ['file' => 'cytoscape.min.js']) . '?v=' . $version),
        icons: @json(route('pharus-topology.asset', ['file' => 'icons.js']) . '?v=' . $version),
        app: @json(route('pharus-topology.asset', ['file' => 'neighbors.js']) . '?v=' . $version)
    };
    (function () {
        function add(src, cb) { var s = document.createElement('script'); s.src = src; s.onload = cb; document.body.appendChild(s); }
        function go() { if (window.PharusNeighbors) { window.PharusNeighbors.init(); } else { add(window.PTN_ASSETS.app); } }
        function icons() { if (window.PharusIcons) { go(); } else { add(window.PTN_ASSETS.icons, go); } }
        if (window.cytoscape) { icons(); } else { add(window.PTN_ASSETS.cy, icons); }
    })();
</script>
