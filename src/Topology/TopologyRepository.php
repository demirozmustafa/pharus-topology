<?php

namespace Arya\PharusTopology\Topology;

use App\Models\Device;
use App\Models\Link;
use App\Models\Port;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * LibreNMS veritabanından topoloji için gereken veriyi, kullanıcının yetkisine göre okur.
 * Yalnızca okuma yapar; LibreNMS tablolarına yazmaz.
 */
final class TopologyRepository
{
    /** Aktif sayılan alarm durumları: ACTIVE, WORSE, BETTER, CHANGED (ACK hariç) */
    private const ACTIVE_ALERT_STATES = [1, 3, 4, 5];

    public function __construct(private readonly Config $config)
    {
    }

    /**
     * @return array<string, mixed>
     */
    public function graph(User $user): array
    {
        $key = 'pharus-topology:graph:' . $user->getAuthIdentifier() . ':' . md5(serialize($this->config->all()));

        return Cache::remember($key, 20, fn () => $this->build($user));
    }

    /**
     * @return array<string, mixed>
     */
    private function build(User $user): array
    {
        $devices = Device::hasAccess($user)
            ->where('disabled', 0)
            ->with('location:id,location')
            ->select(['device_id', 'hostname', 'sysName', 'display', 'ip', 'hardware', 'os', 'version', 'type', 'status', 'location_id', 'icon', 'features', 'uptime'])
            // timestamp kolonlarının epoch'u DB'den: Carbon ayrıştırması DB oturumu ile PHP saat dilimi farklıysa kayar
            ->selectRaw('UNIX_TIMESTAMP(last_polled) as polled_ts, UNIX_TIMESTAMP(last_discovered) as discovered_ts')
            ->get();

        $deviceIds = $devices->pluck('device_id')->all();

        // ifLastChange cihazın sysUpTime'ına göre zaman damgasıdır (1/100 sn); duvar saatine çevirmek için
        // cihazın son yoklamadaki uptime'ı gerekir. LibreNMS'in port sayfası da aynı hesabı yapar.
        $clock = [];
        foreach ($devices as $d) {
            if ((int) $d->uptime > 0 && (int) $d->polled_ts > 0) {
                $clock[(int) $d->device_id] = [(int) $d->uptime, (int) $d->polled_ts];
            }
        }

        $links = Link::hasAccess($user)
            ->whereIn('local_device_id', $deviceIds)
            ->where('active', 1)
            ->toBase()
            ->get(['local_port_id', 'local_device_id', 'remote_port_id', 'remote_device_id', 'remote_hostname', 'remote_port', 'remote_platform', 'remote_version', 'protocol'])
            ->map(fn ($l) => (array) $l)
            ->all();

        // Network map ile aynı kaynaklar: LLDP/CDP (xdp) + ayarlıysa ARP/MAC eşleşmesi (mac)
        if ($this->config->includeMac() && $deviceIds) {
            $links = array_merge($links, $this->macLinks($deviceIds));
        }

        $portIds = [];
        foreach ($links as $l) {
            $portIds[(int) $l['local_port_id']] = true;
            if (! empty($l['remote_port_id'])) {
                $portIds[(int) $l['remote_port_id']] = true;
            }
        }

        $stacks = [];
        if ($portIds) {
            $stacks = DB::table('ports_stack')
                ->whereIn('low_port_id', array_keys($portIds))
                ->get(['high_port_id', 'low_port_id'])
                ->map(fn ($s) => [(int) $s->high_port_id, (int) $s->low_port_id])
                ->all();
            foreach ($stacks as [$high]) {
                $portIds[$high] = true;
            }
        }

        $ports = [];
        foreach (array_chunk(array_keys($portIds), 1000) as $chunk) {
            Port::whereIn('port_id', $chunk)
                ->toBase()
                ->get(['port_id', 'device_id', 'ifName', 'ifDescr', 'ifAlias', 'ifSpeed', 'ifOperStatus', 'ifInOctets_rate', 'ifOutOctets_rate', 'ifType', 'ifLastChange'])
                ->each(function ($p) use (&$ports, $clock): void {
                    $speed = (int) $p->ifSpeed; // LibreNMS ifHighSpeed'i zaten ifSpeed'e (bps) yazar
                    $ports[(int) $p->port_id] = [
                        'id' => (int) $p->port_id,
                        'device_id' => (int) $p->device_id,
                        'name' => (string) ($p->ifName ?: $p->ifDescr),
                        'alias' => (string) $p->ifAlias,
                        'speed' => $speed,
                        'oper' => (string) $p->ifOperStatus,
                        'in_rate' => (float) $p->ifInOctets_rate,
                        'out_rate' => (float) $p->ifOutOctets_rate,
                        'type' => (string) $p->ifType,
                        'changed_at' => self::degisimZamani($clock[(int) $p->device_id] ?? null, (int) $p->ifLastChange),
                    ];
                });
        }

        // Down portların düşüş zamanı: önce LibreNMS'in kendi olay kaydı ("ifOperStatus: up -> down").
        // ifLastChange yalnız yedek; devices.uptime sysUpTime olmayabilir (bkz. degisimZamani).
        $downIds = array_keys(array_filter($ports, fn ($p) => strtolower($p['oper']) !== 'up'));
        $downDevices = array_values(array_unique(array_map(fn ($id) => $ports[$id]['device_id'], $downIds)));
        foreach (self::olayKaydiDususleri($downIds, $downDevices) as $pid => $ts) {
            $ports[$pid]['changed_at'] = $ts;
        }

        // Kablo tipi için SFP/transceiver bilgisi (LibreNMS 24.x+; tablo yoksa sessizce atla)
        if ($ports && \Illuminate\Support\Facades\Schema::hasTable('transceivers')) {
            foreach (array_chunk(array_keys($ports), 1000) as $chunk) {
                DB::table('transceivers')->whereIn('port_id', $chunk)
                    ->get(['port_id', 'type', 'connector', 'cable', 'wavelength', 'distance', 'vendor', 'model'])
                    ->each(function ($t) use (&$ports): void {
                        if (isset($ports[(int) $t->port_id])) {
                            $ports[(int) $t->port_id]['xcvr'] = [
                                'type' => (string) $t->type, 'connector' => (string) $t->connector, 'cable' => (string) $t->cable,
                                'wavelength' => (int) $t->wavelength, 'distance' => (int) $t->distance,
                                'vendor' => trim((string) $t->vendor), 'model' => trim((string) $t->model),
                            ];
                        }
                    });
            }
        }

        $alerts = [];
        if ($deviceIds) {
            DB::table('alerts')
                ->join('alert_rules', 'alerts.rule_id', '=', 'alert_rules.id')
                ->whereIn('alerts.device_id', $deviceIds)
                ->whereIn('alerts.state', self::ACTIVE_ALERT_STATES)
                ->groupBy('alerts.device_id', 'alert_rules.severity')
                ->selectRaw('alerts.device_id, alert_rules.severity, count(*) as c')
                ->get()
                ->each(function ($row) use (&$alerts): void {
                    $id = (int) $row->device_id;
                    $alerts[$id] ??= ['critical' => 0, 'warning' => 0];
                    if ($row->severity === 'critical') {
                        $alerts[$id]['critical'] += (int) $row->c;
                    } elseif ($row->severity === 'warning') {
                        $alerts[$id]['warning'] += (int) $row->c;
                    }
                });
        }

        $groupNames = [];
        $deviceGroups = [];
        if ($deviceIds) {
            foreach (array_chunk($deviceIds, 2000) as $chunk) {
                DB::table('device_group_device')->whereIn('device_id', $chunk)->get(['device_group_id', 'device_id'])
                    ->each(function ($r) use (&$deviceGroups): void {
                        $deviceGroups[(int) $r->device_id][] = (int) $r->device_group_id;
                    });
            }
            $groupIds = array_values(array_unique(array_merge([], ...array_values($deviceGroups))));
            if ($groupIds) {
                $groupNames = DB::table('device_groups')->whereIn('id', $groupIds)->pluck('name', 'id')
                    ->mapWithKeys(fn ($name, $id) => [(int) $id => (string) $name])->all();
            }
        }

        // Adla eşleştirmeyi doğrulamak için cihazların port adları
        $portNames = [];
        $macIndex = [];
        foreach (array_chunk($deviceIds, 500) as $chunk) {
            DB::table('ports')->whereIn('device_id', $chunk)->where('deleted', 0)->get(['port_id', 'device_id', 'ifName', 'ifDescr', 'ifPhysAddress'])
                ->each(function ($p) use (&$portNames, &$macIndex): void {
                    $mac = strtolower(preg_replace('~[^0-9a-fA-F]~', '', (string) $p->ifPhysAddress) ?? '');
                    if (strlen($mac) === 12 && $mac !== '000000000000' && $mac !== 'ffffffffffff') {
                        $macIndex[$mac][] = ['device_id' => (int) $p->device_id, 'port_id' => (int) $p->port_id, 'name' => (string) ($p->ifName ?: $p->ifDescr)];
                    }
                    foreach ([$p->ifName, $p->ifDescr] as $n) {
                        if ($n !== null && $n !== '') {
                            $portNames[(int) $p->device_id][mb_strtolower((string) $n)] = true;
                        }
                    }
                });
        }

        $deviceRows = $devices->map(fn (Device $d) => [
            'id' => $d->device_id,
            'name' => $d->displayName() ?: ((string) $d->sysName ?: $d->hostname),
            'sysname' => (string) $d->sysName,
            'hostname' => $d->hostname,
            'ip' => (string) ($d->ip ?? $d->hostname),
            'hardware' => (string) $d->hardware,
            'os' => (string) $d->os,
            'version' => (string) $d->version,
            'type' => (string) $d->type,
            'up' => (bool) $d->status,
            'maintenance' => false,
            'location' => $d->location?->location,
            'url' => self::deviceUrl((int) $d->device_id),
            'icon' => asset($d->icon),
        ])->all();

        $graph = (new GraphAssembler($this->config))->assemble($deviceRows, $ports, $links, $stacks, $alerts, $groupNames, $deviceGroups, $portNames, $macIndex);
        $graph['sources'] = $this->config->includeMac() ? ['LLDP/CDP', 'ARP/MAC'] : ['LLDP/CDP'];
        // "son keşif": LLDP/CDP komşulukları keşif (discovery) turunda yenilenir
        $kesif = $devices->map(fn (Device $d) => (int) $d->discovered_ts)->max();
        $graph['discovered_at'] = $kesif ?: null;
        // En yeni keşif, haftalarca keşfedilmemiş cihazları saklamasın: 2 günden eski keşifli (up) cihaz sayısı
        $graph['discovered_stale'] = $devices->filter(fn (Device $d) => (int) $d->status === 1 && (int) $d->discovered_ts > 0 && (int) $d->discovered_ts < time() - 2 * 86400)->count();

        return $graph;
    }

