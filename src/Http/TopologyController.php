<?php

namespace Arya\PharusTopology\Http;

use Arya\PharusTopology\Topology\Config;
use Arya\PharusTopology\Topology\GraphAssembler;
use Arya\PharusTopology\Topology\NocRepository;
use Arya\PharusTopology\Topology\IconStore;
use Arya\PharusTopology\Topology\LayoutStore;
use Arya\PharusTopology\Topology\MapStore;
use Arya\PharusTopology\Topology\TopologyRepository;
use Illuminate\Contracts\View\View;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Gate;
use LibreNMS\Interfaces\Plugins\PluginManagerInterface;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class TopologyController extends Controller
{
    private const ASSETS = [
        'topology.js' => 'application/javascript',
        'topology.css' => 'text/css',
        'noc.js' => 'application/javascript',
        'editor.js' => 'application/javascript',
        'noc.css' => 'text/css',
        'neighbors.js' => 'application/javascript',
        'icons.js' => 'application/javascript',
        'export.js' => 'application/javascript',
        'jszip.min.js' => 'application/javascript',
        'cytoscape.min.js' => 'application/javascript',
        'cytoscape-svg.js' => 'application/javascript',
        'layout-base.js' => 'application/javascript',
        'cose-base.js' => 'application/javascript',
        'cytoscape-fcose.js' => 'application/javascript',
    ];

    public function __construct(private readonly PluginManagerInterface $plugins)
    {
    }

    public function page(Request $request): View
    {
        $config = $this->config();

        return view(Config::PLUGIN_NAME . '::page', [
            'title' => 'Topoloji',
            'canEdit' => Gate::allows('admin'),
            'canMap' => Gate::allows('global-read'),
            'mapId' => (string) $request->query('map', ''),
            'maps' => array_map(fn ($m) => ['id' => $m['id'], 'name' => $m['name'], 'updated_at' => $m['updated_at'], 'created_by' => $m['created_by'] ?? '', 'mode' => $m['mode'] ?? 'auto'], $this->maps()->all()),
            'refresh' => $config->refreshSeconds(),
            'grouping' => $config->defaultGrouping(),
            'focus' => (string) (int) $request->query('device', 0) ?: '',
            'depth' => (int) $request->query('depth', 2),
            'version' => self::version(),
        ]);
    }

    public function noc(): View
    {
        return view(Config::PLUGIN_NAME . '::noc', [
            'refresh' => $this->config()->nocRefreshSeconds(),
            'version' => self::version(),
        ]);
    }

    public function data(Request $request): JsonResponse
    {
        $view = (string) $request->query('view', 'layered');
        $graph = $this->icons()->apply($this->repository()->graph($request->user()));
        $graph['positions'] = $this->layouts()->get($view);

        return response()->json($graph)->header('Cache-Control', 'no-store');
    }

    /**
     * Tek cihazın komşuları (cihaz sayfasındaki kart için).
     */
    public function neighbors(Request $request, int $device): JsonResponse
    {
        $graph = $this->icons()->apply($this->repository()->graph($request->user()));
        $center = 'd' . $device;
        $edges = array_values(array_filter($graph['edges'], fn ($e) => $e['source'] === $center || $e['target'] === $center));
        $ids = [$center => true];
        foreach ($edges as $e) {
            $ids[$e['source']] = true;
            $ids[$e['target']] = true;
        }
        $nodes = array_values(array_filter($graph['nodes'], fn ($n) => isset($ids[$n['id']])));

        return response()->json(['center' => $center, 'nodes' => $nodes, 'edges' => $edges, 'thresholds' => $graph['thresholds']])
            ->header('Cache-Control', 'no-store');
    }

    /** Elle çizilen link için: cihazın port listesi. */
    public function devicePorts(Request $request, int $device): JsonResponse
    {
        return response()->json(['ports' => $this->repository()->devicePorts($request->user(), $device)])
            ->header('Cache-Control', 'no-store');
    }

    /** Elle çizilen linklerin canlı trafiği: ?ids=1,2,3 */
    public function portStats(Request $request): JsonResponse
    {
        $ids = array_slice(array_filter(array_map('intval', explode(',', (string) $request->query('ids', '')))), 0, 2000);

        return response()->json(['ports' => $this->repository()->portStats($request->user(), $ids), 'thresholds' => [
            'warning' => $this->config()->utilWarn(), 'critical' => $this->config()->utilCrit(),
        ]])->header('Cache-Control', 'no-store');
    }

    public function nocData(Request $request): JsonResponse
    {
        $repo = $this->repository();
        $graph = $this->icons()->apply($repo->graph($request->user()));
        $alerts = $repo->activeAlerts($request->user(), true);
        $aliases = $this->config()->siteAliases();
        $bySite = [];
        foreach ($alerts as &$a) {
            $a['site'] = GraphAssembler::siteFor($a['location'], $aliases)[0];
            if (! $a['hidden'] && ! $a['ack']) {
                $bySite[$a['site']] ??= ['critical' => 0, 'warning' => 0, 'total' => 0];
                $bySite[$a['site']]['total']++;
                if (isset($bySite[$a['site']][$a['severity']])) {
                    $bySite[$a['site']][$a['severity']]++;
                }
            }
        }
        unset($a);

        $nodeNames = array_column($graph['nodes'], 'name', 'id');
        $linkProblems = [];
        foreach ($graph['edges'] as $e) {
            if (in_array($e['state'], ['down', 'degraded', 'critical', 'warning'], true)) {
                $m = $e['members'][0] ?? null;
                $linkProblems[] = [
                    'state' => $e['state'],
                    'since' => $e['down_since'] ?? null,
                    'title' => $nodeNames[$e['source']] . ' ↔ ' . $nodeNames[$e['target']],
                    'detail' => match ($e['state']) {
                        'down' => ($m ? $m['local_port'] . ' ↔ ' . $m['remote_port'] . ' · ' : '') . 'link down',
                        'degraded' => ($e['bundle'] ?? 'Bundle') . ' · ' . $e['up_count'] . '/' . $e['count'] . ' üye up',
                        default => ($e['bundle'] ? $e['bundle'] . ' · ' : '') . $e['speed_label'] . ' · %' . $e['util'] . ' doluluk',
                    },
                ];
            }
        }

        // En yoğun linkler ve cihaz tipi dağılımı (duvar ekranındaki performans bölümleri için)
        $top = array_values(array_filter($graph['edges'], fn ($e) => $e['util'] !== null && ! $e['oob'] && $e['state'] !== 'down'));
        usort($top, fn ($a, $b) => $b['util'] <=> $a['util']);
        $topLinks = array_map(fn ($e) => [
            'title' => $nodeNames[$e['source']] . ' ↔ ' . $nodeNames[$e['target']],
            'util' => $e['util'], 'speed' => $e['speed_label'], 'state' => $e['state'], 'media' => $e['media_label'] ?? '',
            'ports' => $e['count'] > 1 ? ($e['bundle'] ?: $e['count'] . ' link') : (($e['members'][0]['local_port'] ?? '') . ' ↔ ' . ($e['members'][0]['remote_port'] ?? '')),
        ], array_slice($top, 0, 6));
        $kinds = [];
        foreach ($graph['nodes'] as $n) {
            if ($n['external']) {
                continue;
            }
            $k = $n['kind'] ?: 'generic';
            $kinds[$k] ??= ['kind' => $k, 'total' => 0, 'down' => 0, 'warn' => 0];
            $kinds[$k]['total']++;
            if (in_array($n['status'], ['down', 'critical'], true)) {
                $kinds[$k]['down']++;
            } elseif ($n['status'] === 'warning') {
                $kinds[$k]['warn']++;
            }
        }
        usort($kinds, fn ($a, $b) => $b['total'] <=> $a['total']);

        // Sağlık kutuları: ayarlardaki varsayılan gruplamaya göre (cihaz grubu ya da lokasyon)
        $useGroups = $this->config()->defaultGrouping() !== 'location';
        $meta = [];
        foreach ($useGroups ? ($graph['groups'] ?? []) : $graph['sites'] as $g) {
            $meta[$g['id']] = ['name' => $g['name'], 'problems' => (int) ($g['problems'] ?? 0)];
        }
        $tiles = [];
        $keyOf = [];
        foreach ($graph['nodes'] as $n) {
            if ($n['external']) {
                continue;
            }
            $key = $useGroups ? ($n['groups'][0] ?? 'g0') : $n['site'];
            $keyOf[$n['id']] = $key;
            $tiles[$key] ??= ['id' => $key, 'name' => $meta[$key]['name'] ?? ($useGroups ? 'Grupsuz' : 'Lokasyonsuz'), 'devices' => 0, 'down' => 0, 'crit' => 0, 'warn' => 0,
                'problems' => $meta[$key]['problems'] ?? 0, 'critical' => 0, 'warning' => 0, 'alerts' => [], 'links' => 0, 'links_down' => 0, 'issues' => []];
            $tiles[$key]['devices']++;
            if ($n['status'] === 'down') {
                $tiles[$key]['down']++;
            } elseif ($n['status'] === 'critical') {
                $tiles[$key]['crit']++;
            } elseif ($n['status'] === 'warning') {
                $tiles[$key]['warn']++;
            }
        }
        // Site kutusundaki linkler (iki ucu da o kutuda) ve kutuya dokunan link sorunları
        foreach ($graph['edges'] as $e) {
            $ka = $keyOf[$e['source']] ?? null;
            $kb = $keyOf[$e['target']] ?? null;
            if ($ka !== null && $ka === $kb) {
                $tiles[$ka]['links']++;
            }
            if (! in_array($e['state'], ['down', 'degraded', 'critical', 'warning'], true)) {
                continue;
            }
            $m = $e['members'][0] ?? null;
            $text = $nodeNames[$e['source']] . ' ↔ ' . $nodeNames[$e['target']] . ' ' . match ($e['state']) {
                'down' => ($m['local_port'] ?? '') . ' down',
                'degraded' => ($e['bundle'] ?? 'bundle') . ' ' . $e['up_count'] . '/' . $e['count'] . ' üye up',
                default => '%' . $e['util'],
            };
            foreach (array_unique(array_filter([$ka, $kb], fn ($k) => $k !== null)) as $k) {
                if ($e['state'] === 'down') {
                    $tiles[$k]['links_down']++;
                }
                if (count($tiles[$k]['issues']) < 3) {
                    $tiles[$k]['issues'][] = ['state' => $e['state'], 'text' => trim($text)];
                }
            }
        }
        foreach ($alerts as $a) {
            $key = $keyOf['d' . $a['device_id']] ?? null;
            if ($a['hidden'] || $a['ack'] || $key === null) {
                continue;
            }
            if (isset($tiles[$key][$a['severity']])) {
                $tiles[$key][$a['severity']]++;
            }
            if (count($tiles[$key]['alerts']) < 2) {
                $tiles[$key]['alerts'][] = $a['device'] . ' · ' . $a['rule'];
            }
        }

        // Pano için her cihaz (durum ızgarası) ve LibreNMS geçmişi (kesinti, alarm günlüğü, erişilebilirlik, trafik)
        $names = [];
        $cells = [];
        foreach ($graph['nodes'] as $n) {
            if ($n['external']) {
                continue;
            }
            $id = (int) substr($n['id'], 1);
            $names[$id] = $n['name'];
            $cells[] = ['id' => $id, 'name' => $n['name'], 'ip' => $n['ip'] ?? '', 'status' => $n['status'], 'kind' => $n['kind'], 'g' => $keyOf[$n['id']] ?? '', 'url' => $n['url'] ?? ''];
        }
        $history = (new NocRepository())->collect($names);
        foreach ($tiles as &$t) {
            $d = $w = [];
            foreach ($cells as $c) {
                if ($c['g'] === $t['id'] && isset($history['availability'][$c['id']])) {
                    if (isset($history['availability'][$c['id']]['d'])) {
                        $d[] = $history['availability'][$c['id']]['d'];
                    }
                    if (isset($history['availability'][$c['id']]['w'])) {
                        $w[] = $history['availability'][$c['id']]['w'];
                    }
                }
            }
            $t['sla_d'] = $d ? round(array_sum($d) / count($d), 3) : null;
            $t['sla_w'] = $w ? round(array_sum($w) / count($w), 3) : null;
        }
        unset($t);
        $allD = array_filter(array_column($history['availability'], 'd'), fn ($v) => $v !== null);
        $allW = array_filter(array_column($history['availability'], 'w'), fn ($v) => $v !== null);
        $history['sla_d'] = $allD ? round(array_sum($allD) / count($allD), 3) : null;
        $history['sla_w'] = $allW ? round(array_sum($allW) / count($allW), 3) : null;
        unset($history['availability']);

        return response()->json([
            'generated_at' => gmdate('c'),
            'devices' => $cells,
            'history' => $history,
            'top_links' => $topLinks,
            'tiles' => array_values($tiles),
            'tiles_by' => $useGroups ? 'group' : 'location',
            'kinds' => array_values($kinds),
            'thresholds' => $graph['thresholds'] ?? ['warning' => 70, 'critical' => 90],
            'summary' => $graph['summary'] + GraphAssembler::omurga($graph['edges']),
            'sites' => $graph['sites'],
            'alerts' => [
                'critical' => count(array_filter($alerts, fn ($a) => ! $a['hidden'] && ! $a['ack'] && $a['severity'] === 'critical')),
                'warning' => count(array_filter($alerts, fn ($a) => ! $a['hidden'] && ! $a['ack'] && $a['severity'] === 'warning')),
                'acked' => count(array_filter($alerts, fn ($a) => ! $a['hidden'] && $a['ack'])),
                'hidden' => count(array_filter($alerts, fn ($a) => $a['hidden'])),
                'by_site' => (object) $bySite,
                'items' => array_slice(array_values(array_filter($alerts, fn ($a) => ! $a['hidden'])), 0, 30),
            ],
            'links' => $linkProblems,
        ])->header('Cache-Control', 'no-store');
    }

    public function saveLayout(Request $request): JsonResponse
    {
        abort_unless(Gate::allows('admin'), 403, 'Yerleşimi yalnızca yöneticiler kaydedebilir.');
        $validated = $request->validate([
            'view' => 'required|in:layered,location,free',
            'positions' => 'present|array',
        ]);
        $saved = $this->layouts()->put($validated['view'], $validated['positions']);

        return response()->json(['saved' => $saved]);
    }

    /** Haritada cihazın simge türünü seç (boş = otomatik). Yalnız yönetici, herkes için geçerli. */
    public function saveIcon(Request $request): JsonResponse
    {
        abort_unless(Gate::allows('admin'), 403, 'Simgeyi yalnızca yöneticiler değiştirebilir.');
        $v = $request->validate([
            'id' => 'required|string|max:210',
            'kind' => 'nullable|string|in:' . implode(',', IconStore::KINDS),
        ]);
        abort_unless(IconStore::validId($v['id']), 422, 'Geçersiz cihaz.');
        abort_unless($this->icons()->set($v['id'], $v['kind'] ?? null), 500, 'Simge kaydedilemedi (depolama yazılamıyor ya da kayıt sınırı dolu).');

        return response()->json(['id' => $v['id'], 'kind' => $v['kind'] ?? null]);
    }

    public function resetLayout(Request $request): JsonResponse
    {
        abort_unless(Gate::allows('admin'), 403, 'Yerleşimi yalnızca yöneticiler sıfırlayabilir.');
        $view = (string) $request->input('view', 'layered');
        $this->layouts()->forget($view);

        return response()->json(['reset' => true]);
    }

    public function showMap(string $id): JsonResponse
    {
        $map = $this->maps()->find($id);
        abort_unless($map !== null, 404, 'Harita bulunamadı.');

        return response()->json($map);
    }

    public function saveMap(Request $request): JsonResponse
    {
        abort_unless(Gate::allows('global-read'), 403, 'Harita kaydetmek için global okuma yetkisi gerekir.');
        $v = $request->validate([
            'id' => 'nullable|string|max:20',
            'name' => 'required|string|max:120',
            'state' => 'present|array',
            'positions' => 'present|array',
            'mode' => 'nullable|in:auto,manual',
            'doc' => 'nullable|array',
        ]);
        if (! empty($v['id'])) {
            $existing = $this->maps()->find($v['id']);
            abort_unless($existing !== null, 404, 'Harita bulunamadı.');
            abort_unless(Gate::allows('admin') || ($existing['created_by'] ?? '') === $request->user()->username, 403, 'Bu haritayı yalnızca oluşturan ya da yönetici değiştirebilir.');
        }
        $map = $this->maps()->save($v['id'] ?? null, $v['name'], $v['state'], $v['positions'], (string) $request->user()->username, $v['mode'] ?? 'auto', $v['doc'] ?? null);

        return response()->json(['id' => $map['id'], 'name' => $map['name']]);
    }

    public function deleteMap(Request $request, string $id): JsonResponse
    {
        $existing = $this->maps()->find($id);
        abort_unless($existing !== null, 404, 'Harita bulunamadı.');
        abort_unless(Gate::allows('admin') || ($existing['created_by'] ?? '') === $request->user()->username, 403, 'Bu haritayı yalnızca oluşturan ya da yönetici silebilir.');
        $this->maps()->delete($id);

        return response()->json(['deleted' => true]);
    }

    public function asset(string $file): BinaryFileResponse
    {
        abort_unless(isset(self::ASSETS[$file]), 404);
        $path = dirname(__DIR__, 2) . '/resources/assets/' . $file;
        abort_unless(is_file($path), 404);

        return response()->file($path, [
            'Content-Type' => self::ASSETS[$file] . '; charset=utf-8',
            'Cache-Control' => 'public, max-age=604800',
        ]);
    }

    public static function version(): string
    {
        static $v = null;

        if ($v === null) {
            // Tarayıcı önbelleği her güncellemede yenilensin: sürüm + dosya tarihi + boyutu.
            // Yalnız tarih yetmedi (2026-12-31 sahada 1.2.0 sonrası eski JS önbellekten geldi).
            $stamp = trim((string) @file_get_contents(dirname(__DIR__, 2) . '/VERSION'));
            foreach (array_keys(self::ASSETS) as $file) {
                $stamp .= '|' . @filesize(dirname(__DIR__, 2) . '/resources/assets/' . $file);
                $stamp .= $file . @filemtime(dirname(__DIR__, 2) . '/resources/assets/' . $file);
            }
            $v = substr(md5($stamp), 0, 8);
        }

        return $v;
    }

    private function config(): Config
    {
        return new Config($this->plugins->getSettings(Config::PLUGIN_NAME));
    }

    private function repository(): TopologyRepository
    {
        return new TopologyRepository($this->config());
    }

    private function maps(): MapStore
    {
        return new MapStore(storage_path('app/pharus-topology'));
    }

    private function icons(): IconStore
    {
        return new IconStore(storage_path('app/pharus-topology'));
    }

    private function layouts(): LayoutStore
    {
        return new LayoutStore(storage_path('app/pharus-topology'));
    }
}
