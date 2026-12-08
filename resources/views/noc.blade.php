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
        <span class="noc-logo" aria-hidden="true"></span>
        <h1>pharus <span>· NOC</span></h1>
        <span class="noc-live" id="noc-live">CANLI · {{ $refresh }} sn yenileme</span>
        <div class="noc-spacer"></div>
        <a class="noc-link" href="{{ route('pharus-topology.page') }}">Topoloji</a>
        <button type="button" class="noc-link" id="noc-fs">Tam ekran</button>
        <span class="noc-date" id="noc-date"></span>
        <span class="noc-clock" id="noc-clock">--:--</span>
    </header>

    <section class="noc-kpis" aria-label="Özet">
        <div class="noc-kpi"><div class="noc-kpi-l">Cihazlar up</div><div class="noc-kpi-v" id="k-up">–</div></div>
        <div class="noc-kpi is-crit"><div class="noc-kpi-l">Kritik alarm</div><div class="noc-kpi-v" id="k-crit">–</div></div>
        <div class="noc-kpi is-warn"><div class="noc-kpi-l">Uyarı</div><div class="noc-kpi-v" id="k-warn">–</div></div>
        <div class="noc-kpi"><div class="noc-kpi-l">Komşuluk linkleri</div><div class="noc-kpi-v" id="k-links">–</div></div>
    </section>

    <section class="noc-main">
        <div class="noc-card noc-sites">
            <div class="noc-card-h"><h2>Site sağlığı</h2><span class="noc-muted" id="noc-updated"></span></div>
            <div class="noc-site-grid" id="noc-sites"></div>
        </div>
        <div class="noc-card noc-problems">
            <h2>Aktif sorunlar</h2>
            <div id="noc-problems"></div>
            <div class="noc-foot" id="noc-hidden"></div>
        </div>
    </section>
</main>
<script type="application/json" id="noc-config">{!! json_encode([
    'dataUrl' => route('pharus-topology.noc.data'),
    'refresh' => $refresh,
], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) !!}</script>
<script src="{{ route('pharus-topology.asset', ['file' => 'noc.js']) }}?v={{ $version }}"></script>
</body>
</html>
