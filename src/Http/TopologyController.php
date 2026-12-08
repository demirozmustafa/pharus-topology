<?php

namespace Arya\PharusTopology\Http;

use Arya\PharusTopology\Topology\Config;
use Arya\PharusTopology\Topology\GraphAssembler;
use Arya\PharusTopology\Topology\LayoutStore;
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
            'refresh' => $config->refreshSeconds(),
            'focus' => (string) $request->query('device', ''),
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

    private function layouts(): LayoutStore
    {
        return new LayoutStore(storage_path('app/pharus-topology'));
    }
}
