<?php

namespace Arya\PharusTopology\Topology;

/**
 * Plugin ayarları: varsayılanlar + LibreNMS plugin ayarlarından gelen değerler.
 * Ayarlar Plugin Admin › pharus-topology ekranından düzenlenir.
 */
final class Config
{
    public const PLUGIN_NAME = 'pharus-topology';

    /** Katmanların yukarıdan aşağıya sırası. */
    public const LAYERS = ['External', 'Edge', 'Firewall', 'Core', 'Distribution', 'Cloud', 'Access', 'Server', 'OOB'];

    public const LAYER_LABELS = [
        'External' => 'ISP / Dış',
        'Edge' => 'Edge',
        'Firewall' => 'Firewall',
        'Core' => 'Core / Backbone',
        'Distribution' => 'Dağıtım',
        'Cloud' => 'Cloud',
        'Access' => 'Erişim',
        'Server' => 'Sunucu',
        'OOB' => 'OOB / Yönetim',
    ];

    public const DEFAULT_LAYER_RULES = <<<'TXT'
        # regex => Katman   (yukarıdan aşağı ilk eşleşen kazanır; cihaz adı ve hostname üzerinde, büyük/küçük harf duyarsız)
        oob|mgmt|management => OOB
        (^|[-_.])(ext|edge|border|wan)|extsw|edgesw => Edge
        cloud => Cloud
        (^|[-_.])(bb|core|backbone|spine)|bbsw|backbonesw|coresw => Core
        (^|[-_.])(dist|agg|leaf) => Distribution
        (^|[-_.])(esx|srv|server|hv)[0-9-]?|esxi => Server
        TXT;

    public const DEFAULT_SITE_ALIASES = <<<'TXT'
        # Yanlış yazılmış ya da farklı yazılan lokasyonlar => Tek site adı
        Vaul-TR => Vault-TR
        Vault TR => Vault-TR
        ARYA DRC => Arya-IT DRC
        TXT;

    public const DEFAULT_EXTERNAL_IGNORE = 'phone|polycom|yealink|cisco ip phone|grandstream|printer|camera';

    /** @var array<string, mixed> */
    private array $values;

    /**
     * @param  array<string, mixed>  $settings
     */
    public function __construct(array $settings = [])
    {
        $this->values = array_merge([
            'layer_rules' => self::DEFAULT_LAYER_RULES,
            'site_aliases' => self::DEFAULT_SITE_ALIASES,
            'show_external' => '1',
            'link_sources' => 'xdp',
            'default_grouping' => 'group',
            'group_ignore' => '^(firewalls?|esxi servers?)$',
            'external_ignore' => self::DEFAULT_EXTERNAL_IGNORE,
            'util_warn' => '70',
            'util_crit' => '90',
            'refresh_seconds' => '60',
            'noc_refresh_seconds' => '30',
            'noc_hide_rules' => 'ssl|certificate|sertifika',
        ], array_filter($settings, fn ($v) => $v !== null && $v !== ''));
    }

    public function get(string $key): mixed
    {
        return $this->values[$key] ?? null;
    }

    /** @return array<string, mixed> */
    public function all(): array
    {
        return $this->values;
    }

    public function showExternal(): bool
    {
        return (string) $this->values['show_external'] === '1';
    }

    /**
     * ARP/MAC eşleşmesi de kullanılsın mı? ARP komşuluğu kablo değildir (aynı ağda olmak demektir), bu yüzden
     * varsayılan yalnızca LLDP/CDP'dir. Açıksa yalnızca hiç LLDP/CDP komşusu olmayan cihazları bağlamak için kullanılır.
     * xdp: yalnızca LLDP/CDP (varsayılan), xdp_mac: + ARP/MAC, auto: LibreNMS network_map_items ayarını izler.
     */
    public function includeMac(): bool
    {
        $mode = (string) $this->values['link_sources'];
        if ($mode === 'xdp') {
            return false;
        }
        if ($mode === 'xdp_mac') {
            return true;
        }
        $items = ['xdp'];
        try {
            if (class_exists(\App\Facades\LibrenmsConfig::class)) {
                $items = \App\Facades\LibrenmsConfig::get('network_map_items', ['xdp', 'mac']);
            } elseif (class_exists(\LibreNMS\Config::class)) {
                $items = \LibreNMS\Config::get('network_map_items', ['xdp', 'mac']);
            }
        } catch (\Throwable) {
            $items = ['xdp'];
        }

        return in_array('mac', (array) $items, true);
    }

    public function utilWarn(): float
    {
        return max(1, min(100, (float) $this->values['util_warn']));
    }

    public function utilCrit(): float
    {
        return max($this->utilWarn(), min(100, (float) $this->values['util_crit']));
    }

    public function refreshSeconds(): int
    {
        return max(15, (int) $this->values['refresh_seconds']);
    }

    public function nocRefreshSeconds(): int
    {
        return max(10, (int) $this->values['noc_refresh_seconds']);
    }

    /**
     * @return list<array{0: string, 1: string}> [regex, katman]
     */
    public function layerRules(): array
    {
        $rules = [];
        foreach (self::lines((string) $this->values['layer_rules']) as [$pattern, $layer]) {
            $layer = self::canonicalLayer($layer);
            if ($layer !== null && self::validRegex($pattern)) {
                $rules[] = [$pattern, $layer];
            }
        }

        return $rules;
    }

    /**
     * @return array<string, string> küçük harf anahtar => site adı
     */
    public function siteAliases(): array
    {
        $map = [];
        foreach (self::lines((string) $this->values['site_aliases']) as [$from, $to]) {
            $map[mb_strtolower(trim($from))] = trim($to);
        }

        return $map;
    }

    public function externalIgnorePattern(): ?string
    {
        $p = trim((string) $this->values['external_ignore']);

        return $p !== '' && self::validRegex($p) ? $p : null;
    }

    public function groupIgnorePattern(): ?string
    {
        $p = trim((string) $this->values['group_ignore']);

        return $p !== '' && self::validRegex($p) ? $p : null;
    }

    public function defaultGrouping(): string
    {
        $g = (string) $this->values['default_grouping'];

        return in_array($g, ['group', 'cluster', 'location', 'none'], true) ? $g : 'group';
    }

    public function nocHidePattern(): ?string
    {
        $p = trim((string) $this->values['noc_hide_rules']);

        return $p !== '' && self::validRegex($p) ? $p : null;
    }

    public static function canonicalLayer(string $layer): ?string
    {
        $layer = trim($layer);
        foreach (self::LAYERS as $known) {
            if (strcasecmp($known, $layer) === 0) {
                return $known;
            }
        }

        return null;
    }

    public static function validRegex(string $pattern): bool
    {
        return @preg_match(self::delimit($pattern), '') !== false;
    }

    public static function delimit(string $pattern): string
    {
        return '~' . str_replace('~', '\~', $pattern) . '~iu';
    }

    /**
     * "a => b" biçimindeki satırları ayrıştırır; # ile başlayanlar yorumdur.
     *
     * @return list<array{0: string, 1: string}>
     */
    private static function lines(string $text): array
    {
        $out = [];
        foreach (preg_split('/\R/', $text) ?: [] as $line) {
            $line = trim($line);
            if ($line === '' || str_starts_with($line, '#') || ! str_contains($line, '=>')) {
                continue;
            }
            $pos = strrpos($line, '=>');
            $left = trim(substr($line, 0, $pos));
            $right = trim(substr($line, $pos + 2));
            if ($left !== '' && $right !== '') {
                $out[] = [$left, $right];
            }
        }

        return $out;
    }
}
