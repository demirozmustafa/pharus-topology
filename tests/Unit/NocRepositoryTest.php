<?php

namespace Arya\PharusTopology\Tests\Unit;

use Arya\PharusTopology\Topology\NocRepository;
use PHPUnit\Framework\TestCase;

final class NocRepositoryTest extends TestCase
{
    public function testHourlyBucketsAndOutageTimeline(): void
    {
        $now = 1_000_000;
        $log = [
            ['time' => $now - 60, 'raised' => true, 'severity' => 'critical', 'device' => 'x', 'device_id' => 9, 'rule' => 'r'],
            ['time' => $now - 3700, 'raised' => true, 'severity' => 'warning', 'device' => 'x', 'device_id' => 9, 'rule' => 'r'],
            ['time' => $now - 3800, 'raised' => false, 'severity' => 'warning', 'device' => 'x', 'device_id' => 9, 'rule' => 'r'],
            ['time' => $now - 90000, 'raised' => true, 'severity' => 'critical', 'device' => 'x', 'device_id' => 9, 'rule' => 'r'],
        ];
        $h = NocRepository::hourly($log, $now);
        $this->assertSame(24, count($h));
        $this->assertSame(1, $h[23]['critical'], 'son saat');
        $this->assertSame(1, $h[22]['warning']);
        $this->assertSame(1, $h[22]['recovered']);
        $this->assertSame(0, array_sum(array_column($h, 'critical')) - 1, '24 saatten eski alarm sayılmaz');

        $outages = [
            ['device_id' => 1, 'device' => 'a', 'start' => $now - 7200, 'end' => null],
            ['device_id' => 2, 'device' => 'b', 'start' => $now - 5000, 'end' => $now - 4000],
        ];
        $d = NocRepository::downHourly($outages, $now);
        $this->assertSame(0, $d[21], 'kesinti başlamadan önce');
        $this->assertSame(2, $d[22], 'bir saat önce ikisi de down');
        $this->assertSame(1, $d[23]);

        $ev = NocRepository::events($outages, $log);
        $this->assertSame('crit', $ev[0]['kind'], 'en yeni olay önce');
        $kinds = array_column($ev, 'kind');
        $this->assertContains('up', $kinds);
        $this->assertSame('16 dk', NocRepository::human(1000));
        $this->assertSame('2 sa 0 dk', NocRepository::human(7200));
    }
}
