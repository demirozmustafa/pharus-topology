<?php

namespace Arya\PharusTopology\Topology;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * NOC panosunun geçmiş verisi; hepsi LibreNMS'in kendi tablolarından okunur:
 *  - device_outages : cihaz kesintileri (going_down / up_again)
 *  - alert_log      : alarm açılma / kapanma olayları
 *  - availability   : LibreNMS'in hesapladığı 24 saat / 7 gün erişilebilirliği
 *  - ports          : anlık arayüz trafiği (ifIn/OutOctets_rate)
 * Bir tablo yoksa ya da okunamazsa o bölüm boş döner; pano yine çalışır.
 */
final class NocRepository
{
    private const DAY = 86400;

    /**
     * @param  array<int, string>  $names  device_id => görünen ad
     * @return array<string, mixed>
     */
    public function collect(array $names, ?int $now = null): array
    {
        $now ??= time();
        $ids = array_keys($names);
        if (! $ids) {
            return ['now' => $now, 'outages' => [], 'alert_hourly' => [], 'events' => [], 'availability' => [], 'traffic' => []];
        }
        $outages = $this->safe(fn () => $this->outages($ids, $names, $now), []);
        $alertLog = $this->safe(fn () => $this->alertLog($ids, $names, $now), []);

        return [
            'now' => $now,
            'outages' => $outages,
            'alert_hourly' => self::hourly($alertLog, $now),
            'down_hourly' => self::downHourly($outages, $now),
            'events' => self::events($outages, $alertLog),
            'availability' => $this->safe(fn () => $this->availability($ids), []),
            'traffic' => $this->safe(fn () => $this->traffic($ids, $names), []),
        ];
    }

    /** @template T @param callable(): T $fn @param T $fallback @return T */
    private function safe(callable $fn, mixed $fallback): mixed
    {
        try {
            return $fn();
        } catch (\Throwable $e) {
            return $fallback;
        }
    }

    /**
     * Son 24 saatte süren ya da hâlâ açık olan kesintiler.
     *
     * @param  list<int>  $ids
     * @param  array<int, string>  $names
     * @return list<array{device_id: int, device: string, start: int, end: int|null}>
     */
    private function outages(array $ids, array $names, int $now): array
    {
        if (! Schema::hasTable('device_outages')) {
            return [];
        }

        return DB::table('device_outages')
            ->whereIn('device_id', $ids)
            ->where(fn ($q) => $q->whereNull('up_again')->orWhere('up_again', '>=', $now - self::DAY))
            ->orderByDesc('going_down')
            ->limit(400)
            ->get(['device_id', 'going_down', 'up_again'])
            ->map(fn ($o) => [
                'device_id' => (int) $o->device_id,
                'device' => $names[(int) $o->device_id] ?? ('#' . $o->device_id),
                'start' => (int) $o->going_down,
                'end' => $o->up_again === null ? null : (int) $o->up_again,
            ])->all();
    }

    /**
     * @param  list<int>  $ids
     * @param  array<int, string>  $names
     * @return list<array{time: int, device: string, device_id: int, rule: string, severity: string, raised: bool}>
     */
    private function alertLog(array $ids, array $names, int $now): array
    {
        if (! Schema::hasTable('alert_log')) {
            return [];
        }

        return DB::table('alert_log')
            ->leftJoin('alert_rules', 'alert_log.rule_id', '=', 'alert_rules.id')
            ->whereIn('alert_log.device_id', $ids)
            ->whereRaw('alert_log.time_logged >= FROM_UNIXTIME(?)', [$now - self::DAY])
            ->whereIn('alert_log.state', [0, 1])
            ->orderByDesc('alert_log.time_logged')
            ->limit(2000)
            ->select(['alert_log.device_id', 'alert_log.state', 'alert_log.time_logged', 'alert_rules.name', 'alert_rules.severity'])
            ->selectRaw('UNIX_TIMESTAMP(alert_log.time_logged) as ts')
            ->get()
            ->map(fn ($a) => [
                'time' => (int) $a->ts,
                'device_id' => (int) $a->device_id,
                'device' => $names[(int) $a->device_id] ?? ('#' . $a->device_id),
                'rule' => (string) ($a->name ?? 'Alarm'),
                'severity' => (string) ($a->severity ?? 'warning'),
                'raised' => (int) $a->state === 1,
            ])->all();
    }

    /**
     * Saat başına açılan alarm sayısı (24 kova, eskiden yeniye).
     *
     * @param  list<array<string, mixed>>  $log
     * @return list<array{critical: int, warning: int, recovered: int}>
     */
    public static function hourly(array $log, int $now): array
    {
        $b = array_fill(0, 24, ['critical' => 0, 'warning' => 0, 'recovered' => 0]);
        foreach ($log as $a) {
            $i = 23 - intdiv(max(0, $now - $a['time']), 3600);
            if ($i < 0 || $i > 23) {
                continue;
            }
            if (! $a['raised']) {
                $b[$i]['recovered']++;
            } elseif ($a['severity'] === 'critical') {
                $b[$i]['critical']++;
            } else {
                $b[$i]['warning']++;
            }
        }

        return $b;
    }

