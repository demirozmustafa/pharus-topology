<!doctype html>
<html lang="tr">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Pharus · NOC</title>
    <link rel="stylesheet" href="{{ route('pharus-topology.asset', ['file' => 'noc.css']) }}?v={{ $version }}">
</head>
<body>
<main class="noc">
    <header class="noc-head">
        <span class="noc-live" id="noc-live"><i></i>CANLI</span>
        <span class="noc-logo" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="5" cy="12" r="2.6" fill="currentColor"/><circle cx="19" cy="5" r="2.6" fill="currentColor"/><circle cx="19" cy="19" r="2.6" fill="currentColor"/><path d="M7.3 11 16.7 6M7.3 13l9.4 5" stroke="currentColor" stroke-width="1.8"/></svg></span>
        <h1>Pharus NOC <span>· ağ durumu</span></h1>
        <span class="noc-muted" id="noc-updated"></span>
        <div class="noc-spacer"></div>
        <a class="noc-link" href="{{ route('pharus-topology.page') }}">Topoloji</a>
        <button type="button" class="noc-link" id="noc-fs">Tam ekran</button>
        <div class="noc-time"><span class="noc-clock" id="noc-clock">--:--</span><span class="noc-date" id="noc-date"></span></div>
    </header>

    <section class="noc-panel">
        <div class="noc-panel-h">Genel durum</div>
        <div class="noc-overview">
            <div class="noc-gauge" id="g-avail"></div>
            <div class="noc-gauge" id="g-links"></div>
            <div class="noc-tile" id="t-crit"></div>
            <div class="noc-tile" id="t-warn"></div>
            <div class="noc-tile noc-tile-wide" id="t-trend"></div>
        </div>
    </section>

    <section class="noc-grid">
        <div class="noc-panel noc-sites-panel">
            <div class="noc-panel-h">Site sağlığı <span class="noc-muted" id="noc-site-sum"></span></div>
            <div class="noc-site-grid" id="noc-sites"></div>
        </div>
        <div class="noc-panel noc-problems">
            <div class="noc-panel-h">Aktif sorunlar <span class="noc-count" id="noc-pcount"></span></div>
            <div id="noc-problems"></div>
            <div class="noc-foot" id="noc-hidden"></div>
        </div>
    </section>

    <section class="noc-grid noc-grid-b">
        <div class="noc-panel">
            <div class="noc-panel-h">En yoğun linkler</div>
            <div id="noc-top"></div>
        </div>
        <div class="noc-panel">
            <div class="noc-panel-h">Cihaz tipleri</div>
            <div class="noc-kinds" id="noc-kinds"></div>
        </div>
    </section>
</main>
<script type="application/json" id="noc-config">{!! json_encode([
    'dataUrl' => route('pharus-topology.noc.data'),
    'refresh' => $refresh,
], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) !!}</script>
<script src="{{ route('pharus-topology.asset', ['file' => 'icons.js']) }}?v={{ $version }}"></script>
<script src="{{ route('pharus-topology.asset', ['file' => 'noc.js']) }}?v={{ $version }}"></script>
</body>
</html>
