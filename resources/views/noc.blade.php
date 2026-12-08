<!doctype html>
<html lang="tr">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Pharus · NOC</title>
    <link rel="stylesheet" href="{{ route('pharus-topology.asset', ['file' => 'noc.css']) }}?v={{ $version }}">
</head>
<body>
<main class="noc" id="noc">
    <header class="noc-head">
        <span class="noc-logo" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="5" cy="12" r="2.6" fill="currentColor"/><circle cx="19" cy="5" r="2.6" fill="currentColor"/><circle cx="19" cy="19" r="2.6" fill="currentColor"/><path d="M7.3 11 16.7 6M7.3 13l9.4 5" stroke="currentColor" stroke-width="1.8"/></svg></span>
        <h1>Pharus NOC</h1>
        <span class="noc-live" id="noc-live"><i></i>CANLI</span>
        <span class="noc-state" id="noc-state"></span>
        <div class="noc-spacer"></div>
        <span class="noc-muted" id="noc-updated"></span>
        <a class="noc-link" href="{{ route('pharus-topology.page') }}">Topoloji</a>
        <button type="button" class="noc-link" id="noc-fs">Tam ekran</button>
        <div class="noc-time"><span class="noc-clock" id="noc-clock">--:--</span><span class="noc-date" id="noc-date"></span></div>
    </header>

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
