@extends('layouts.librenmsv1')

@section('title', 'Topoloji')

@push('styles')
    <link rel="stylesheet" href="{{ route('pharus-topology.asset', ['file' => 'topology.css']) }}?v={{ $version }}">
@endpush

@section('content')
<div class="pt" id="pt-app">
    <div class="pt-head">
        <div class="pt-title">
            <h1 id="pt-title">Ağ topolojisi</h1>
            <div class="pt-sub" id="pt-sub">LLDP / CDP komşulukları yükleniyor…</div>
        </div>
        <div class="pt-spacer"></div>
        <div class="pt-menu">
            <button type="button" class="pt-btn" id="pt-maps" aria-haspopup="true"><span id="pt-maps-label">Haritalar</span> ▾</button>
            <div class="pt-menu-list pt-maps-list" id="pt-maps-list" hidden></div>
        </div>
        <div class="pt-seg" role="group" aria-label="Görünüm">
            <button type="button" data-view="layered" class="is-on">Katmanlı</button>
            <button type="button" data-view="location">Kompakt</button>
            <button type="button" data-view="free">Serbest</button>
        </div>
        @if($canEdit)
            <button type="button" class="pt-btn" id="pt-save" disabled>Yerleşimi kaydet</button>
            <button type="button" class="pt-btn pt-btn-ghost" id="pt-reset" title="Kayıtlı yerleşimi sil, otomatik yerleşime dön">Sıfırla</button>
        @endif
        <div class="pt-menu">
            <button type="button" class="pt-btn" id="pt-export" aria-haspopup="true" aria-expanded="false">Dışa aktar</button>
            <div class="pt-menu-list" id="pt-export-list" hidden>
                <button type="button" data-export="vsdx">Visio (.vsdx)</button>
                <button type="button" data-export="drawio">draw.io (.drawio)</button>
                <button type="button" data-export="png">PNG görüntü</button>
                <button type="button" data-export="svg">SVG çizim</button>
                <button type="button" data-export="json">JSON veri</button>
            </div>
        </div>
        <a class="pt-btn pt-btn-light" href="{{ route('pharus-topology.noc') }}">NOC modu</a>
    </div>

    <div class="pt-filters">
        <label class="pt-flabel" for="pt-groupby">Grupla</label>
        <select id="pt-groupby" class="pt-select">
            <option value="group">Cihaz grubu</option>
            <option value="cluster">Bağlantı kümesi</option>
            <option value="location">Lokasyon</option>
            <option value="none">Gruplama yok</option>
        </select>
        <span class="pt-flabel" id="pt-group-label">Grup</span>
        <div class="pt-chips" id="pt-sites"></div>
    </div>
    <div class="pt-filters">
        <span class="pt-flabel">Durum</span>
        <button type="button" class="pt-chip" data-toggle="onlyProblems">Sadece sorunlu yollar</button>
        <button type="button" class="pt-chip" data-toggle="hideOob">OOB linklerini gizle</button>
        <button type="button" class="pt-chip" data-toggle="hideExternal">Dış komşuları gizle</button>
        <button type="button" class="pt-chip" data-toggle="allLabels">Tüm etiketler</button>
        <button type="button" class="pt-chip" data-toggle="showIsolated" title="LLDP/CDP ya da ARP/MAC komşuluğu bulunmayan cihazlar">Bağlantısız cihazlar</button>
        <span class="pt-flabel">Simge</span>
        <div class="pt-seg pt-seg-sm" role="group" aria-label="Simge stili">
            <button type="button" data-icons="type" title="Switch, router, firewall… tip simgeleri">Cihaz tipi</button>
            <button type="button" data-icons="vendor" title="Pharus'un üretici/OS simgeleri">Üretici</button>
        </div>
        <div class="pt-spacer"></div>
        <label class="pt-search">
            <span class="sr-only">Cihaz ara</span>
            <input type="search" id="pt-search" placeholder="Cihaz, IP ara…" autocomplete="off">
        </label>
        <div class="pt-counters" id="pt-counters"></div>
    </div>

    <div class="pt-body">
        <div class="pt-mapwrap">
            <div class="pt-ego" id="pt-ego" hidden></div>
            <div id="pt-cy" class="pt-cy" aria-label="Topoloji haritası"></div>
            <div class="pt-trace" id="pt-trace" hidden></div>
            <div class="pt-zoom" role="group" aria-label="Yakınlaştırma">
                <button type="button" data-zoom="in" aria-label="Yakınlaştır">+</button>
                <button type="button" data-zoom="out" aria-label="Uzaklaştır">−</button>
                <button type="button" data-zoom="fit" title="Tümünü sığdır">Tümü</button>
            </div>
            <div class="pt-legend pt-legend-icons" id="pt-icons" aria-label="Simgeler"></div>
            <div class="pt-legend pt-legend-media">
                <span class="pt-muted">Kablo:</span>
                <span><i class="lg lg-sm"></i>Fiber SM</span>
                <span><i class="lg lg-mm"></i>Fiber MM</span>
                <span><i class="lg lg-fiber"></i>Fiber (tipi bilinmiyor)</span>
                <span><i class="lg lg-dac"></i>DAC</span>
                <span><i class="lg lg-cu"></i>Bakır</span>
                <span><i class="lg lg-wifi"></i>Kablosuz</span>
                <span><i class="lg lg-virt"></i>Sanal / tünel</span>
                <span class="pt-hint">Renk link durumunu, kılıf kablo tipini gösterir</span>
            </div>
            <div class="pt-legend">
                <span><i class="lg lg-up"></i>Up · &lt;%<span class="pt-thr-warn">70</span></span>
                <span><i class="lg lg-warn"></i>%<span class="pt-thr-warn">70</span>+ doluluk</span>
                <span><i class="lg lg-crit"></i>%<span class="pt-thr-crit">90</span>+ doluluk</span>
                <span><i class="lg lg-down"></i>Down</span>
                <span><i class="lg lg-degr"></i>Bundle'da üye down</span>
                <span><i class="lg lg-l3"></i>ARP/MAC (kablo değil, aynı ağ)</span>
                <span><i class="lg lg-oob"></i>OOB / yönetim</span>
                <span><i class="lg lg-ext"></i>Dış komşu</span>
                <span class="pt-spacer"></span>
                <span class="pt-hint">Tekerlek: yakınlaştır · Sürükle: taşı · Çift tık: cihazın topolojisi</span>
            </div>
        </div>
        <aside class="pt-panel" id="pt-panel" aria-live="polite"></aside>
    </div>
</div>

<script type="application/json" id="pt-config">{!! json_encode([
    'dataUrl' => route('pharus-topology.data'),
    'saveUrl' => route('pharus-topology.layout.save'),
    'resetUrl' => route('pharus-topology.layout.reset'),
    'canEdit' => $canEdit,
    'canMap' => $canMap,
    'mapsUrl' => url('plugin/topology/maps'),
    'maps' => $maps,
    'mapId' => $mapId,
    'user' => auth()->user()->username ?? '',
    'refresh' => $refresh,
    'focus' => $focus,
    'depth' => $depth,
    'grouping' => $grouping,
], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) !!}</script>
@endsection

@push('scripts')
    <script src="{{ route('pharus-topology.asset', ['file' => 'cytoscape.min.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'cytoscape-svg.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'layout-base.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'cose-base.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'cytoscape-fcose.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'icons.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'jszip.min.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'export.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'topology.js']) }}?v={{ $version }}"></script>
@endpush