    /**
     * LibreNMS network map'teki "mac" bağlantılarıyla aynı mantık (Port::macLinkedPorts):
     * bir portun ARP tablosundaki IP, başka bir cihazın aynı MAC'e sahip portundaki IP ise iki port komşudur.
     *
     * @param  list<int>  $deviceIds
     * @return list<array<string, mixed>>
     */
    private function macLinks(array $deviceIds): array
    {
        $rows = [];
        foreach (array_chunk($deviceIds, 2000) as $chunk) {
            DB::table('ipv4_mac as m')
                ->join('ports as lp', 'lp.port_id', '=', 'm.port_id')
                ->join('ports as rp', 'rp.ifPhysAddress', '=', 'm.mac_address')
                ->join('ipv4_addresses as a', function ($j): void {
                    $j->on('a.ipv4_address', '=', 'm.ipv4_address')->on('a.port_id', '=', 'rp.port_id');
                })
                ->whereNotIn('m.mac_address', ['000000000000', 'ffffffffffff'])
                ->whereIn('lp.device_id', $chunk)
                ->whereIn('rp.device_id', $deviceIds)
                ->whereColumn('lp.device_id', '!=', 'rp.device_id')
                ->distinct()
                ->get(['m.port_id as local_port_id', 'lp.device_id as local_device_id', 'rp.port_id as remote_port_id', 'rp.device_id as remote_device_id'])
                ->each(function ($r) use (&$rows): void {
                    $rows[] = [
                        'local_port_id' => (int) $r->local_port_id,
                        'local_device_id' => (int) $r->local_device_id,
                        'remote_port_id' => (int) $r->remote_port_id,
                        'remote_device_id' => (int) $r->remote_device_id,
                        'remote_hostname' => '',
                        'remote_port' => '',
                        'remote_platform' => '',
                        'remote_version' => '',
                        'protocol' => 'mac',
                    ];
                });
        }

        return $rows;
    }

