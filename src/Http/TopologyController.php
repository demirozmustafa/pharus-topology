<?php

namespace Arya\PharusTopology\Http;

use Arya\PharusTopology\Topology\Config;
use Arya\PharusTopology\Topology\GraphAssembler;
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
            'maps' => array_map(fn ($m) => ['id' => $m['id'], 'name' => $m['name'], 'updated_at' => $m['updated_at'], 'created_by' => $m['created_by'] ?? ''], $this->maps()->all()),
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
        $graph = $this->repository()->graph($request->user());
        $graph['positions'] = $this->layouts()->get($view);

        return response()->json($graph)->header('Cache-Control', 'no-store');
    }

    /**
     * Tek cihazın komşuları (cihaz sayfasındaki kart için).
     */
    public function neighbors(Request $request, int $device): JsonResponse
    {
        $graph = $this->repository()->graph($request->user());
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

    public function nocData(Request $request): JsonResponse
    {
        $repo = $this->repository();
        $graph = $repo->graph($request->user());
        $alerts = $repo->activeAlerts($request->user());
        $aliases = $this->config()->siteAliases();
        $bySite = [];
        foreach ($alerts as &$a) {
            $a['site'] = GraphAssembler::siteFor($a['location'], $aliases)[0];
            if (! $a['hidden']) {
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
                    'title' => $nodeNames[$e['source']] . ' ↔ ' . $nodeNames[$e['target']],
                    'detail' => match ($e['state']) {
                        'down' => ($m ? $m['local_port'] . ' ↔ ' . $m['remote_port'] . ' · ' : '') . 'link down',
                        'degraded' => ($e['bundle'] ?? 'Bundle') . ' · ' . $e['up_count'] . '/' . $e['count'] . ' üye up',
                        default => ($e['bundle'] ? $e['bundle'] . ' · ' : '') . $e['speed_label'] . ' · %' . $e['util'] . ' doluluk',
                    },
                ];
            }
        }

        return response()->json([
            'generated_at' => gmdate('c'),
            'summary' => $graph['summary'],
            'sites' => $graph['sites'],
            'alerts' => [
                'critical' => count(array_filter($alerts, fn ($a) => ! $a['hidden'] && $a['severity'] === 'critical')),
                'warning' => count(array_filter($alerts, fn ($a) => ! $a['hidden'] && $a['severity'] === 'warning')),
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
        ]);
        if (! empty($v['id'])) {
            $existing = $this->maps()->find($v['id']);
            abort_unless($existing !== null, 404, 'Harita bulunamadı.');
            abort_unless(Gate::allows('admin') || ($existing['created_by'] ?? '') === $request->user()->username, 403, 'Bu haritayı yalnızca oluşturan ya da yönetici değiştirebilir.');
        }
        $map = $this->maps()->save($v['id'] ?? null, $v['name'], $v['state'], $v['positions'], (string) $request->user()->username);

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

        return $v ??= substr(md5((string) @filemtime(dirname(__DIR__, 2) . '/resources/assets/topology.js') . (string) @filemtime(dirname(__DIR__, 2) . '/resources/assets/noc.js') . (string) @filemtime(dirname(__DIR__, 2) . '/resources/assets/neighbors.js')), 0, 8);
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

    private function layouts(): LayoutStore
    {
        return new LayoutStore(storage_path('app/pharus-topology'));
    }
}
