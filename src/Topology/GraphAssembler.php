<?php

namespace Arya\PharusTopology\Topology;

/**
 * Ham LibreNMS verisinden (cihaz, port, LLDP/CDP link, port-stack, alarm) topoloji grafiği üretir.
 * Veritabanına dokunmaz; bu yüzden birim testiyle doğrudan sınanabilir.
 */
final class GraphAssembler
{
    public function __construct(private readonly Config $config)
    {
    }

    /**
     * @param  list<array<string, mixed>>  $devices  id, name, hostname, ip, hardware, os, version, type, up, maintenance, location, url, icon
     * @param  array<int, array<string, mixed>>  $ports  port_id => id, device_id, name, alias, speed, oper, in_rate, out_rate, type
     * @param  list<array<string, mixed>>  $links  local_port_id, local_device_id, remote_port_id, remote_device_id, remote_hostname, remote_port, remote_platform, protocol
     * @param  list<array{0: int, 1: int}>  $stacks  [high_port_id, low_port_id]
     * @param  array<int, array{critical: int, warning: int}>  $alerts
     * @param  array<int, string>  $groupNames  LibreNMS cihaz grubu id => ad
     * @param  array<int, list<int>>  $deviceGroups  device_id => grup id'leri
     * @param  array<int, array<string, bool>>  $portNames  device_id => küçük harf port adları (adla eşleştirmeyi doğrulamak için)
     * @return array<string, mixed>
     */
    public function assemble(array $devices, array $ports, array $links, array $stacks, array $alerts, array $groupNames = [], array $deviceGroups = [], array $portNames = []): array
    {
        $layerRules = $this->config->layerRules();
        $aliases = $this->config->siteAliases();
        $siteNames = [];

        $nodes = [];
        foreach ($devices as $d) {
            $id = (int) $d['id'];
            [$siteKey, $siteName] = self::siteFor((string) ($d['location'] ?? ''), $aliases);
            $siteNames[$siteKey][$siteName] = ($siteNames[$siteKey][$siteName] ?? 0) + 1;
            $a = $alerts[$id] ?? ['critical' => 0, 'warning' => 0];

            $nodes['d' . $id] = [
                'id' => 'd' . $id,
                'device_id' => $id,
                'name' => (string) $d['name'],
                'hostname' => (string) ($d['hostname'] ?? ''),
                'ip' => (string) ($d['ip'] ?? ''),
                'hardware' => (string) ($d['hardware'] ?? ''),
                'os' => (string) ($d['os'] ?? ''),
                'version' => (string) ($d['version'] ?? ''),
                'site' => $siteKey,
                'location' => (string) ($d['location'] ?? ''),
                'layer' => $layer = $this->layer($d, $layerRules),
                'kind' => $this->kind($d, $layer),
                'status' => $this->deviceStatus($d, $a),
                'alerts' => $a,
                'url' => (string) ($d['url'] ?? ''),
                'icon' => (string) ($d['icon'] ?? ''),
                'external' => false,
                'degree' => 0,
            ];
        }

        // Port -> bağlı olduğu port-channel (üst port)
        $parentOf = [];
        foreach ($stacks as [$high, $low]) {
            $high = (int) $high;
            $low = (int) $low;
            if ($high > 0 && $low > 0 && isset($ports[$high]) && $this->isAggregate($ports[$high])) {
                $parentOf[$low] = $high;
            }
        }

        $ignoreExternal = $this->config->externalIgnorePattern();
        $members = [];   // pairKey => list of member
        $seenPortPairs = [];
        $seenLocalPorts = [];

        // Sıra: LLDP/CDP (iki ucu bilinen) → LLDP/CDP (eksik uç) → ARP/MAC; tekrarlar ilk görülende kalır
        // ARP/MAC yalnızca LLDP/CDP komşusu olmayan cihazları bağlamak için (ARP = aynı ağ, kablo değil)
        $hasXdp = [];
        foreach ($links as $l) {
            if (strtolower((string) ($l['protocol'] ?? '')) !== 'mac') {
                $hasXdp[(int) $l['local_device_id']] = true;
                if (! empty($l['remote_device_id'])) {
                    $hasXdp[(int) $l['remote_device_id']] = true;
                }
            }
        }
        $macAttached = [];
        $rank = fn (array $l) => (strtolower((string) ($l['protocol'] ?? '')) === 'mac' ? 2 : 0) + (empty($l['remote_port_id']) ? 1 : 0);
        usort($links, fn ($a, $b) => $rank($a) <=> $rank($b));
        $xdpPairs = [];

        // LibreNMS bazen LLDP/CDP komşusunu kendi cihazıyla eşleştiremez (remote_device_id = 0).
        // Bu durumda komşu adını Pharus'taki cihaz adlarıyla karşılaştırırız; ama çok müşterili ağda varsayılan adlar ve
        // özel IP blokları çakışabilir. Bu yüzden yalnızca şu koşulların hepsi sağlanırsa bağlarız:
        //  - ad tek bir cihaza denk gelir (IP ile eşleştirme yapılmaz, genel adlar atlanır),
        //  - LLDP'nin bildirdiği uzak port aday cihazda vardır,
        //  - iki cihazın cihaz grupları ayrışmaz (ikisi de gruptaysa en az bir ortak grup; işlev grupları sayılmaz).
        $byName = [];
        foreach ($devices as $d) {
            $keys = [];
            foreach ([$d['hostname'] ?? '', $d['sysname'] ?? '', $d['name'] ?? ''] as $nm) {
                $nm = mb_strtolower(trim((string) $nm));
                if ($nm === '' || filter_var($nm, FILTER_VALIDATE_IP)) {
                    continue;
                }
                $keys[$nm] = true;
                $keys['~' . explode('.', $nm)[0]] = true;
            }
            foreach (array_keys($keys) as $k) {
                $byName[$k][] = (int) $d['id'];
            }
        }
        $ignoreGroup = $this->config->groupIgnorePattern();
        $realGroups = function (int $deviceId) use ($deviceGroups, $groupNames, $ignoreGroup): array {
            return array_values(array_filter($deviceGroups[$deviceId] ?? [], fn ($g) => $ignoreGroup === null || ! preg_match(Config::delimit($ignoreGroup), $groupNames[$g] ?? '')));
        };
        $resolve = function (array $l) use ($byName, $portNames, $realGroups): int {
            $rh = mb_strtolower(trim((string) ($l['remote_hostname'] ?? '')));
            if ($rh === '' || filter_var($rh, FILTER_VALIDATE_IP) || preg_match('~^(fortigate|fgt|fg|switch|router|localhost|ap|firewall|default|unknown|none|cisco|hp|aruba|arista|juniper|mikrotik)([-_ ]?[a-z0-9]{0,6})?$~', $rh)) {
                return 0;
            }
            $ids = $byName[$rh] ?? $byName['~' . explode('.', $rh)[0]] ?? [];
            $ids = array_values(array_unique($ids));
            if (count($ids) !== 1) {
                return 0;
            }
            $cand = $ids[0];
            $ld = (int) $l['local_device_id'];
            if ($cand === $ld) {
                return 0;
            }
            $rport = mb_strtolower(trim((string) ($l['remote_port'] ?? '')));
            if ($rport !== '' && ! empty($portNames[$cand]) && ! isset($portNames[$cand][$rport])) {
                return 0;
            }
            $ga = $realGroups($ld);
            $gb = $realGroups($cand);
            if ($ga && $gb && ! array_intersect($ga, $gb)) {
                return 0;
            }

            return $cand;
        };
        $resolved = [];

        foreach ($links as $l) {
            $lp = (int) $l['local_port_id'];
            $ld = (int) $l['local_device_id'];
            $rp = (int) ($l['remote_port_id'] ?? 0);
            $rd = (int) ($l['remote_device_id'] ?? 0);
            if ($rd === 0 && strtolower((string) ($l['protocol'] ?? '')) !== 'mac') {
                $rd = $resolve($l);
                if ($rd > 0) {
                    $resolved[$lp] = true;
                }
            }

            if (! isset($nodes['d' . $ld])) {
                continue;
            }

            $isMac = strtolower((string) ($l['protocol'] ?? '')) === 'mac';
            if ($rd > 0) {
                if ($rd === $ld || ! isset($nodes['d' . $rd])) {
                    continue;
                }
                $devPair = min($ld, $rd) . '-' . max($ld, $rd);
                if ($isMac) {
                    if (isset($xdpPairs[$devPair]) || (isset($hasXdp[$ld]) && isset($hasXdp[$rd]))) {
                        continue; // iki uç da LLDP/CDP ile zaten haritada; ARP komşuluğu kablo değildir
                    }
                    $orphan = isset($hasXdp[$ld]) ? $rd : $ld;
                    if (isset($macAttached[$orphan])) {
                        continue; // LLDP'siz cihazı tek bir ARP bağlantısıyla haritaya iliştir
                    }
                    $macAttached[$orphan] = true;
                }
                if (! $isMac) {
                    $xdpPairs[$devPair] = true;
                }
                if ($rp > 0) {
                    $pp = min($lp, $rp) . '-' . max($lp, $rp);
                    if (isset($seenPortPairs[$pp])) {
                        continue;
                    }
                    $seenPortPairs[$pp] = true;
                } elseif (isset($seenLocalPorts[$lp])) {
                    continue;
                }
                $seenLocalPorts[$lp] = true;
                if ($rp > 0) {
                    $seenLocalPorts[$rp] = true;
                }
                $target = 'd' . $rd;
            } else {
                if (! $this->config->showExternal()) {
                    continue;
                }
                $rh = trim((string) ($l['remote_hostname'] ?? ''));
                $platform = (string) ($l['remote_platform'] ?? '');
                if ($rh === '' || ($ignoreExternal && preg_match(Config::delimit($ignoreExternal), $rh . ' ' . $platform))) {
                    continue;
                }
                if (isset($seenLocalPorts[$lp])) {
                    continue;
                }
                $seenLocalPorts[$lp] = true;
                $target = 'x:' . mb_strtolower($rh);
                if (! isset($nodes[$target])) {
                    $nodes[$target] = [
                        'id' => $target,
                        'device_id' => null,
                        'name' => self::neighbourName($rh, $platform),
                        'hostname' => $rh,
                        'ip' => '',
                        'hardware' => $platform !== '' ? $platform : (self::neighbourName($rh, '') !== $rh ? $rh : ''),
                        'os' => '',
                        'version' => (string) ($l['remote_version'] ?? ''),
                        'site' => $nodes['d' . $ld]['site'],
                        'location' => $nodes['d' . $ld]['location'],
                        'layer' => 'External',
                        'kind' => $this->externalKind($platform, $rh, (string) ($l['remote_port'] ?? '')),
                        'status' => 'external',
                        'alerts' => ['critical' => 0, 'warning' => 0],
                        'url' => '',
                        'icon' => '',
                        'external' => true,
                        'degree' => 0,
                    ];
                }
            }

            $source = 'd' . $ld;
            $localPort = $ports[$lp] ?? null;
            $remotePort = $rp > 0 ? ($ports[$rp] ?? null) : null;

            $member = [
                'local_port_id' => $lp ?: null,
                'remote_port_id' => $rp ?: null,
                'local_port' => $localPort['name'] ?? '?',
                'remote_port' => $remotePort['name'] ?? (string) ($l['remote_port'] ?? '?'),
                'speed' => (int) ($localPort['speed'] ?? $remotePort['speed'] ?? 0),
                'in_rate' => (float) ($localPort['in_rate'] ?? 0),
                'out_rate' => (float) ($localPort['out_rate'] ?? 0),
                'up' => $this->portUp($localPort) && ($remotePort === null || $this->portUp($remotePort)),
                'protocol' => $isMac ? 'ARP/MAC' : strtoupper((string) ($l['protocol'] ?? '')),
                'mac' => $isMac,
                'local_parent' => isset($parentOf[$lp]) ? ($ports[$parentOf[$lp]]['name'] ?? null) : null,
                'remote_parent' => ($rp > 0 && isset($parentOf[$rp])) ? ($ports[$parentOf[$rp]]['name'] ?? null) : null,
                'local_alias' => (string) ($localPort['alias'] ?? ''),
                'by_name' => isset($resolved[$lp]),
                'media' => self::linkMedia($localPort, $remotePort, (int) ($localPort['speed'] ?? $remotePort['speed'] ?? 0)),
                'from' => $source,
            ];

            // Kenar yönünü sabitle (A-B ve B-A aynı kenar)
            [$a, $b] = strcmp($source, $target) <= 0 ? [$source, $target] : [$target, $source];
            if ($a !== $source) {
                $member = $this->flip($member);
            }
            $members[$a . '|' . $b][] = $member;
        }

        $edges = [];
        foreach ($members as $key => $list) {
            [$a, $b] = explode('|', $key, 2);
            $edges[] = $this->edge($a, $b, $list, $nodes);
            $nodes[$a]['degree']++;
            $nodes[$b]['degree']++;
        }

        $clusters = $this->clusters($nodes, $edges);
        $groups = $this->deviceGroups($nodes, $edges, $groupNames, $deviceGroups);

        // Sitelerin görünen adı: en sık yazılış
        $sites = [];
        foreach ($nodes as $n) {
            $k = $n['site'];
            if (! isset($sites[$k])) {
                $names = $siteNames[$k] ?? [$k => 1];
                arsort($names);
                $sites[$k] = ['id' => $k, 'name' => (string) array_key_first($names), 'devices' => 0, 'problems' => 0];
            }
            if (! $n['external']) {
                $sites[$k]['devices']++;
                if (in_array($n['status'], ['down', 'critical', 'warning'], true)) {
                    $sites[$k]['problems']++;
                }
            }
        }
        foreach ($edges as $e) {
            if (in_array($e['state'], ['down', 'degraded', 'critical', 'warning'], true)) {
                $sites[$nodes[$e['source']]['site']]['problems']++;
            }
        }
        uasort($sites, fn ($x, $y) => [$y['devices'], $x['name']] <=> [$x['devices'], $y['name']]);

        $layersPresent = array_values(array_intersect(Config::LAYERS, array_unique(array_column($nodes, 'layer'))));

        return [
            'generated_at' => gmdate('c'),
            'thresholds' => ['warning' => $this->config->utilWarn(), 'critical' => $this->config->utilCrit()],
            'layers' => array_map(fn ($l) => ['id' => $l, 'name' => Config::LAYER_LABELS[$l]], $layersPresent),
            'sites' => array_values($sites),
            'clusters' => $clusters,
            'groups' => $groups,
            'nodes' => array_values($nodes),
            'edges' => $edges,
            'summary' => $this->summary($nodes, $edges),
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $list
     * @param  array<string, array<string, mixed>>  $nodes
     * @return array<string, mixed>
     */
    private function edge(string $a, string $b, array $list, array $nodes): array
    {
        // ARP/MAC eşleşmesinde aynı cihaz çifti için birden çok VLAN arayüzü olabilir; tek L3 komşuluğu olarak say
        $l3Only = count(array_filter($list, fn ($m) => ! empty($m['mac']))) === count($list);
        if ($l3Only) {
            $list = [$list[0]];
        }
        $count = count($list);
        $upCount = count(array_filter($list, fn ($m) => $m['up']));
        $speed = array_sum(array_column($list, 'speed'));
        $upList = array_filter($list, fn ($m) => $m['up']);
        $upSpeed = array_sum(array_column($upList, 'speed'));
        $in = array_sum(array_column($upList, 'in_rate'));
        $out = array_sum(array_column($upList, 'out_rate'));
        $util = ! $l3Only && $upSpeed > 0 ? round(max($in, $out) * 8 / $upSpeed * 100, 1) : null;

        $sourceDown = $nodes[$a]['status'] === 'down';
        $targetDown = $nodes[$b]['status'] === 'down';

        if ($upCount === 0 || $sourceDown || $targetDown) {
            $state = 'down';
        } elseif ($upCount < $count) {
            $state = 'degraded';
        } elseif ($util !== null && $util >= $this->config->utilCrit()) {
            $state = 'critical';
        } elseif ($util !== null && $util >= $this->config->utilWarn()) {
            $state = 'warning';
        } else {
            $state = 'up';
        }

        $bundle = null;
        $parents = array_values(array_unique(array_filter(array_column($list, 'local_parent'))));
        if (count($parents) === 1) {
            $bundle = $parents[0];
        } elseif ($count > 1) {
            $bundle = $count . ' link';
        }
        if ($l3Only) {
            $bundle = null;
        }

        $isOob = $nodes[$a]['layer'] === 'OOB' || $nodes[$b]['layer'] === 'OOB'
            || count(array_filter($list, fn ($m) => (bool) preg_match('~^(ma|mgmt|management|me0|fxp0)~i', $m['local_port'] . '|' . $m['remote_port']))) === $count;

        return [
            'id' => 'e:' . $a . '|' . $b,
            'source' => $a,
            'target' => $b,
            'count' => $count,
            'up_count' => $upCount,
            'speed' => $speed,
            'speed_label' => $l3Only ? 'L3' : ($count > 1 ? $count . '×' : '') . self::speedLabel($count > 0 ? (int) ($speed / $count) : 0),
            'l3' => $l3Only,
            'media' => $edgeMedia = $l3Only ? 'l3' : self::majorityMedia($list),
            'media_label' => self::MEDIA_LABELS[$edgeMedia] ?? '',
            'media_guess' => ! $l3Only && count(array_filter($list, fn ($m) => $m['media']['guess'])) === count($list),
            'util' => $util,
            'state' => $state,
            'bundle' => $bundle,
            'oob' => $isOob,
            'external' => $nodes[$a]['external'] || $nodes[$b]['external'],
            'inter_site' => $nodes[$a]['site'] !== $nodes[$b]['site'],
            'members' => array_map(fn ($m) => [
                'local_port' => $m['local_port'],
                'remote_port' => $m['remote_port'],
                'local_port_id' => $m['local_port_id'],
                'remote_port_id' => $m['remote_port_id'],
                'speed' => $m['speed'],
                'speed_label' => self::speedLabel($m['speed']),
                'util' => empty($m['mac']) && $m['speed'] > 0 && $m['up'] ? round(max($m['in_rate'], $m['out_rate']) * 8 / $m['speed'] * 100, 1) : null,
                'up' => $m['up'],
                'protocol' => $m['protocol'],
                'media' => $m['media']['type'],
                'media_label' => self::MEDIA_LABELS[$m['media']['type']] ?? '',
                'media_guess' => $m['media']['guess'],
                'xcvr' => $m['media']['xcvr'],
                'by_name' => ! empty($m['by_name']),
            ], $list),
            'by_name' => count(array_filter($list, fn ($m) => ! empty($m['by_name']))) > 0,
        ];
    }

    /**
     * @param  array<string, mixed>  $m
     * @return array<string, mixed>
     */
    private function flip(array $m): array
    {
        return array_merge($m, [
            'local_port_id' => $m['remote_port_id'],
            'remote_port_id' => $m['local_port_id'],
            'local_port' => $m['remote_port'],
            'remote_port' => $m['local_port'],
            'local_parent' => $m['remote_parent'],
            'remote_parent' => $m['local_parent'],
            // Doluluk her iki yönde aynı hattı ölçer; giriş/çıkış yer değiştirir
            'in_rate' => $m['out_rate'],
            'out_rate' => $m['in_rate'],
        ]);
    }

    /**
     * LibreNMS cihaz grupları. Bir cihaz birden çok grupta olabilir; haritadaki kutusu en dar (en az üyeli) grubudur.
     * "Kutu olarak kullanılmayacak gruplar" ayarına uyan işlev grupları (ör. Firewalls) yalnızca başka grubu yoksa kullanılır.
     * Dış komşular bağlı oldukları cihazın grubuna girer.
     *
     * @param  array<string, array<string, mixed>>  $nodes
     * @param  list<array<string, mixed>>  $edges
     * @param  array<int, string>  $groupNames
     * @param  array<int, list<int>>  $deviceGroups
     * @return list<array<string, mixed>>
     */
    private function deviceGroups(array &$nodes, array $edges, array $groupNames, array $deviceGroups): array
    {
        $size = [];
        foreach ($deviceGroups as $did => $gids) {
            if (isset($nodes['d' . $did])) {
                foreach ($gids as $gid) {
                    $size[$gid] = ($size[$gid] ?? 0) + 1;
                }
            }
        }
        $ignore = $this->config->groupIgnorePattern();
        $isIgnored = fn (int $gid) => $ignore !== null && preg_match(Config::delimit($ignore), $groupNames[$gid] ?? '');
        $order = function (array $gids) use ($size, $groupNames, $isIgnored): array {
            $gids = array_values(array_unique(array_filter($gids, fn ($g) => isset($groupNames[$g]))));
            usort($gids, fn ($a, $b) => [(int) $isIgnored($a), $size[$a] ?? 0, $groupNames[$a]] <=> [(int) $isIgnored($b), $size[$b] ?? 0, $groupNames[$b]]);

            return array_map(fn ($g) => 'g' . $g, $gids);
        };

        foreach ($nodes as $id => $n) {
            if (! $n['external']) {
                $list = $order($deviceGroups[$n['device_id']] ?? []);
                $nodes[$id]['groups'] = $list ?: ['g0'];
                $nodes[$id]['group'] = $nodes[$id]['groups'][0];
            }
        }
        foreach ($nodes as $id => $n) {
            if ($n['external']) {
                $nodes[$id]['groups'] = ['g0'];
                foreach ($edges as $e) {
                    if ($e['source'] === $id || $e['target'] === $id) {
                        $other = $e['source'] === $id ? $e['target'] : $e['source'];
                        $nodes[$id]['groups'] = [$nodes[$other]['group'] ?? 'g0'];
                        break;
                    }
                }
                $nodes[$id]['group'] = $nodes[$id]['groups'][0];
            }
        }

        $out = [];
        foreach ($nodes as $n) {
            foreach ($n['groups'] as $g) {
                if (! isset($out[$g])) {
                    $gid = (int) substr($g, 1);
                    $out[$g] = ['id' => $g, 'name' => $gid === 0 ? 'Grupsuz' : $groupNames[$gid], 'devices' => 0, 'problems' => 0, 'ignored' => $gid !== 0 && (bool) $isIgnored($gid)];
                }
                if (! $n['external']) {
                    $out[$g]['devices']++;
                    if (in_array($n['status'], ['down', 'critical', 'warning'], true)) {
                        $out[$g]['problems']++;
                    }
                }
            }
        }
        foreach ($edges as $e) {
            if (in_array($e['state'], ['down', 'degraded', 'critical', 'warning'], true)) {
                $out[$nodes[$e['source']]['group']]['problems']++;
            }
        }
        uasort($out, fn ($x, $y) => [$x['id'] === 'g0', -$x['devices'], $x['name']] <=> [$y['id'] === 'g0', -$y['devices'], $y['name']]);

        return array_values($out);
    }

    /**
     * Bağlantı kümeleri: LLDP/CDP (ve açıksa ARP/MAC) ile birbirine bağlı cihazlar tek küme olur.
     * Lokasyon alanına güvenilmez; kümeye yalnızca ad vermek için en sık geçen lokasyon kullanılır.
     * Kayıtlı lokasyonu kümesinin çoğunluğuyla uyuşmayan cihazlar işaretlenir.
     *
     * @param  array<string, array<string, mixed>>  $nodes  (referansla: cluster ve location_mismatch alanları eklenir)
     * @param  list<array<string, mixed>>  $edges
     * @return list<array<string, mixed>>
     */
    private function clusters(array &$nodes, array $edges): array
    {
        $parent = [];
        $find = function (string $x) use (&$parent, &$find): string {
            if ($parent[$x] === $x) {
                return $x;
            }

            return $parent[$x] = $find($parent[$x]);
        };
        foreach ($nodes as $id => $n) {
            $parent[$id] = $id;
        }
        foreach ($edges as $e) {
            $a = $find($e['source']);
            $b = $find($e['target']);
            if ($a !== $b) {
                $parent[$a] = $b;
            }
        }

        $members = [];
        foreach ($nodes as $id => $n) {
            $members[$find($id)][] = $id;
        }
        uasort($members, fn ($x, $y) => count($y) <=> count($x));

        $out = [];
        $i = 0;
        foreach ($members as $ids) {
            $cid = 'c' . (++$i);
            $locCount = [];
            $locName = [];
            $hub = null;
            foreach ($ids as $id) {
                $n = $nodes[$id];
                if ($hub === null || $n['degree'] > $nodes[$hub]['degree']) {
                    $hub = $id;
                }
                if ($n['external'] || $n['site'] === '__none') {
                    continue;
                }
                $locCount[$n['site']] = ($locCount[$n['site']] ?? 0) + 1;
                $locName[$n['site']] ??= $n['location'] !== '' ? $n['location'] : $n['site'];
            }
            arsort($locCount);
            $internal = count(array_filter($ids, fn ($id) => ! $nodes[$id]['external']));
            $majority = array_key_first($locCount);
            $majorityCount = $majority !== null ? $locCount[$majority] : 0;

            if ($majority !== null) {
                $name = $locName[$majority] . (count($locCount) > 1 ? ' +' . (count($locCount) - 1) : '');
            } else {
                $name = $internal > 1 ? $nodes[$hub]['name'] . ' kümesi' : ($nodes[$hub]['location'] !== '' ? $nodes[$hub]['location'] : 'Lokasyonsuz');
            }

            $trusted = $majority !== null && $internal >= 3 && $majorityCount >= 2 && $majorityCount * 2 > $internal;
            $problems = 0;
            foreach ($ids as $id) {
                $nodes[$id]['cluster'] = $cid;
                $nodes[$id]['location_mismatch'] = null;
                if ($trusted && ! $nodes[$id]['external'] && $nodes[$id]['site'] !== $majority) {
                    $nodes[$id]['location_mismatch'] = $locName[$majority];
                }
                if (in_array($nodes[$id]['status'], ['down', 'critical', 'warning'], true)) {
                    $problems++;
                }
            }

            $out[] = [
                'id' => $cid,
                'name' => $name,
                'devices' => $internal,
                'hub' => $nodes[$hub]['name'],
                'locations' => array_map(fn ($k) => ['name' => $locName[$k], 'devices' => $locCount[$k]], array_keys($locCount)),
                'problems' => $problems,
            ];
        }

        // Kenar sorunlarını kümelere ekle
        $index = array_flip(array_column($out, 'id'));
        foreach ($edges as $e) {
            if (in_array($e['state'], ['down', 'degraded', 'critical', 'warning'], true)) {
                $out[$index[$nodes[$e['source']]['cluster']]]['problems']++;
            }
        }

        return $out;
    }

    /**
     * @param  array<string, array<string, mixed>>  $nodes
     * @param  list<array<string, mixed>>  $edges
     * @return array<string, int>
     */
    private function summary(array $nodes, array $edges): array
    {
        $internal = array_filter($nodes, fn ($n) => ! $n['external']);
        $count = fn (array $items, string $field, array $values) => count(array_filter($items, fn ($i) => in_array($i[$field], $values, true)));

        return [
            'devices' => count($internal),
            'devices_down' => $count($internal, 'status', ['down']),
            'devices_critical' => $count($internal, 'status', ['critical']),
            'devices_warning' => $count($internal, 'status', ['warning']),
            'links' => array_sum(array_column($edges, 'count')),
            'edges' => count($edges),
            'edges_down' => $count($edges, 'state', ['down']),
            'edges_degraded' => $count($edges, 'state', ['degraded']),
            'edges_high_util' => $count($edges, 'state', ['warning', 'critical']),
            'external' => count($nodes) - count($internal),
            'location_mismatch' => count(array_filter($internal, fn ($n) => ! empty($n['location_mismatch']))),
        ];
    }

    /**
     * @param  array<string, mixed>  $d
     * @param  list<array{0: string, 1: string}>  $rules
     */
    private function layer(array $d, array $rules): string
    {
        $type = strtolower((string) ($d['type'] ?? ''));
        $os = strtolower((string) ($d['os'] ?? ''));
        if ($type === 'firewall' || preg_match('~^(fortigate|fortios|pfsense|opnsense|panos|asa|checkpoint|sonicwall|junos-srx|sophos)~', $os)) {
            return 'Firewall';
        }

        $subject = trim(($d['name'] ?? '') . ' ' . ($d['hostname'] ?? ''));
        foreach ($rules as [$pattern, $layer]) {
            if (preg_match(Config::delimit($pattern), $subject)) {
                return $layer;
            }
        }

        return match ($type) {
            'server', 'storage' => 'Server',
            'wireless', 'network', 'appliance' => 'Access',
            default => in_array($os, ['linux', 'windows', 'vmware', 'esxi', 'proxmox'], true) ? 'Server' : 'Access',
        };
    }

    /**
     * Haritadaki simge: switch, l3switch, router, firewall, lb, server, hypervisor, storage, ap, cloud, generic
     *
     * @param  array<string, mixed>  $d
     */
    private function kind(array $d, string $layer): string
    {
        $type = strtolower((string) ($d['type'] ?? ''));
        $os = strtolower((string) ($d['os'] ?? ''));
        $hw = strtolower((string) ($d['hardware'] ?? ''));

        if (preg_match('~(fortiadc|f5|bigip|netscaler|citrix|a10|kemp|loadbalancer|haproxy)~', $os . ' ' . $hw)) {
            return 'lb';
        }
        if ($layer === 'Firewall') {
            return 'firewall';
        }
        if ($type === 'wireless' || preg_match('~(^|[^a-z])(ap|unifi|aironet|aruba-?instant|cambium)~', $os . ' ' . $hw)) {
            return 'ap';
        }
        if ($type === 'storage' || preg_match('~(netapp|ontap|dell-?emc|powerstore|unity|3par|primera|nimble|purestorage|synology|qnap|brocade|fabricos)~', $os . ' ' . $hw)) {
            return 'storage';
        }
        if (in_array($os, ['vmware', 'esxi', 'vcenter', 'proxmox', 'xenserver', 'hyperv', 'nutanix'], true) || preg_match('~(esxi|vmware esx)~', $hw)) {
            return 'hypervisor';
        }
        if ($type === 'server' || in_array($os, ['linux', 'windows', 'freebsd', 'solaris', 'ibmi'], true)) {
            return 'server';
        }
        if (preg_match('~(iosxr|junos|vyos|routeros|mikrotik|edgeos|vrp|asr|isr|mx\d|router)~', $os . ' ' . $hw) && ! preg_match('~(switch|ex\d|qfx)~', $hw)) {
            return 'router';
        }
        if ($type === 'network' || $type === '' || preg_match('~(switch|eos|nxos|ios|procurve|arubaos|comware|dnos|cumulus|edgeswitch)~', $os)) {
            return in_array($layer, ['Core', 'Edge', 'Distribution'], true) ? 'l3switch' : 'switch';
        }

        return 'generic';
    }

    /**
     * Bazı cihazlar LLDP/CDP'de ad yerine sistem açıklaması gönderir ("Cisco IOS Software, C860 Software (...)").
     * Haritada kısa ve okunur bir ad göster; tam metin panelde donanım olarak kalır.
     */
    public static function neighbourName(string $remoteHostname, string $platform): string
    {
        $rh = trim($remoteHostname);
        if (mb_strlen($rh) <= 40 && ! preg_match('~,|\(|software|version~i', $rh)) {
            return $rh;
        }
        if (preg_match('~^(cisco)\s+ios(?:-xe)?\s+software,?\s+([A-Za-z0-9-]+)~i', $rh, $m)) {
            return 'Cisco ' . preg_replace('~-?software$~i', '', $m[2]);
        }
        $first = trim(preg_split('~[,(\n]~', $rh)[0]);

        return mb_strlen($first) > 32 ? mb_substr($first, 0, 30) . '…' : ($first !== '' ? $first : 'Bilinmeyen komşu');
    }

    /**
     * Pharus'ta izlenmeyen LLDP/CDP komşusunun simgesi. LLDP komşuları çoğunlukla ağ cihazıdır;
     * bulut simgesi yalnızca ISP / operatör cihazı olduğu anlaşılanlara verilir.
     */
    private function externalKind(string $platform, string $hostname = '', string $port = ''): string
    {
        $p = strtolower($platform);
        $h = strtolower($hostname);
        if (preg_match('~(isp|telekom|turktelekom|superonline|turknet|vodafone|turkcell|kablonet|millenicom|netdirekt|ttnet|-ont|ont-)~', $h . ' ' . $p)
            || preg_match('~(^|[-_.])(pe|ce|bras|bng)\d*([-_.]|$)~', $h)) {
            return 'cloud';
        }
        if (preg_match('~(fortigate|fortinet|palo ?alto|pan-os|asa|firepower|firewall|srx|checkpoint|sophos|pfsense)~', $p . ' ' . $h)) {
            return 'firewall';
        }
        if (preg_match('~(vmware|esx|vmnic|proxmox|hyper-v)~', $p . ' ' . $port . ' ' . $h)) {
            return 'hypervisor';
        }
        if (preg_match('~(linux|windows|server|ubuntu|debian|centos|red hat)~', $p)) {
            return 'server';
        }
        if (preg_match('~(access ?point|aironet|unifi ?ap|aruba ap|cambium|(^|[-_ ])ap\d*($|[-_ ]))~i', $p . ' ' . $hostname) || preg_match('~AP\d*$~', $hostname)) {
            return 'ap';
        }
        if (preg_match('~(juniper mx|asr\d|isr\d|router|mikrotik|routeros|huawei ne|nokia 7750|vyos|c8\d\d|c19\d\d|c29\d\d|c39\d\d|c11\d\d)~', $p . ' ' . $h)) {
            return 'router';
        }
        if (preg_match('~(ipecs|emg\d|pbx|santral|avaya|mitel|3cx|grandstream|ip ?phone|polycom|yealink|printer|camera|nvr|dvr|ups)~', $p . ' ' . $h)) {
            return 'generic';
        }

        return 'switch';
    }

    /**
     * @param  array<string, mixed>  $d
     * @param  array{critical: int, warning: int}  $a
     */
    private function deviceStatus(array $d, array $a): string
    {
        if (empty($d['up'])) {
            return 'down';
        }
        if (! empty($d['maintenance'])) {
            return 'maintenance';
        }
        if ($a['critical'] > 0) {
            return 'critical';
        }
        if ($a['warning'] > 0) {
            return 'warning';
        }

        return 'up';
    }

    /**
     * @param  array<string, string>  $aliases
     * @return array{0: string, 1: string}
     */
    public static function siteFor(string $location, array $aliases): array
    {
        $loc = trim(preg_replace('/\s+/u', ' ', $location) ?? '');
        if ($loc === '') {
            return ['__none', 'Lokasyonsuz'];
        }
        $loc = $aliases[mb_strtolower($loc)] ?? $loc;
        // Aynı yerin farklı yazılışlarını (büyük/küçük harf, tire/boşluk) tek sitede topla
        $key = preg_replace('/[^\p{L}\p{N}]+/u', '', mb_strtolower($loc)) ?: '__none';

        return [$key, $loc];
    }

    /**
     * @param  array<string, mixed>|null  $port
     */
    private function portUp(?array $port): bool
    {
        if ($port === null) {
            return true; // bilinmiyorsa (dış komşu) yerel tarafa güven
        }

        return strtolower((string) ($port['oper'] ?? 'up')) === 'up';
    }

    /**
     * @param  array<string, mixed>  $port
     */
    private function isAggregate(array $port): bool
    {
        return (string) ($port['type'] ?? '') === 'ieee8023adLag'
            || (bool) preg_match('~^(po|port-channel|bond|ae|lag|trk|bridge-aggregation|eth-trunk)~i', (string) ($port['name'] ?? ''));
    }

    public const MEDIA_LABELS = [
        'fiber_sm' => 'Fiber SM', 'fiber_mm' => 'Fiber MM', 'fiber' => 'Fiber', 'dac' => 'DAC', 'copper' => 'Bakır',
        'wireless' => 'Kablosuz', 'virtual' => 'Sanal', 'l3' => 'ARP/MAC', 'unknown' => '',
    ];

    /**
     * Link kablo tipi. Önce SFP/transceiver kaydı (tip, konnektör, kablo, dalga boyu), sonra port tipi ve adı.
     * Transceiver bilgisi yoksa hıza ve port adına göre tahmin edilir (guess = true).
     *
     * @param  array<string, mixed>|null  $a
     * @param  array<string, mixed>|null  $b
     * @return array{type: string, guess: bool, xcvr: string}
     */
    public static function linkMedia(?array $a, ?array $b, int $speed): array
    {
        foreach ([$a, $b] as $p) {
            if ($p && ! empty($p['xcvr'])) {
                $x = $p['xcvr'];
                $txt = strtolower($x['type'] . ' ' . $x['connector'] . ' ' . $x['cable']);
                $desc = trim(implode(' ', array_filter([$x['vendor'], $x['model'], $x['type']])));
                if (preg_match('~(copper pigtail|twinax|dac|passive cable|active cable|[0-9]base-?cr|cr4?\b|direct attach)~', $txt)) {
                    return ['type' => 'dac', 'guess' => false, 'xcvr' => $desc];
                }
                if (preg_match('~(base-?t\b|rj-?45|copper)~', $txt)) {
                    return ['type' => 'copper', 'guess' => false, 'xcvr' => $desc];
                }
                $wl = (int) $x['wavelength'];
                if (preg_match('~(base-?(lr|er|zr|lx|ex|zx|bx)|lr4|er4|\bsm\b|single|smf|os2)~', $txt) || $wl >= 1270) {
                    return ['type' => 'fiber_sm', 'guess' => false, 'xcvr' => $desc];
                }
                if (preg_match('~(base-?(sr|sx)|sr4|\bmm\b|multi|mmf|om[1-5])~', $txt) || ($wl > 0 && $wl < 1000)) {
                    return ['type' => 'fiber_mm', 'guess' => false, 'xcvr' => $desc];
                }

                return ['type' => 'fiber', 'guess' => false, 'xcvr' => $desc];
            }
        }
        $names = strtolower(($a['name'] ?? '') . ' ' . ($b['name'] ?? ''));
        $types = ($a['type'] ?? '') . ' ' . ($b['type'] ?? '');
        if (str_contains($types, 'ieee80211') || preg_match('~(wlan|radio|wifi|ath\d|wl\d)~', $names)) {
            return ['type' => 'wireless', 'guess' => false, 'xcvr' => ''];
        }
        if (preg_match('~(tunnel|propVirtual|l2vlan|l3ipvlan|softwareLoopback)~', $types) || preg_match('~(^|\s)(tun|tunnel|ipsec|gre|vti|vlan)~', $names)) {
            return ['type' => 'virtual', 'guess' => false, 'xcvr' => ''];
        }
        if ($speed >= 10_000_000_000 || preg_match('~(^|\s)(te|tengig|twe|twentyfive|fo|forty|hu|hundred|xe-|et-|sfp)~', $names)) {
            return ['type' => 'fiber', 'guess' => true, 'xcvr' => ''];
        }
        if ($speed > 0) {
            return ['type' => 'copper', 'guess' => true, 'xcvr' => ''];
        }

        return ['type' => 'unknown', 'guess' => true, 'xcvr' => ''];
    }

    /**
     * @param  list<array<string, mixed>>  $list
     */
    private static function majorityMedia(array $list): string
    {
        $count = [];
        foreach ($list as $m) {
            $t = $m['media']['type'];
            $count[$t] = ($count[$t] ?? 0) + ($m['media']['guess'] ? 1 : 10); // kesin bilgi tahminden ağır basar
        }
        arsort($count);

        return (string) array_key_first($count);
    }

    public static function speedLabel(int $bps): string
    {
        if ($bps <= 0) {
            return '?';
        }
        foreach ([[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'K']] as [$div, $unit]) {
            if ($bps >= $div) {
                $v = $bps / $div;

                return (fmod($v, 1.0) === 0.0 ? (string) (int) $v : (string) round($v, 1)) . $unit;
            }
        }

        return $bps . 'b';
    }
}
