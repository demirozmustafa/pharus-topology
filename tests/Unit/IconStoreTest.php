<?php

namespace Arya\PharusTopology\Tests\Unit;

use Arya\PharusTopology\Topology\IconStore;
use PHPUnit\Framework\TestCase;

final class IconStoreTest extends TestCase
{
    public function testManualIconOverridesAutoKindAndCanBeReset(): void
    {
        $dir = sys_get_temp_dir() . '/pt-icon-' . bin2hex(random_bytes(4));
        $s = new IconStore($dir);
        $graph = ['nodes' => [['id' => 'd1', 'kind' => 'switch'], ['id' => 'x:isp-pe', 'kind' => 'generic']]];

        $this->assertTrue($s->set('d1', 'router'));
        $this->assertTrue($s->set('x:isp-pe', 'cloud'));
        $g = $s->apply($graph);
        $this->assertSame('router', $g['nodes'][0]['kind']);
        $this->assertSame('switch', $g['nodes'][0]['kind_auto'], 'otomatik tahmin kaybolmaz');
        $this->assertTrue($g['nodes'][0]['kind_manual']);
        $this->assertSame('cloud', $g['nodes'][1]['kind'], 'Pharus dışı komşuya da simge verilebilir');

        $this->assertFalse($s->set('d1', 'roket'), 'bilinmeyen simge reddedilir');
        $this->assertFalse($s->set('../etc', 'router'), 'geçersiz kimlik reddedilir');
        $this->assertTrue($s->set('d1', null));
        $g = $s->apply($graph);
        $this->assertSame('switch', $g['nodes'][0]['kind'], 'otomatiğe döner');
        $this->assertArrayNotHasKey('kind_manual', $g['nodes'][0]);

        @unlink($dir . '/icons.json');
        @rmdir($dir);
    }
}