    /**
     * Saat başına aynı anda down olan en fazla cihaz sayısı (24 kova).
     *
     * @param  list<array<string, mixed>>  $outages
     * @return list<int>
     */
    public static function downHourly(array $outages, int $now): array
    {
        $b = array_fill(0, 24, 0);
        for ($i = 0; $i < 24; $i++) {
            $from = $now - (24 - $i) * 3600;
            $to = $from + 3600;
            $seen = [];
            foreach ($outages as $o) {
                if ($o['start'] < $to && ($o['end'] ?? $now) > $from) {
                    $seen[$o['device_id']] = true;
                }
            }
            $b[$i] = count($seen);
        }

        return $b;
    }

    /**
     * Kesinti ve alarm olaylarından tek zaman akışı (yeniden eskiye).
     *
     * @param  list<array<string, mixed>>  $outages
     * @param  list<array<string, mixed>>  $log
     * @return list<array{time: int, kind: string, device: string, device_id: int, text: string}>
     */
    public static function events(array $outages, array $log): array
    {
        $ev = [];
        foreach ($outages as $o) {
            $ev[] = ['time' => $o['start'], 'kind' => 'down', 'device' => $o['device'], 'device_id' => $o['device_id'], 'text' => 'erişilemez oldu'];
            if ($o['end'] !== null) {
                $ev[] = ['time' => $o['end'], 'kind' => 'up', 'device' => $o['device'], 'device_id' => $o['device_id'], 'text' => 'yeniden erişilebilir · ' . self::human($o['end'] - $o['start']) . ' kesinti'];
            }
        }
        foreach ($log as $a) {
            $ev[] = ['time' => $a['time'], 'kind' => $a['raised'] ? ($a['severity'] === 'critical' ? 'crit' : 'warn') : 'ok', 'device' => $a['device'], 'device_id' => $a['device_id'],
                'text' => ($a['raised'] ? '' : 'düzeldi: ') . $a['rule']];
        }
        usort($ev, fn ($x, $y) => $y['time'] <=> $x['time']);

        return array_slice($ev, 0, 60);
    }

    public static function portUrl(int $device, int $port): string
    {
        // LibreNMS 26.x: adlı rota /device/{device}/port/{port}. Url::generate orada yok; çağrı port trafiği
        // ucunu 500'e düşürüyordu (1.1.0).
        if (\Illuminate\Support\Facades\Route::has('device.port')) {
            return route('device.port', ['device' => $device, 'port' => $port]);
        }
        if (method_exists(\LibreNMS\Util\Url::class, 'generate')) {
            return \LibreNMS\Util\Url::generate(['page' => 'device', 'device' => $device, 'tab' => 'port', 'port' => $port]);
        }

        return url('device/device=' . $device . '/tab=port/port=' . $port . '/');
    }

    public static function human(int $s): string
    {
        $s = max(0, $s);
        if ($s < 3600) {
            return max(1, intdiv($s, 60)) . ' dk';
        }
        if ($s < self::DAY) {
            return intdiv($s, 3600) . ' sa ' . intdiv($s % 3600, 60) . ' dk';
        }

        return intdiv($s, self::DAY) . ' gün ' . intdiv($s % self::DAY, 3600) . ' sa';
    }

    /**
     * @param  list<int>  $ids
     * @return array<int, array{d: float|null, w: float|null}>  device_id => 24 sa / 7 gün yüzdesi
     */
    private function availability(array $ids): array
    {
        if (! Schema::hasTable('availability')) {
            return [];
        }
        $out = [];
        foreach (DB::table('availability')->whereIn('device_id', $ids)->whereIn('duration', [self::DAY, 7 * self::DAY])->get(['device_id', 'duration', 'availability_perc']) as $r) {
            $out[(int) $r->device_id][(int) $r->duration === self::DAY ? 'd' : 'w'] = (float) $r->availability_perc;
        }

        return $out;
    }

    /**
     * Anlık en çok trafik taşıyan arayüzler.
     *
     * @param  list<int>  $ids
     * @param  array<int, string>  $names
     * @return list<array<string, mixed>>
     */
    private function traffic(array $ids, array $names): array
    {
        return DB::table('ports')
            ->whereIn('device_id', $ids)
            ->where('deleted', 0)
            ->where('ifOperStatus', 'up')
            ->whereNotIn('ifType', ['softwareLoopback', 'propVirtual', 'l2vlan', 'l3ipvlan', 'ieee8023adLag'])
            ->orderByRaw('(COALESCE(ifInOctets_rate,0) + COALESCE(ifOutOctets_rate,0)) DESC')
            ->limit(8)
            ->get(['port_id', 'device_id', 'ifName', 'ifAlias', 'ifSpeed', 'ifInOctets_rate', 'ifOutOctets_rate'])
            ->filter(fn ($p) => ($p->ifInOctets_rate + $p->ifOutOctets_rate) > 0)
            ->map(fn ($p) => [
                'device' => $names[(int) $p->device_id] ?? ('#' . $p->device_id),
                'port' => (string) $p->ifName,
                'alias' => (string) $p->ifAlias === (string) $p->ifName ? '' : (string) $p->ifAlias,
                'speed' => (int) $p->ifSpeed,
                'in' => (int) $p->ifInOctets_rate * 8,
                'out' => (int) $p->ifOutOctets_rate * 8,
                'url' => self::portUrl((int) $p->device_id, (int) $p->port_id),
            ])->values()->all();
    }
}