    /**
     * NOC ekranı için aktif alarm listesi (en yeni ve en ağır önce).
     *
     * @return list<array<string, mixed>>
     */
    public function activeAlerts(User $user, bool $withAcked = false): array
    {
        $deviceIds = Device::hasAccess($user)->where('disabled', 0)->pluck('device_id')->all();
        if (! $deviceIds) {
            return [];
        }
        $hide = $this->config->nocHidePattern();

        return DB::table('alerts')
            ->join('alert_rules', 'alerts.rule_id', '=', 'alert_rules.id')
            ->join('devices', 'alerts.device_id', '=', 'devices.device_id')
            ->leftJoin('locations', 'devices.location_id', '=', 'locations.id')
            ->whereIn('alerts.device_id', $deviceIds)
            ->whereIn('alerts.state', $withAcked ? array_merge(self::ACTIVE_ALERT_STATES, [2]) : self::ACTIVE_ALERT_STATES)
            ->orderByRaw("FIELD(alert_rules.severity, 'critical', 'warning', 'ok')")
            ->orderByDesc('alerts.timestamp')
            ->limit(500)
            // UNIX_TIMESTAMP: tarayıcı saat dilimine bağlı kalmadan süre hesabı (metin tarih sunucu dilimindedir)
            ->select(['alerts.id', 'alerts.device_id', 'alerts.timestamp', 'alerts.state', 'alert_rules.name as rule', 'alert_rules.severity', 'devices.hostname', 'devices.sysName', 'devices.display', 'locations.location'])
            ->selectRaw('UNIX_TIMESTAMP(alerts.timestamp) as ts')
            ->get()
            ->map(fn ($a) => [
                'id' => (int) $a->id,
                'device_id' => (int) $a->device_id,
                'device' => (string) ($a->display ?: ($a->sysName ?: $a->hostname)),
                'rule' => (string) $a->rule,
                'severity' => (string) $a->severity,
                'location' => (string) $a->location,
                'timestamp' => (string) $a->timestamp,
                'ts' => (int) $a->ts,
                'ack' => (int) $a->state === 2,
                'hidden' => $hide !== null && (bool) preg_match(Config::delimit($hide), (string) $a->rule),
                'url' => self::deviceUrl((int) $a->device_id, 'alerts'),
            ])
            ->all();
    }


