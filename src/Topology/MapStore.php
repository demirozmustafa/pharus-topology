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
    public function save(?string $id, string $name, array $state, array $positions, string $user): array
    {
        $maps = $this->all();
        $now = gmdate('c');
        $map = [
            'id' => $id ?: substr(bin2hex(random_bytes(6)), 0, 10),
            'name' => mb_substr(trim($name), 0, 120) ?: 'Adsız harita',
            'state' => $this->cleanState($state),
            'positions' => $this->cleanPositions($positions),
            'updated_at' => $now,
            'updated_by' => $user,
        ];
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
