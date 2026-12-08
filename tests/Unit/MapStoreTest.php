<?php

namespace Arya\PharusTopology\Tests\Unit;

use Arya\PharusTopology\Topology\MapStore;
use PHPUnit\Framework\TestCase;

final class MapStoreTest extends TestCase
{
    public function testDrawnMapDocumentIsSanitised(): void
    {
        $doc = MapStore::cleanDoc([
            'nodes' => [
                ['id' => 'd12', 'type' => 'device', 'x' => 10, 'y' => 20],
                ['id' => 'n:abc', 'type' => 'shape', 'kind' => 'firewall', 'name' => 'ISP CPE', 'ip' => '1.2.3.4', 'x' => 1, 'y' => 2, 'parent' => 'z:none'],
                ['id' => 'n:bad', 'type' => 'shape', 'kind' => '<script>', 'x' => 0, 'y' => 0],
                ['id' => 'z:zone1', 'type' => 'zone', 'name' => 'DC', 'color' => 'pink', 'w' => 5, 'h' => 99999, 'x' => 0, 'y' => 0],
                ['id' => 'n:note', 'type' => 'note', 'name' => str_repeat('a', 2000), 'x' => 'x', 'y' => 0],
                ['id' => 'evil id', 'type' => 'shape'],
                ['id' => 'd12', 'type' => 'device', 'x' => 0, 'y' => 0],
                ['id' => 'q:1', 'type' => 'script'],
            ],
            'edges' => [
                ['id' => 'm:1', 'source' => 'd12', 'target' => 'n:abc', 'media' => 'fiber_sm', 'style' => 'dashed', 'label' => 'Metro'],
                ['id' => 'm:2', 'source' => 'd12', 'target' => 'z:zone1'],
                ['id' => 'm:3', 'source' => 'd12', 'target' => 'd12'],
                ['id' => 'm:4', 'source' => 'd12', 'target' => 'n:abc', 'media' => 'laser', 'style' => 'wavy'],
                ['id' => 'x', 'source' => 'd12', 'target' => 'n:abc'],
            ],
            'auto_links' => false,
        ]);

        $ids = array_column($doc['nodes'], 'id');
        $this->assertSame(['d12', 'n:abc', 'n:bad', 'z:zone1', 'n:note'], $ids, 'geçersiz ve tekrar eden öğeler atılır');
        $this->assertSame('generic', $doc['nodes'][2]['kind'], 'bilinmeyen tip generic olur');
        $this->assertSame('blue', $doc['nodes'][3]['color']);
        $this->assertSame(120.0, $doc['nodes'][3]['w']);
        $this->assertSame(6000.0, $doc['nodes'][3]['h']);
        $this->assertSame(1000, mb_strlen($doc['nodes'][4]['name']));
        $this->assertSame(0.0, $doc['nodes'][4]['x']);
        $this->assertTrue(! isset($doc['nodes'][1]['parent']), 'olmayan bölge ebeveyni atılır');
        $this->assertSame(['m:1', 'm:4'], array_column($doc['edges'], 'id'), 'bölgeye, kendine ve geçersiz kimlikle link atılır');
        $this->assertSame('', $doc['edges'][1]['media']);
        $this->assertSame('solid', $doc['edges'][1]['style']);
        $this->assertSame(false, $doc['auto_links']);
    }

    public function testManualMapRoundTrip(): void
    {
        $dir = sys_get_temp_dir() . '/pt-maps-' . bin2hex(random_bytes(4));
        $store = new MapStore($dir);
        $m = $store->save(null, 'Çizim', [], ['d1' => ['x' => 1, 'y' => 2]], 'ali', 'manual', ['nodes' => [['id' => 'd1', 'type' => 'device', 'x' => 5, 'y' => 6]]]);
        $back = $store->find($m['id']);
        $this->assertSame('manual', $back['mode']);
        $this->assertSame([], $back['positions'], 'çizimde yerleşim belgenin içinde tutulur');
        $this->assertSame('d1', $back['doc']['nodes'][0]['id']);
        $auto = $store->save(null, 'Otomatik', ['groupBy' => 'group'], [], 'ali');
        $this->assertSame('auto', $store->find($auto['id'])['mode']);
        $this->assertTrue(! isset($store->find($auto['id'])['doc']));
        array_map('unlink', glob($dir . '/*'));
        rmdir($dir);
    }
}
