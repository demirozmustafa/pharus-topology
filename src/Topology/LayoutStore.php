<?php

namespace Arya\PharusTopology\Topology;

/**
 * Elle düzenlenmiş düğüm konumlarını storage/app/pharus-topology/ altında JSON olarak tutar.
 * Plugin ayarlarına yazılmaz; böylece ayarlar kaydedilince yerleşim silinmez.
 */
final class LayoutStore
{
    private const VIEWS = ['layered', 'location', 'free'];

    public function __construct(private readonly string $dir)
    {
    }

    /**
     * @return array<string, array{x: float, y: float}>
     */
    public function get(string $view): array
    {
        $file = $this->file($view);
        if ($file === null || ! is_file($file)) {
            return [];
        }
        $data = json_decode((string) file_get_contents($file), true);

        return is_array($data) ? $data : [];
    }

    /**
     * @param  array<mixed>  $positions
     */
    public function put(string $view, array $positions): int
    {
        $file = $this->file($view);
        if ($file === null) {
            return 0;
        }
        $clean = [];
        foreach ($positions as $id => $pos) {
            if (! is_string($id) || ! preg_match('/^(d\d+|x:.{1,200})$/u', $id) || ! is_array($pos)) {
                continue;
            }
            if (! isset($pos['x'], $pos['y']) || ! is_numeric($pos['x']) || ! is_numeric($pos['y'])) {
                continue;
            }
            $clean[$id] = ['x' => round((float) $pos['x'], 1), 'y' => round((float) $pos['y'], 1)];
            if (count($clean) >= 20000) {
                break;
            }
        }
        if (! is_dir($this->dir)) {
            mkdir($this->dir, 0775, true);
        }
        file_put_contents($file, json_encode($clean, JSON_UNESCAPED_UNICODE), LOCK_EX);

        return count($clean);
    }

    public function forget(string $view): void
    {
        $file = $this->file($view);
        if ($file !== null && is_file($file)) {
            unlink($file);
        }
    }

    private function file(string $view): ?string
    {
        return in_array($view, self::VIEWS, true) ? $this->dir . '/layout-' . $view . '.json' : null;
    }
}
