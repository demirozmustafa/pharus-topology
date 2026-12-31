<?php

namespace Arya\PharusTopology\Topology;

/**
 * Kullanıcıların kaydettiği haritalar (storage/app/pharus-topology/maps.json).
 * Bir harita; gruplama, filtreler, odak cihaz/derinlik, haritadan çıkarılan cihazlar ve yerleşimden oluşur.
 * İçerik her açılışta LLDP/CDP verisinden yeniden çizilir; yani harita güncel kalır.
 */
final class MapStore
{
    private const STATE_KEYS = [
        'groupBy' => 'string', 'sitesOff' => 'map', 'onlyProblems' => 'bool', 'hideOob' => 'bool', 'hideExternal' => 'bool',
        'showIsolated' => 'bool', 'allLabels' => 'bool', 'ego' => 'string', 'egoDepth' => 'int', 'view' => 'string', 'hidden' => 'list',
    ];

    public function __construct(private readonly string $dir)
    {
    }

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        $file = $this->dir . '/maps.json';
        $data = is_file($file) ? json_decode((string) file_get_contents($file), true) : [];

        return is_array($data) ? array_values($data) : [];
    }

    /** @return array<string, mixed>|null */
    public function find(string $id): ?array
    {
        foreach ($this->all() as $m) {
            if ($m['id'] === $id) {
                return $m;
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $state
     * @param  array<mixed>  $positions
     * @return array<string, mixed>
     */
    public function save(?string $id, string $name, array $state, array $positions, string $user, string $mode = 'auto', ?array $doc = null): array
    {
        $maps = $this->all();
        $now = gmdate('c');
        $map = [
            'id' => $id ?: substr(bin2hex(random_bytes(6)), 0, 10),
            'name' => mb_substr(trim($name), 0, 120) ?: 'Adsız harita',
            'state' => $this->cleanState($state),
            'positions' => $this->cleanPositions($positions),
            'mode' => $mode === 'manual' ? 'manual' : 'auto',
            'updated_at' => $now,
            'updated_by' => $user,
        ];
        if ($map['mode'] === 'manual') {
            $map['doc'] = self::cleanDoc($doc ?? []);
            $map['positions'] = [];
        }
        $found = false;
        foreach ($maps as $i => $m) {
            if ($m['id'] === $map['id']) {
                $map['created_at'] = $m['created_at'] ?? $now;
                $map['created_by'] = $m['created_by'] ?? $user;
                $maps[$i] = $map;
                $found = true;
            }
        }
        if (! $found) {
            $map['created_at'] = $now;
            $map['created_by'] = $user;
            $maps[] = $map;
        }
        $this->write($maps);

        return $map;
    }

    public function delete(string $id): bool
    {
        $maps = $this->all();
        $left = array_values(array_filter($maps, fn ($m) => $m['id'] !== $id));
        $this->write($left);

        return count($left) !== count($maps);
    }

    /**
     * @param  array<mixed>  $state
     * @return array<string, mixed>
     */
    private function cleanState(array $state): array
    {
        $out = [];
        foreach (self::STATE_KEYS as $k => $type) {
            if (! array_key_exists($k, $state)) {
                continue;
            }
            $v = $state[$k];
            $out[$k] = match ($type) {
                'bool' => (bool) $v,
                'int' => max(1, min(3, (int) $v)),
                'string' => $v === null ? null : mb_substr((string) $v, 0, 100),
                'map' => is_array($v) ? array_map(fn ($x) => (bool) $x, array_slice($v, 0, 2000, true)) : [],
                'list' => is_array($v) ? array_values(array_slice(array_map('strval', $v), 0, 5000)) : [],
            };
        }

        return $out;
    }

    /**
     * @param  array<mixed>  $positions
     * @return array<string, array{x: float, y: float}>
     */
    private function cleanPositions(array $positions): array
    {
        $clean = [];
        foreach ($positions as $id => $p) {
            if (is_string($id) && preg_match('/^(d\d+|x:.{1,200})$/u', $id) && is_array($p) && isset($p['x'], $p['y']) && is_numeric($p['x']) && is_numeric($p['y'])) {
                $clean[$id] = ['x' => round((float) $p['x'], 1), 'y' => round((float) $p['y'], 1)];
            }
            if (count($clean) >= 20000) {
                break;
            }
        }

        return $clean;
    }

    private const KINDS = ['switch', 'l3switch', 'router', 'firewall', 'lb', 'server', 'hypervisor', 'storage', 'ap', 'cloud', 'generic',
        'vpn', 'ipsec', 'sslvpn', 'mfa', 'auth', 'waf', 'proxy', 'pc'];
    private const MEDIA = ['', 'fiber_sm', 'fiber_mm', 'fiber', 'dac', 'copper', 'wireless', 'virtual'];
    private const ZONE_COLORS = ['blue', 'green', 'orange', 'red', 'purple', 'gray'];

    /**
     * Elle çizilen haritanın içeriği: cihazlar (Pharus'taki ya da serbest şekil), bölgeler, notlar ve elle çizilen linkler.
     *
     * @param  array<mixed>  $doc
     * @return array{nodes: list<array<string, mixed>>, edges: list<array<string, mixed>>, auto_links: bool}
     */
    public static function cleanDoc(array $doc): array
    {
        $str = fn ($v, int $n) => mb_substr(trim((string) ($v ?? '')), 0, $n);
        $num = fn ($v) => is_numeric($v) ? round(max(-1e6, min(1e6, (float) $v)), 1) : 0.0;
        $ids = [];
        $nodes = [];
        foreach (array_slice(is_array($doc['nodes'] ?? null) ? $doc['nodes'] : [], 0, 3000) as $n) {
            if (! is_array($n)) {
                continue;
            }
            $id = (string) ($n['id'] ?? '');
            $type = (string) ($n['type'] ?? '');
            $okId = match ($type) {
                'device' => (bool) preg_match('/^(d\d+|x:.{1,200})$/u', $id),
                'shape', 'note', 'zone' => (bool) preg_match('/^[nz]:[A-Za-z0-9_-]{1,40}$/', $id),
                default => false,
            };
            if (! $okId || isset($ids[$id])) {
                continue;
            }
            $ids[$id] = $type;
            $node = ['id' => $id, 'type' => $type, 'x' => $num($n['x'] ?? 0), 'y' => $num($n['y'] ?? 0)];
            if ($type !== 'device') {
                $node['name'] = $str($n['name'] ?? '', $type === 'note' ? 1000 : 120);
            }
            if ($type === 'shape') {
                $node['kind'] = in_array($n['kind'] ?? '', self::KINDS, true) ? $n['kind'] : 'generic';
                $node['ip'] = $str($n['ip'] ?? '', 60);
            }
            if ($type === 'zone') {
                $node['color'] = in_array($n['color'] ?? '', self::ZONE_COLORS, true) ? $n['color'] : 'blue';
                $node['w'] = (float) max(120, min(6000, $num($n['w'] ?? 320)));
                $node['h'] = (float) max(80, min(6000, $num($n['h'] ?? 200)));
            }
            if ($type !== 'note') {
                $node['note'] = $str($n['note'] ?? '', 1000);
            }
            $node['parent'] = (string) ($n['parent'] ?? '');
            $nodes[] = $node;
        }
        foreach ($nodes as &$node) { // bölge dışı ebeveynleri at
            if ($node['parent'] === '' || ($ids[$node['parent']] ?? '') !== 'zone' || $node['parent'] === $node['id']) {
                unset($node['parent']);
            }
        }
        unset($node);
        $edges = [];
        foreach (array_slice(is_array($doc['edges'] ?? null) ? $doc['edges'] : [], 0, 5000) as $e) {
            if (! is_array($e)) {
                continue;
            }
            $id = (string) ($e['id'] ?? '');
            $s = (string) ($e['source'] ?? '');
            $t = (string) ($e['target'] ?? '');
            if (! preg_match('/^m:[A-Za-z0-9_-]{1,40}$/', $id) || $s === $t || ! in_array($ids[$s] ?? '', ['device', 'shape'], true) || ! in_array($ids[$t] ?? '', ['device', 'shape'], true)) {
                continue;
            }
            $edge = [
                'id' => $id, 'source' => $s, 'target' => $t,
                'label' => $str($e['label'] ?? '', 120),
                'media' => in_array($e['media'] ?? '', self::MEDIA, true) ? (string) ($e['media'] ?? '') : '',
                'style' => in_array($e['style'] ?? '', ['solid', 'dashed', 'dotted'], true) ? $e['style'] : 'solid',
            ];
            // Gerçek port bağlantısı: link trafiği bu portlardan okunur. Port yalnız Pharus
            // cihazı ucunda anlamlıdır; ad, port silinirse ekranda göstermek için saklanır.
            foreach (['s' => $s, 't' => $t] as $uc => $dugum) {
                $pid = (int) ($e[$uc . 'port'] ?? 0);
                if ($pid > 0 && $ids[$dugum] === 'device' && str_starts_with($dugum, 'd')) {
                    $edge[$uc . 'port'] = $pid;
                    $edge[$uc . 'pname'] = $str($e[$uc . 'pname'] ?? '', 64);
                }
            }
            if (! empty($e['bundle'])) {
                $edge['bundle'] = true; // aynı iki uç arasındaki linkler tek "n× link" olarak gösterilir
            }
            $edges[] = $edge;
        }

        return ['nodes' => $nodes, 'edges' => $edges, 'auto_links' => (bool) ($doc['auto_links'] ?? true)];
    }

    /**
     * @param  list<array<string, mixed>>  $maps
     */
    private function write(array $maps): void
    {
        if (! is_dir($this->dir)) {
            mkdir($this->dir, 0775, true);
        }
        file_put_contents($this->dir . '/maps.json', json_encode($maps, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT), LOCK_EX);
    }
}
