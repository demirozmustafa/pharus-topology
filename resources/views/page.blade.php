@extends('layouts.librenmsv1')

@section('title', 'Topoloji')

@push('styles')
    <link rel="stylesheet" href="{{ route('pharus-topology.asset', ['file' => 'topology.css']) }}?v={{ $version }}">
@endpush

@section('content')
<div class="pt" id="pt-app" data-theme="light">
    {{-- Üst çubuk --}}
    <header class="pt-top">
        <div class="pt-brand">
            <span class="pt-logo" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="5" cy="12" r="2.6" fill="currentColor"/><circle cx="19" cy="5" r="2.6" fill="currentColor"/><circle cx="19" cy="19" r="2.6" fill="currentColor"/><path d="M7.3 11 16.7 6M7.3 13l9.4 5" stroke="currentColor" stroke-width="1.8"/></svg></span>
            <div class="pt-titles">
                <h1 id="pt-title">Ağ topolojisi</h1>
                <div class="pt-sub" id="pt-sub">LLDP / CDP komşulukları yükleniyor…</div>
            </div>
        </div>
        <label class="pt-search">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
            <span class="sr-only">Cihaz ara</span>
            <input type="search" id="pt-search" placeholder="Cihaz ya da IP ara  (Enter)" autocomplete="off">
        </label>
        <div class="pt-counters" id="pt-counters"></div>
        <div class="pt-spacer"></div>
        <div class="pt-menu">
            <button type="button" class="pt-btn" id="pt-maps" aria-haspopup="true">
                <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z M9 4v13.5M15 6.5V20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
                <span id="pt-maps-label">Haritalar</span><span class="pt-caret">▾</span></button>
            <div class="pt-menu-list pt-maps-list" id="pt-maps-list" hidden></div>
        </div>
        @if($canMap)
            <button type="button" class="pt-btn pt-btn-primary" id="pt-draw" title="Boş bir sayfaya kendi haritanızı çizin">
                <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>
                Yeni çizim</button>
        @endif
        <div class="pt-menu">
            <button type="button" class="pt-btn" id="pt-export" aria-haspopup="true" aria-expanded="false">
                <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>
                Dışa aktar</button>
            <div class="pt-menu-list" id="pt-export-list" hidden>
                <button type="button" data-export="vsdx"><b>Visio</b> <span class="pt-muted">.vsdx</span></button>
                <button type="button" data-export="drawio"><b>draw.io</b> <span class="pt-muted">.drawio</span></button>
                <button type="button" data-export="png"><b>PNG</b> <span class="pt-muted">görüntü</span></button>
                <button type="button" data-export="svg"><b>SVG</b> <span class="pt-muted">çizim</span></button>
                <button type="button" data-export="json"><b>JSON</b> <span class="pt-muted">veri</span></button>
            </div>
        </div>
        <a class="pt-btn" href="{{ route('pharus-topology.noc') }}" title="NOC ekranı">
            <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 21h8M12 17v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
            NOC</a>
        <button type="button" class="pt-icon-btn" id="pt-theme" title="Açık / koyu tema" aria-label="Tema değiştir">
            <svg class="i-sun" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>
            <svg class="i-moon" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>
        </button>
    </header>

    <div class="pt-shell">
        {{-- Sol kenar: görünüm ve filtreler (çizim modunda bileşen paleti) --}}
        <aside class="pt-side" id="pt-side">
            <div class="pt-side-view" id="pt-side-view">
                <section class="pt-sec">
                    <div class="pt-sec-h">Yerleşim</div>
                    <div class="pt-seg pt-seg-full" role="group" aria-label="Görünüm">
                        <button type="button" data-view="layered" class="is-on" title="Katmanlara göre: İnternet → firewall → core → erişim → sunucu">Katmanlı</button>
                        <button type="button" data-view="location" title="Grupları sıkıştırılmış ızgarada göster">Kompakt</button>
                        <button type="button" data-view="free" title="Fizik tabanlı serbest yerleşim">Serbest</button>
                    </div>
                    @if($canEdit)
                        <div class="pt-row-btns">
                            <button type="button" class="pt-btn pt-btn-sm" id="pt-save" disabled title="Sürüklediğiniz cihazların yerini herkes için kaydet">Yerleşimi kaydet</button>
                            <button type="button" class="pt-btn pt-btn-sm pt-btn-ghost" id="pt-reset" title="Kayıtlı yerleşimi sil, otomatik yerleşime dön">Sıfırla</button>
                        </div>
                    @endif
                </section>
                <section class="pt-sec pt-sec-grow">
                    <div class="pt-sec-h">
                        <label for="pt-groupby">Grupla</label>
                        <select id="pt-groupby" class="pt-select pt-select-sm">
                            <option value="group">Cihaz grubu</option>
                            <option value="cluster">Bağlantı kümesi</option>
                            <option value="location">Lokasyon</option>
                            <option value="none">Gruplama yok</option>
                        </select>
                    </div>
                    <input type="search" class="pt-input pt-input-sm" id="pt-group-filter" placeholder="Grup ara…" autocomplete="off">
                    <div class="pt-group-tools"><span id="pt-group-label">Grup</span><span class="pt-spacer"></span><button type="button" class="pt-link" data-groups="all">Tümü</button><button type="button" class="pt-link" data-groups="none">Hiçbiri</button></div>
                    <div class="pt-glist" id="pt-sites"></div>
                </section>
                <section class="pt-sec">
                    <div class="pt-sec-h">Göster</div>
                    <button type="button" class="pt-sw" data-toggle="onlyProblems"><i></i>Yalnızca sorunlu yollar</button>
                    <button type="button" class="pt-sw" data-toggle="hideOob"><i></i>OOB / yönetim linklerini gizle</button>
                    <button type="button" class="pt-sw" data-toggle="hideExternal"><i></i>Pharus dışı komşuları gizle</button>
                    <button type="button" class="pt-sw" data-toggle="showIsolated" title="LLDP/CDP komşuluğu bulunmayan cihazlar"><i></i>Bağlantısız cihazlar</button>
                    <button type="button" class="pt-sw" data-toggle="allLabels"><i></i>Tüm link etiketleri</button>
                    <button type="button" class="pt-sw" id="pt-flow" title="Linkler doluluğa göre renklenir, akan ışık trafiğin yönünü ve yoğunluğunu gösterir"><i></i>Trafik akışı</button>
                    <div class="pt-sec-h pt-mt">Simge</div>
                    <div class="pt-seg pt-seg-full" role="group" aria-label="Simge stili">
                        <button type="button" data-icons="type" title="Tip rengine göre yuvarlak simgeler">Düz</button>
                        <button type="button" data-icons="iso" title="Renkli üç boyutlu cihaz çizimleri">3B</button>
                        <button type="button" data-icons="vendor" title="Pharus'un üretici/OS simgeleri">Üretici</button>
                    </div>
                </section>
            </div>
            <div class="pt-side-edit" id="pt-side-edit" hidden></div>
        </aside>

        {{-- Harita --}}
        <main class="pt-stage">
            <div class="pt-ego" id="pt-ego" hidden></div>
            <div class="pt-edbar" id="pt-edbar" hidden></div>
            <div class="pt-canvas">
                <div id="pt-cy" class="pt-cy" aria-label="Topoloji haritası"></div>
                <div class="pt-empty-hint" id="pt-empty-hint" hidden></div>
                <div class="pt-trace" id="pt-trace" hidden></div>
                <div class="pt-zoom" role="group" aria-label="Yakınlaştırma">
                    <button type="button" data-zoom="in" aria-label="Yakınlaştır" title="Yakınlaştır">+</button>
                    <button type="button" data-zoom="out" aria-label="Uzaklaştır" title="Uzaklaştır">−</button>
                    <button type="button" data-zoom="fit" title="Tümünü sığdır" aria-label="Tümünü sığdır"><svg viewBox="0 0 24 24" width="15" height="15"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
                </div>
                <div class="pt-legend-card" id="pt-legend" data-open="0">
                    <button type="button" class="pt-legend-toggle" id="pt-legend-toggle"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg> Lejant</button>
                    <div class="pt-legend-body">
                        <div class="pt-lg-h">Cihazlar</div>
                        <div class="pt-lg-icons" id="pt-icons"></div>
                        <div class="pt-lg-h">Link durumu</div>
                        <div class="pt-lg-grid">
                            <span><i class="lg lg-up"></i>Up · &lt;%<span class="pt-thr-warn">70</span></span>
                            <span><i class="lg lg-warn"></i>%<span class="pt-thr-warn">70</span>+ doluluk</span>
                            <span><i class="lg lg-crit"></i>%<span class="pt-thr-crit">90</span>+ doluluk</span>
                            <span><i class="lg lg-down"></i>Down</span>
                            <span><i class="lg lg-degr"></i>Bundle'da üye down</span>
                            <span><i class="lg lg-oob"></i>OOB / yönetim</span>
                            <span><i class="lg lg-ext"></i>Pharus dışı komşu</span>
                            <span><i class="lg lg-l3"></i>ARP/MAC (kablo değil)</span>
                        </div>
                        <div class="pt-lg-h">Trafik akışı (doluluk)</div>
                        <div class="pt-lg-heat"><i></i><div><span>%0</span><span>%10</span><span>%30</span><span>%55</span><span>%75</span><span>%90+</span></div></div>
                        <div class="pt-lg-hint" style="margin-top:4px">Akan ışık trafiğin yönünü gösterir; hız doluluğa göre artar.</div>
                        <div class="pt-lg-h">Kablo tipi</div>
                        <div class="pt-lg-grid">
                            <span><i class="lg lg-sm"></i>Fiber SM</span>
                            <span><i class="lg lg-mm"></i>Fiber MM</span>
                            <span><i class="lg lg-fiber"></i>Fiber</span>
                            <span><i class="lg lg-dac"></i>DAC</span>
                            <span><i class="lg lg-cu"></i>Bakır</span>
                            <span><i class="lg lg-wifi"></i>Kablosuz</span>
                            <span><i class="lg lg-virt"></i>Sanal / tünel</span>
                        </div>
                        <div class="pt-lg-hint">Tekerlek: yakınlaştır · Sürükle: taşı · Çift tık: cihazın çevresi</div>
                    </div>
                </div>
            </div>
        </main>

        {{-- Sağ panel --}}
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
    'portsUrl' => url('plugin/topology/device'),
    'portStatsUrl' => route('pharus-topology.ports.stats'),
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
    <script>try { document.getElementById('pt-app').setAttribute('data-theme', localStorage.getItem('pt-theme') || 'light'); } catch (e) {}</script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'cytoscape.min.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'cytoscape-svg.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'layout-base.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'cose-base.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'cytoscape-fcose.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'icons.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'jszip.min.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'export.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'topology.js']) }}?v={{ $version }}"></script>
    <script src="{{ route('pharus-topology.asset', ['file' => 'editor.js']) }}?v={{ $version }}"></script>
@endpush