    /** 2^32 / 100 saniye: sysUpTime (timeticks) bu sürede sıfıra döner */
    public const SYSUPTIME_SARMA = 42_949_672;

    /**
     * Portların son ifOperStatus değişikliği (LibreNMS eventlog, type=interface, reference=port_id).
     * eventlog.datetime "datetime" kolonudur, LibreNMS'in PHP'si kendi saat diliminde yazar; PHP'de aynı dilimle okunur.
     *
     * eventlog'da reference indeksli değil: sorgu device_id indeksine (down portların cihazları) ve 30 günlük
     * pencereye (LibreNMS eventlog_purge varsayılanı) dayanır; "-> NULL" (SNMP anlık kopması) satırları sayılmaz.
     *
     * @param  list<int>  $portIds
     * @param  list<int>  $deviceIds  down portların cihazları
     * @return array<int, int> port_id => unix
     */
    public static function olayKaydiDususleri(array $portIds, array $deviceIds): array
    {
        $out = [];
        if (! $portIds || ! $deviceIds) {
            return $out;
        }
        foreach (array_chunk($portIds, 500) as $chunk) {
            try {
                DB::table('eventlog')->whereIn('device_id', $deviceIds)->where('type', 'interface')
                    ->whereIn('reference', array_map('strval', $chunk))
                    ->where('message', 'like', 'ifOperStatus:%')
                    ->where('message', 'not like', '%-> NULL')
                    ->where('datetime', '>=', date('Y-m-d H:i:s', time() - 30 * 86400))
                    ->groupBy('reference')
                    ->selectRaw('reference, MAX(datetime) as son')
                    ->get()
                    ->each(function ($r) use (&$out): void {
                        $ts = strtotime((string) $r->son);
                        if ($ts !== false && $ts > 0) {
                            $out[(int) $r->reference] = $ts;
                        }
                    });
            } catch (\Throwable) {
                return $out; // eventlog yoksa ya da şema farklıysa yedek yola düş
            }
        }

        return $out;
    }

