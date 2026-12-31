<?php

namespace Arya\PharusTopology\Topology;

/**
 * Cihaz başına elle seçilen simge türü (switch, router, firewall…). storage/app/pharus-topology/icons.json
 * Otomatik tür tahmini yanlışsa yönetici haritadan düzeltir; ayar kaydı ve eklenti güncellemesi bunu silmez.
 */
final class IconStore
{
    public const KINDS = ['switch', 'l3switch', 'router', 'firewall', 'lb', 'server', 'hypervisor', 'storage', 'ap', 'cloud', 'generic',
        'vpn', 'ipsec', 'sslvpn', 'mfa', 'auth', 'waf', 'proxy', 'pc'];

    public function __construct(private readonly string $dir)
    {
    }

    /**
     * @return array<string, string>
     */
    public function all(): array
    {
        $file = $this->dir . '/icons.json';
        if (! is_file($file)) {
            return [];
        }
        $data = json_decode((string) file_get_contents($file), true);

        return is_array($data) ? array_filter($data, fn ($k, $id) => is_string($id) && self::validId($id) && in_array($k, self::KINDS, true), ARRAY_FILTER_USE_BOTH) : [];
    }

    /**
     * kind null ise otomatiğe döner. Oku-değiştir-yaz bir kilit altında; dosya geçiciye yazılıp rename ile
     * değiştirilir (okuyucu yarım dosya görmez). Yazılamazsa false döner.
     */
    public function set(string $id, ?string $kind): bool
    {
        if (! self::validId($id) || ($kind !== null && ! in_array($kind, self::KINDS, true))) {
            return false;
        }
        if (! is_dir($this->dir) && ! @mkdir($this->dir, 0775, true) && ! is_dir($this->dir)) {
            return false;
        }
        $lock = @fopen($this->dir . '/icons.lock', 'c');
        if ($lock === false || ! flock($lock, LOCK_EX)) {
            return false;
        }
        try {
            $all = $this->all();
            if ($kind === null) {
                unset($all[$id]);
            } else {
                $all[$id] = $kind;
            }
            if (count($all) > 20000) {
                return false;
            }
            $tmp = $this->dir . '/icons.json.' . bin2hex(random_bytes(4));
            if (@file_put_contents($tmp, json_encode($all, JSON_UNESCAPED_UNICODE)) === false || ! @rename($tmp, $this->dir . '/icons.json')) {
                @unlink($tmp);

                return false;
            }

            return true;
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    /**
     * Seçimleri grafiğe uygular: kind değişir, otomatik tahmin kind_auto'da kalır.
     *
     * @param  array<string, mixed>  $graph
     * @return array<string, mixed>
     */
    public function apply(array $graph): array
    {
        $all = $this->all();
        foreach ($graph['nodes'] ?? [] as $i => $n) {
            $graph['nodes'][$i]['kind_auto'] = $n['kind'] ?? 'generic';
            if (isset($all[$n['id']])) {
                $graph['nodes'][$i]['kind'] = $all[$n['id']];
                $graph['nodes'][$i]['kind_manual'] = true;
            }
        }

        return $graph;
    }

    public static function validId(string $id): bool
    {
        return (bool) preg_match('/^(d\d{1,10}|x:.{1,200})$/u', $id);
    }
}
