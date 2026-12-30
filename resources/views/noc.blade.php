<!doctype html>
<html lang="tr">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Pharus · NOC</title>
    <link rel="stylesheet" href="{{ route('pharus-topology.asset', ['file' => 'noc.css']) }}?v={{ $version }}">
</head>
<body>
<main class="noc mode-ozet" id="noc">
    <header class="noc-head">
        <span class="noc-logo" aria-hidden="true"></span>
        <h1>pharus <span class="noc-h1-sub">· NOC</span></h1>
        <span class="noc-live" id="noc-live"><i></i>CANLI</span>
        <span class="noc-state" id="noc-state"></span>
        <div class="noc-spacer"></div>
        <span class="noc-muted" id="noc-updated"></span>
        <button type="button" class="noc-link" id="noc-mode">Ayrıntılı pano</button>
        <a class="noc-link" href="{{ route('pharus-topology.page') }}">Topoloji</a>
        <button type="button" class="noc-link" id="noc-fs">Tam ekran</button>
        <span class="noc-date" id="noc-date"></span>
        <span class="noc-clock" id="noc-clock">--:--</span>
    </header>

    {{-- Özet pano (varsayılan): 4 gösterge, site sağlığı, aktif sorunlar --}}
    <section class="noc-o-kpis" id="noc-o-kpis"></section>
    <section class="noc-o-main">
        <div class="noc-o-card noc-o-sites">
            <div class="noc-o-h"><h2>Site sağlığı</h2><span class="noc-muted" id="noc-o-sites-by"></span></div>
            <div class="noc-o-grid" id="noc-o-sites"></div>
            <div class="noc-o-foot" id="noc-o-sites-foot"></div>
        </div>
        <div class="noc-o-card noc-o-probs">
            <h2>Aktif sorunlar</h2>
            <div class="noc-o-plist" id="noc-o-problems"></div>
            <div class="noc-o-foot" id="noc-o-pfoot"></div>
        </div>
    </section>

    <section class="noc-kpis" id="noc-kpis"></section>

    <section class="noc-main">
        <div class="noc-panel noc-dmap-panel">
            <div class="noc-panel-h"><span>Cihaz durumu</span><span class="noc-chips" id="noc-dlegend"></span></div>
            <div class="noc-dmap" id="noc-dmap"></div>
        </div>
        <div class="noc-side">
            <div class="noc-panel noc-problems">
                <div class="noc-panel-h"><span>Aktif sorunlar</span><span class="noc-chips" id="noc-pchips"></span></div>
                <div class="noc-plist" id="noc-problems"></div>
                <div class="noc-foot" id="noc-pfoot"></div>
            </div>
            <div class="noc-panel noc-events">
                <div class="noc-panel-h"><span>Son 24 saat · olaylar</span><span class="noc-muted" id="noc-ecount"></span></div>
                <div class="noc-elist" id="noc-events"></div>
            </div>
        </div>
    </section>

    <section class="noc-bottom">
        <div class="noc-panel">
            <div class="noc-panel-h"><span>Kesinti ve alarm zaman çizelgesi · 24 saat</span><span class="noc-muted" id="noc-tl-sum"></span></div>
            <div id="noc-timeline"></div>
        </div>
        <div class="noc-panel">
            <div class="noc-panel-h"><span>En çok trafik taşıyan arayüzler</span><span class="noc-muted">anlık</span></div>
            <div id="noc-traffic"></div>
        </div>
    </section>
    <div class="noc-tip" id="noc-tip" hidden></div>
</main>
<script type="application/json" id="noc-config">{!! json_encode([
    'dataUrl' => route('pharus-topology.noc.data'),
    'refresh' => $refresh,
], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) !!}</script>
<script src="{{ route('pharus-topology.asset', ['file' => 'icons.js']) }}?v={{ $version }}"></script>
<script src="{{ route('pharus-topology.asset', ['file' => 'noc.js']) }}?v={{ $version }}"></script>
</body>
</html>