    /**
     * Portun son durum değişikliğinin unix zamanı; bilinmiyorsa null.
     * ifLastChange 0 ise ya da cihaz o porttan sonra yeniden başladıysa (sayaç uptime'ı aşar) güvenilmez.
     *
     * @param  array{0:int,1:int}|null  $clock  [uptime sn, son yoklama unix]
     */
    public static function degisimZamani(?array $clock, int $ifLastChange): ?int
    {
        if ($clock === null || $ifLastChange <= 0) {
            return null;
        }
        [$uptime, $polled] = $clock;
        // LibreNMS uptime'ı sysUpTime / snmpEngineTime / hrSystemUptime'ın en büyüğü olarak yazar; sysUpTime
        // 32 bitte 497,1 günde sarar. Uptime bu sınırı aştıysa ifLastChange'in tabanı bilinmez: süre uydurma.
        if ($uptime >= self::SYSUPTIME_SARMA) {
            return null;
        }
        $since = intdiv($ifLastChange, 100);
        if ($since > $uptime) {
            return null;
        }

        return $polled - ($uptime - $since);
    }
    /** LibreNMS'in kendi cihaz adresi (/device/{id}/{tab}); eski "device=…/tab=…" biçimi yeni sürümlerde 404 verir */
    public static function deviceUrl(int $id, ?string $tab = null): string
    {
        try {
            if (\Illuminate\Support\Facades\Route::has('device')) {
                return route('device', $tab ? [$id, $tab] : [$id]);
            }
        } catch (\Throwable) {
            // rota yoksa aşağıdaki düz adres
        }

        return url('device/' . $id . ($tab ? '/' . $tab : ''));
    }

    /**
     * Elle çizilen link için port seçici: cihazın bütün portları (silinmişler hariç).
     *
     * @return list<array<string, mixed>>
     */
    public function devicePorts(User $user, int $deviceId): array
    {
        if (! Device::hasAccess($user)->where('devices.device_id', $deviceId)->exists()) {
            return [];
        }

        return Port::where('device_id', $deviceId)
            ->where('deleted', 0)
            ->orderBy('ifIndex')
            ->get(['port_id', 'ifName', 'ifDescr', 'ifAlias', 'ifSpeed', 'ifOperStatus', 'ifAdminStatus', 'ifType'])
            ->map(fn ($p) => [
                'id' => (int) $p->port_id,
                'name' => (string) ($p->ifName ?: $p->ifDescr),
                'alias' => (string) $p->ifAlias === (string) $p->ifName ? '' : (string) $p->ifAlias,
                'speed' => (int) $p->ifSpeed,
                'up' => self::durum($p->ifOperStatus) === 'up',
                'admin' => self::durum($p->ifAdminStatus) !== 'down',
                'type' => (string) $p->ifType,
            ])->values()->all();
    }

    /**
     * Elle çizilen linklerin canlı durumu: seçilen portların anlık trafiği ve durumu.
     * Yalnızca kullanıcının erişebildiği cihazların portları döner.
     *
     * @param  list<int>  $portIds
     * @return array<int, array<string, mixed>>  port_id => durum
     */
    public function portStats(User $user, array $portIds): array
    {
        $portIds = array_values(array_unique(array_filter(array_map('intval', $portIds))));
        if (! $portIds) {
            return [];
        }
        $devices = Device::hasAccess($user)->pluck('devices.device_id')->all();
        $out = [];
        foreach (Port::whereIn('port_id', array_slice($portIds, 0, 2000))->whereIn('device_id', $devices)
            ->get(['port_id', 'device_id', 'ifName', 'ifDescr', 'ifAlias', 'ifSpeed', 'ifOperStatus', 'ifAdminStatus', 'ifInOctets_rate', 'ifOutOctets_rate', 'deleted']) as $p) {
            $out[(int) $p->port_id] = [
                'device_id' => (int) $p->device_id,
                'name' => (string) ($p->ifName ?: $p->ifDescr),
                'alias' => (string) $p->ifAlias,
                'speed' => (int) $p->ifSpeed,
                'up' => self::durum($p->ifOperStatus) === 'up' && ! $p->deleted,
                'admin' => self::durum($p->ifAdminStatus) !== 'down',
                'in' => (int) round(((float) $p->ifInOctets_rate) * 8),
                'out' => (int) round(((float) $p->ifOutOctets_rate) * 8),
                'url' => NocRepository::portUrl((int) $p->device_id, (int) $p->port_id),
            ];
        }

        return $out;
    }

    /** LibreNMS 26'da port durumu enum, eski sürümlerde düz metin: ikisini de metne çevir. */
    public static function durum(mixed $v): string
    {
        if ($v instanceof \BackedEnum) {
            $v = $v->value;
        } elseif ($v instanceof \UnitEnum) {
            $v = $v->name;
        }

        return strtolower((string) $v);
    }
}
