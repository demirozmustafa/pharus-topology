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

    public function testSecurityKindsAcceptedAndKindListsMatchAcrossLayers(): void
    {
        $dir = sys_get_temp_dir() . '/pt-icon-' . bin2hex(random_bytes(4));
        $s = new IconStore($dir);
        foreach (['vpn', 'ipsec', 'sslvpn', 'mfa', 'auth', 'waf', 'proxy', 'pc'] as $k) {
            $this->assertTrue($s->set('d1', $k), "$k simgesi kabul edilmeli");
        }
        $g = $s->apply(['nodes' => [['id' => 'd1', 'kind' => 'switch']]]);
        $this->assertSame('pc', $g['nodes'][0]['kind']);
        @unlink($dir . '/icons.json');
        @rmdir($dir);

        // Tarayıcıdaki simge listesi, elle simge kaydı ve çizim kaydı aynı türleri tanımalı:
        // biri eksikse seçilen simge kaydedilmez ya da çizim yeniden açılınca "Diğer"e döner.
        $js = (string) file_get_contents(dirname(__DIR__, 2) . '/resources/assets/icons.js');
        $this->assertSame(1, preg_match('~var KINDS = \[([^\]]+)\]~', $js, $m), 'icons.js KINDS listesi bulunamadı');
        preg_match_all("~'([a-z0-9]+)'~", $m[1], $jsKinds);
        $map = (new \ReflectionClass(\Arya\PharusTopology\Topology\MapStore::class))->getReflectionConstant('KINDS')->getValue();
        $sorted = fn (array $a) => (sort($a) ? $a : $a);
        $this->assertSame($sorted($jsKinds[1]), $sorted(IconStore::KINDS), 'icons.js ↔ IconStore');
        $this->assertSame($sorted(IconStore::KINDS), $sorted($map), 'IconStore ↔ MapStore');
    }
}
