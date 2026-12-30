<?php

namespace Arya\PharusTopology\Tests\Unit;

use Arya\PharusTopology\Topology\Config;
use Arya\PharusTopology\Topology\GraphAssembler;
use PHPUnit\Framework\TestCase;

final class GraphAssemblerTest extends TestCase
{
    private function device(int $id, string $name, string $location, array $extra = []): array
    {
        return array_merge([
            'id' => $id, 'name' => $name, 'hostname' => $name, 'ip' => '10.0.0.' . $id, 'hardware' => '', 'os' => 'arista_eos',
            'version' => '', 'type' => 'network', 'up' => true, 'maintenance' => false, 'location' => $location, 'url' => '', 'icon' => '',
        ], $extra);
    }

    private function port(int $id, int $device, string $name, int $speed = 100_000_000_000, string $oper = 'up', float $in = 0, float $out = 0, string $type = 'ethernetCsmacd'): array
    {
        return ['id' => $id, 'device_id' => $device, 'name' => $name, 'alias' => '', 'speed' => $speed, 'oper' => $oper, 'in_rate' => $in, 'out_rate' => $out, 'type' => $type];
    }

    private function link(int $lp, int $ld, ?int $rp, int $rd, string $rh = '', string $rport = '', string $platform = ''): array
    {
        return ['local_port_id' => $lp, 'local_device_id' => $ld, 'remote_port_id' => $rp, 'remote_device_id' => $rd,
            'remote_hostname' => $rh, 'remote_port' => $rport, 'remote_platform' => $platform, 'remote_version' => '', 'protocol' => 'lldp'];
    }

    private function sample(): array
    {
        $devices = [
            $this->device(1, 'arya-bb-sw01', 'ARYA Datacasa'),
            $this->device(2, 'arya-bb-sw02', 'ARYA Datacasa'),
            $this->device(3, 'ARYA-CLOUD-FW', 'ARYA Datacasa', ['type' => 'firewall', 'os' => 'fortigate']),
            $this->device(4, 'arya-ext-sw01', 'Vaul-TR'),
            $this->device(5, 'arya-drc-oobsw', 'Vault-TR'),
            $this->device(6, 'cloud-bb-sw01', 'arya datacasa'),
        ];
        $ports = [
            11 => $this->port(11, 1, 'Ethernet49/1'), 12 => $this->port(12, 1, 'Ethernet50/1'),
            21 => $this->port(21, 2, 'Ethernet49/1'), 22 => $this->port(22, 2, 'Ethernet50/1', oper: 'down'),
            19 => $this->port(19, 1, 'Port-Channel1', 200_000_000_000, type: 'ieee8023adLag'),
            29 => $this->port(29, 2, 'Port-Channel1', 200_000_000_000, type: 'ieee8023adLag'),
            13 => $this->port(13, 1, 'Ethernet3/1', 40_000_000_000, in: 4_100_000_000, out: 1_000_000_000),
            31 => $this->port(31, 3, 'port10', 40_000_000_000),
            41 => $this->port(41, 4, 'Ethernet1', 10_000_000_000),
            14 => $this->port(14, 1, 'Management1', 1_000_000_000),
            51 => $this->port(51, 5, '1', 1_000_000_000),
        ];
        $links = [
            // bb01 <-> bb02 iki üye, iki taraftan da raporlanmış
            $this->link(11, 1, 21, 2), $this->link(21, 2, 11, 1),
            $this->link(12, 1, 22, 2), $this->link(22, 2, null, 1, 'arya-bb-sw01', 'Ethernet50/1'),
            // bb01 -> fw yüksek doluluk
            $this->link(13, 1, 31, 3),
            // ext -> ISP (bilinmeyen komşu) ve bir IP telefon (yok sayılmalı)
            $this->link(41, 4, null, 0, 'isp-pe-router', 'xe-0/0/1', 'Juniper MX'),
            $this->link(41, 4, null, 0, 'SEP0011', 'Port 1', 'Cisco IP Phone 7841'),
            // yönetim
            $this->link(14, 1, 51, 5),
            // kendine link: atlanmalı
            $this->link(11, 1, 12, 1),
        ];
        $stacks = [[19, 11], [19, 12], [29, 21], [29, 22]];
        $alerts = [2 => ['critical' => 0, 'warning' => 1]];

        return (new GraphAssembler(new Config()))->assemble($devices, $ports, $links, $stacks, $alerts);
    }

    private function edge(array $g, string $a, string $b): ?array
    {
        foreach ($g['edges'] as $e) {
            if (($e['source'] === $a && $e['target'] === $b) || ($e['source'] === $b && $e['target'] === $a)) {
                return $e;
            }
        }

        return null;
    }

    public function testDeduplicatesAndBundlesPortChannel(): void
    {
        $g = $this->sample();
        $e = $this->edge($g, 'd1', 'd2');
        $this->assertNotNull($e);
        $this->assertSame(2, $e['count'], 'iki yönden gelen kayıtlar tek üye sayılmalı');
        $this->assertSame('Port-Channel1', $e['bundle']);
        $this->assertSame('degraded', $e['state'], 'bir üye down ise bundle degraded');
        $this->assertSame('2×100G', $e['speed_label']);
    }

    public function testUtilisationThresholds(): void
    {
        $e = $this->edge($this->sample(), 'd1', 'd3');
        $this->assertSame(82.0, $e['util']);
        $this->assertSame('warning', $e['state']);
    }

    public function testLayersFromRulesAndType(): void
    {
        $layers = array_column($this->sample()['nodes'], 'layer', 'name');
        $this->assertSame('Core', $layers['arya-bb-sw01']);
        $this->assertSame('Firewall', $layers['ARYA-CLOUD-FW']);
        $this->assertSame('Edge', $layers['arya-ext-sw01']);
        $this->assertSame('OOB', $layers['arya-drc-oobsw']);
        $this->assertSame('Cloud', $layers['cloud-bb-sw01']);
        $this->assertSame('External', $layers['isp-pe-router'], 'ISP en üstte');
    }

    public function testDeviceKindsForIcons(): void
    {
        $kinds = array_column($this->sample()['nodes'], 'kind', 'name');
        $this->assertSame('l3switch', $kinds['arya-bb-sw01']);
        $this->assertSame('firewall', $kinds['ARYA-CLOUD-FW']);
        $this->assertSame('switch', $kinds['arya-drc-oobsw']);
        $this->assertSame('cloud', $kinds['isp-pe-router']);
        $devices = [
            $this->device(1, 'esx01', 'X', ['os' => 'vmware', 'type' => 'server']),
            $this->device(2, 'adc', 'X', ['os' => 'fortiadc', 'type' => 'appliance']),
            $this->device(3, 'nas', 'X', ['os' => 'ontap', 'type' => 'storage']),
            $this->device(4, 'srv', 'X', ['os' => 'linux', 'type' => 'server']),
            // FC/SAN switch'ler depolama sanılıyordu (saha bildirimi 2026-12-31)
            $this->device(5, 'san-sw01', 'X', ['os' => 'fabos', 'type' => 'network', 'hardware' => 'Brocade 6510']),
            $this->device(6, 'san-sw02', 'X', ['os' => 'fabos', 'type' => 'storage', 'hardware' => 'Brocade G620']),
            $this->device(7, 'vdx', 'X', ['os' => 'nos', 'type' => 'network', 'hardware' => 'VDX6740']),
            $this->device(8, 'fc-eski', 'X', ['os' => 'generic', 'type' => 'storage', 'hardware' => 'Brocade 300']),
            $this->device(9, 'icx', 'X', ['os' => 'ironware', 'type' => 'network', 'hardware' => 'Brocade ICX7450']),
        ];
        $g = (new GraphAssembler(new Config()))->assemble($devices, [], [], [], []);
        $this->assertSame(['hypervisor', 'lb', 'storage', 'server', 'switch', 'switch', 'switch', 'switch', 'switch'], array_column($g['nodes'], 'kind'));
    }

    public function testExternalNeighboursAndIgnoredPhones(): void
    {
        $names = array_column($this->sample()['nodes'], 'name');
        $this->assertContains('isp-pe-router', $names);
        $this->assertNotContains('SEP0011', $names);
    }

    public function testSiteAliasesAndCaseMerging(): void
    {
        $g = $this->sample();
        $sites = array_column($g['sites'], 'devices', 'name');
        $this->assertSame(4, $sites['ARYA Datacasa'], 'büyük/küçük harf farkı aynı site');
        $this->assertSame(2, $sites['Vault-TR'], 'Vaul-TR takma adı Vault-TR sitesine gitmeli; dış komşu sayılmaz');
    }

    public function testStatusesAndSummary(): void
    {
        $g = $this->sample();
        $status = array_column($g['nodes'], 'status', 'name');
        $this->assertSame('warning', $status['arya-bb-sw02']);
        $this->assertSame('external', $status['isp-pe-router']);
        $this->assertTrue($this->edge($g, 'd1', 'd5')['oob']);
        $this->assertSame(6, $g['summary']['devices']);
        $this->assertSame(1, $g['summary']['edges_degraded']);
        $this->assertSame(1, $g['summary']['edges_high_util']);
        $this->assertNull($this->edge($g, 'd1', 'd1'));
    }

    public function testDownDeviceMakesLinkDown(): void
    {
        $devices = [$this->device(1, 'a', 'X'), $this->device(2, 'b', 'X', ['up' => false])];
        $ports = [1 => $this->port(1, 1, 'e1'), 2 => $this->port(2, 2, 'e1')];
        $g = (new GraphAssembler(new Config()))->assemble($devices, $ports, [$this->link(1, 1, 2, 2)], [], []);
        $this->assertSame('down', $g['edges'][0]['state']);
        $this->assertSame('down', $g['nodes'][1]['status']);
    }

    public function testMacLinksAddMissingNeighboursButNotDuplicates(): void
    {
        $devices = [$this->device(1, 'sw', 'X'), $this->device(2, 'fw', 'X', ['type' => 'firewall', 'os' => 'fortigate']), $this->device(3, 'sw2', 'X')];
        $ports = [
            1 => $this->port(1, 1, 'Vlan10', 1_000_000_000), 2 => $this->port(2, 2, 'internal1', 1_000_000_000),
            3 => $this->port(3, 1, 'Vlan20', 1_000_000_000), 4 => $this->port(4, 2, 'internal2', 1_000_000_000),
            5 => $this->port(5, 1, 'Ethernet1'), 6 => $this->port(6, 3, 'Ethernet1'), 7 => $this->port(7, 1, 'Vlan30'), 8 => $this->port(8, 3, 'Vlan30'),
        ];
        $mac = fn ($lp, $ld, $rp, $rd) => array_merge($this->link($lp, $ld, $rp, $rd), ['protocol' => 'mac']);
        $links = [
            $mac(1, 1, 2, 2), $mac(3, 1, 4, 2), $mac(2, 2, 1, 1),   // sw-fw: yalnızca ARP/MAC, iki VLAN
            $this->link(5, 1, 6, 3), $mac(7, 1, 8, 3),             // sw-sw2: LLDP var, MAC atlanmalı
        ];
        $g = (new GraphAssembler(new Config(['link_sources' => 'xdp_mac'])))->assemble($devices, $ports, $links, [], []);
        $fw = $this->edge($g, 'd1', 'd2');
        $this->assertNotNull($fw, 'LLDP olmayan firewall ARP/MAC ile bağlanmalı');
        $this->assertTrue($fw['l3']);
        $this->assertSame(1, $fw['count']);
        $this->assertSame('L3', $fw['speed_label']);
        $this->assertNull($fw['util']);
        $sw = $this->edge($g, 'd1', 'd3');
        $this->assertSame(1, $sw['count']);
        $this->assertSame(false, $sw['l3']);
    }

    public function testClustersComeFromLinksNotLocations(): void
    {
        // Dört bağlı cihaz: üçü "DC", biri yanlışlıkla "Ofis" girilmiş; ayrıca bağlantısız bir cihaz
        $devices = [
            $this->device(1, 'core1', 'DC'), $this->device(2, 'core2', 'DC'), $this->device(3, 'fw1', 'DC'),
            $this->device(4, 'acc1', 'Ofis'), $this->device(5, 'srv-lonely', 'DC'),
        ];
        $ports = [];
        foreach ([1, 2, 3, 4, 5, 6] as $p) {
            $ports[$p] = $this->port($p, 0, 'e' . $p);
        }
        $links = [$this->link(1, 1, 2, 2), $this->link(3, 2, 4, 3), $this->link(5, 3, 6, 4)];
        $g = (new GraphAssembler(new Config()))->assemble($devices, $ports, $links, [], []);
        $nodes = array_column($g['nodes'], null, 'name');
        $this->assertSame($nodes['core1']['cluster'], $nodes['acc1']['cluster'], 'bağlı cihazlar lokasyonları farklı olsa da aynı kümede');
        $this->assertTrue($nodes['srv-lonely']['cluster'] !== $nodes['core1']['cluster'], 'bağlantısız cihaz ayrı kümede');
        $this->assertSame('DC', $nodes['acc1']['location_mismatch'], 'Ofis yazılmış ama DC kümesine bağlı');
        $this->assertNull($nodes['core1']['location_mismatch']);
        $this->assertSame('DC +1', $g['clusters'][0]['name']);
        $this->assertSame(4, $g['clusters'][0]['devices']);
        $this->assertSame(1, $g['summary']['location_mismatch']);
    }

    public function testDeviceGroupsPickNarrowestAndSkipIgnored(): void
    {
        $devices = [$this->device(1, 'tursab-fw', 'X', ['type' => 'firewall', 'os' => 'fortigate']), $this->device(2, 'tursab-sw', 'X'), $this->device(3, 'dc-fw', 'X', ['type' => 'firewall', 'os' => 'fortigate']), $this->device(4, 'free', 'X')];
        $names = [10 => 'Firewalls', 20 => 'TURSAB', 30 => 'ESXi Server'];
        $member = [1 => [10, 20], 2 => [20], 3 => [10]];
        $g = (new GraphAssembler(new Config(['group_ignore' => '^firewalls$'])))->assemble($devices, [], [], [], [], $names, $member);
        $byName = array_column($g['nodes'], null, 'name');
        $this->assertSame('g20', $byName['tursab-fw']['group'], 'firewall kendi müşteri grubunda');
        $this->assertSame(['g20', 'g10'], $byName['tursab-fw']['groups']);
        $this->assertSame('g10', $byName['dc-fw']['group'], 'başka grubu yoksa yok sayılan grup kullanılır');
        $this->assertSame('g0', $byName['free']['group']);
        $groups = array_column($g['groups'], null, 'name');
        $this->assertSame(2, $groups['TURSAB']['devices']);
        $this->assertTrue($groups['Firewalls']['ignored']);
        $this->assertSame('Grupsuz', end($g['groups'])['name']);
    }

    public function testUnmatchedNeighbourResolvedByNameAndSwitchIconDefault(): void
    {
        $devices = [$this->device(1, 'core-sw', 'X'), $this->device(2, 'kat2-sw', 'X', ['hostname' => 'kat2-sw.arya.local'])];
        $ports = [1 => $this->port(1, 1, 'Ethernet1'), 2 => $this->port(2, 1, 'Ethernet2'), 3 => $this->port(3, 1, 'Ethernet3')];
        $links = [
            $this->link(1, 1, null, 0, 'KAT2-SW', 'Gi1/0/48', ''),                // LibreNMS eşleştirememiş ama Pharus'ta var
            $this->link(2, 1, null, 0, 'depo-sw01', 'Gi1/0/1', ''),               // platform boş, Pharus'ta yok
            $this->link(3, 1, null, 0, 'ist-pe01', 'ge-0/0/1', 'Juniper MX480'),   // operatör PE'si (adında pe01)
        ];
        $g = (new GraphAssembler(new Config()))->assemble($devices, $ports, $links, [], []);
        $this->assertNotNull($this->edge($g, 'd1', 'd2'), 'ad eşleşmesiyle gerçek cihaza bağlanmalı');
        $kinds = array_column($g['nodes'], 'kind', 'name');
        $this->assertSame('switch', $kinds['depo-sw01'], 'bilinmeyen LLDP komşusu bulut değil switch');
        $this->assertSame('cloud', $kinds['ist-pe01']);
        $this->assertSame(2, $g['summary']['external']);
    }

    public function testArpAdjacencyDoesNotWireUpLldpDevices(): void
    {
        // Firewall yönetim VLAN'ının ağ geçidi: ARP tablosunda tüm switch'ler var. Switch'lerin hepsi LLDP ile zaten bağlı.
        $devices = [$this->device(1, 'fw', 'X', ['type' => 'firewall', 'os' => 'fortigate']), $this->device(2, 'core', 'X'), $this->device(3, 'acc1', 'X'), $this->device(4, 'acc2', 'X'), $this->device(5, 'kamera-nvr', 'X', ['type' => 'server'])];
        $ports = [];
        foreach (range(1, 12) as $p) {
            $ports[$p] = $this->port($p, 0, 'p' . $p);
        }
        $mac = fn ($lp, $ld, $rp, $rd) => array_merge($this->link($lp, $ld, $rp, $rd), ['protocol' => 'mac']);
        $links = [
            $this->link(1, 1, 2, 2), $this->link(3, 2, 4, 3), $this->link(5, 2, 6, 4),   // fw-core, core-acc1, core-acc2 (LLDP)
            $mac(7, 1, 4, 3), $mac(8, 1, 6, 4),                                          // fw ARP'ında acc1/acc2: çizilmemeli
            $mac(9, 1, 10, 5), $mac(11, 2, 12, 5),                                       // LLDP'siz NVR: tek bağlantıyla iliştir
        ];
        $g = (new GraphAssembler(new Config(['link_sources' => 'xdp_mac'])))->assemble($devices, $ports, $links, [], []);
        $this->assertNull($this->edge($g, 'd1', 'd3'));
        $this->assertNull($this->edge($g, 'd1', 'd4'));
        $nvr = array_values(array_filter($g['edges'], fn ($e) => $e['source'] === 'd5' || $e['target'] === 'd5'));
        $this->assertSame(1, count($nvr), 'LLDP\'siz cihaz tek ARP bağlantısıyla');
        $this->assertSame(3 + 1, count($g['edges']));
    }

    public function testNeighbourNamesAndKinds(): void
    {
        $this->assertSame('Cisco C860', GraphAssembler::neighbourName('Cisco IOS Software, C860 Software (C860VAE-ADVSECURITYK9-M), Version 15.4(3)M3, RELEASE SOFTWARE (fc2) Technical Support: http://www.cisco.com', ''));
        $this->assertSame('MagazaAP', GraphAssembler::neighbourName('MagazaAP', ''));
        $devices = [$this->device(1, 'core', 'X')];
        $ports = [];
        foreach (range(1, 4) as $p) {
            $ports[$p] = $this->port($p, 1, 'p' . $p);
        }
        $links = [
            $this->link(1, 1, null, 0, 'MagazaAP', 'eth0', ''),
            $this->link(2, 1, null, 0, 'Cisco IOS Software, C860 Software (C860VAE-ADVSECURITYK9-M), Version 15.4(3)M3', 'Fa0', ''),
            $this->link(3, 1, null, 0, 'iPECS eMG80', 'LAN', ''),
            $this->link(4, 1, null, 0, 'DEPOSW', 'Gi0/1', ''),
        ];
        $g = (new GraphAssembler(new Config()))->assemble($devices, $ports, $links, [], []);
        $kinds = array_column($g['nodes'], 'kind', 'name');
        $this->assertSame('ap', $kinds['MagazaAP']);
        $this->assertSame('router', $kinds['Cisco C860']);
        $this->assertSame('generic', $kinds['iPECS eMG80']);
        $this->assertSame('switch', $kinds['DEPOSW']);
    }

    public function testCableMediaFromTransceiversAndPortTypes(): void
    {
        $x = fn (string $type, string $conn = 'LC', string $cable = '', int $wl = 0) => ['type' => $type, 'connector' => $conn, 'cable' => $cable, 'wavelength' => $wl, 'distance' => 0, 'vendor' => 'Arista', 'model' => 'SFP-10G'];
        $p = fn (string $name, int $speed, ?array $xcvr = null, string $type = 'ethernetCsmacd') => array_filter(['name' => $name, 'speed' => $speed, 'type' => $type, 'xcvr' => $xcvr]);
        $this->assertSame('fiber_sm', GraphAssembler::linkMedia($p('Et1', 10_000_000_000, $x('10GBASE-LR', 'LC', '', 1310)), null, 0)['type']);
        $this->assertSame('fiber_mm', GraphAssembler::linkMedia($p('Et1', 10_000_000_000, $x('10GBASE-SR', 'LC', '', 850)), null, 0)['type']);
        $this->assertSame('dac', GraphAssembler::linkMedia($p('Et1', 25_000_000_000, $x('25GBASE-CR', 'Copper pigtail')), null, 0)['type']);
        $this->assertSame('copper', GraphAssembler::linkMedia($p('Gi1/0/1', 1_000_000_000, $x('1000BASE-T', 'RJ45')), null, 0)['type']);
        $this->assertSame('wireless', GraphAssembler::linkMedia($p('wlan0', 300_000_000, null, 'ieee80211'), null, 0)['type']);
        $this->assertSame('virtual', GraphAssembler::linkMedia($p('tunnel.1', 0, null, 'tunnel'), null, 0)['type']);
        $guess = GraphAssembler::linkMedia($p('Gi1/0/2', 1_000_000_000), $p('port3', 1_000_000_000), 1_000_000_000);
        $this->assertSame(['copper', true], [$guess['type'], $guess['guess']]);
        // Kenar: SFP bilgisi olan üye tahmini olandan ağır basar
        $devices = [$this->device(1, 'a', 'X'), $this->device(2, 'b', 'X')];
        $ports = [1 => array_merge($this->port(1, 1, 'Et1', 10_000_000_000), ['xcvr' => $x('10GBASE-LR', 'LC', '', 1310)]), 2 => $this->port(2, 2, 'Et1', 10_000_000_000)];
        $g = (new GraphAssembler(new Config()))->assemble($devices, $ports, [$this->link(1, 1, 2, 2)], [], []);
        $this->assertSame('fiber_sm', $g['edges'][0]['media']);
        $this->assertSame('Fiber SM', $g['edges'][0]['media_label']);
        $this->assertSame(false, $g['edges'][0]['media_guess']);
        $this->assertSame('Arista SFP-10G 10GBASE-LR', $g['edges'][0]['members'][0]['xcvr']);
    }

    public function testNameMatchingIsStrictAcrossCustomers(): void
    {
        // Ilkem switch'i LLDP'de firewall'ı "ilkem-60f" görüyor; MoneyPay'in mp-fw02'si farklı grupta.
        $devices = [
            $this->device(1, 'backbonesw', 'X'),
            $this->device(2, 'mp-fw02', 'X', ['type' => 'firewall', 'os' => 'fortigate', 'sysname' => 'FGT60F-ILKEM']),
            $this->device(3, 'ilkem-60f', 'X', ['type' => 'firewall', 'os' => 'fortigate', 'hostname' => 'ilkem-60f.ilkempetrol.com.tr']),
            $this->device(4, 'dup-a', 'X', ['hostname' => 'kat-sw']), $this->device(5, 'dup-b', 'X', ['hostname' => 'kat-sw']),
        ];
        $ports = [];
        foreach (range(1, 6) as $p) {
            $ports[$p] = $this->port($p, 1, 'p' . $p);
        }
        $names = [10 => 'Ilkem Petrol', 20 => 'MoneyPay', 30 => 'Firewalls'];
        $groups = [1 => [10], 2 => [20, 30], 3 => [10, 30], 4 => [10], 5 => [10]];
        $portNames = [2 => ['internal1' => true], 3 => ['internal1' => true], 4 => ['gi1' => true], 5 => ['gi1' => true]];
        $links = [
            $this->link(1, 1, null, 0, 'FGT60F-ILKEM', 'internal1', ''),               // sysName mp-fw02 ile çakışıyor ama grup farklı: bağlanmamalı
            $this->link(2, 1, null, 0, 'ilkem-60f', 'internal1', ''),                   // doğru eşleşme (kısa ad, aynı grup, port var)
            $this->link(3, 1, null, 0, 'kat-sw', 'gi1', ''),                             // iki cihazda aynı ad: belirsiz
            $this->link(4, 1, null, 0, 'ilkem-60f.ilkempetrol.com.tr', 'port99', ''),  // port aday cihazda yok
            $this->link(5, 1, null, 0, '172.16.254.1', 'eth0', ''),                      // IP ile eşleştirme yok
            $this->link(6, 1, null, 0, 'FortiGate-60F', 'internal', ''),               // genel ad
        ];
        $c = new Config(['group_ignore' => '^firewalls$']);
        $g = (new GraphAssembler($c))->assemble($devices, $ports, $links, [], [], $names, $groups, $portNames);
        $this->assertNull($this->edge($g, 'd1', 'd2'), 'farklı müşteri grubundaki firewall\'a bağlanmamalı');
        $e = $this->edge($g, 'd1', 'd3');
        $this->assertNotNull($e);
        $this->assertSame('name', $e['by_name']);
        $this->assertSame(1, $e['count'], 'port99 kaydı yanlış porta bağlanmamalı');
        $this->assertNull($this->edge($g, 'd1', 'd4'));
        $this->assertNull($this->edge($g, 'd1', 'd5'));
        $ext = array_column(array_filter($g['nodes'], fn ($n) => $n['external']), 'name');
        sort($ext);
        $this->assertSame(['172.16.254.1', 'FGT60F-ILKEM', 'FortiGate-60F', 'ilkem-60f.ilkempetrol.com.tr', 'kat-sw'], $ext);
    }

    public function testServerNicMatchedByMacIgnoringIlo(): void
    {
        $devices = [$this->device(1, 'bb-sw', 'X'), $this->device(2, 'esx01', 'X', ['os' => 'vmware-esxi', 'type' => 'server']), $this->device(3, 'esx01-ilo', 'X', ['os' => 'hpe-ilo', 'type' => 'server'])];
        $ports = [1 => $this->port(1, 1, 'Ethernet1/1', 100_000_000_000)];
        $mac = ['9440c9c3c192' => [['device_id' => 2, 'port_id' => 50, 'name' => 'vmnic4'], ['device_id' => 3, 'port_id' => 60, 'name' => 'NIC 1']]];
        $links = [$this->link(1, 1, null, 0, 'HPE ProLiant Server', '94:40:c9:c3:c1:92', '')];
        $g = (new GraphAssembler(new Config()))->assemble($devices, $ports, $links, [], [], [], [], [], $mac);
        $e = $this->edge($g, 'd1', 'd2');
        $this->assertNotNull($e, 'ESXi NIC MAC ile esx01e bağlanmalı, iLO değil');
        $this->assertSame('vmnic4', $e['source'] === 'd1' ? $e['members'][0]['remote_port'] : $e['members'][0]['local_port']);
        $this->assertSame(0, $g['summary']['external']);
    }

    public function testInvalidRulesAreIgnoredAndSpeedLabels(): void
    {
        $c = new Config(['layer_rules' => "([ => Core\nfoo => NotALayer\nbar => edge"]);
        $this->assertSame([['bar', 'Edge']], $c->layerRules());
        $this->assertSame('10G', GraphAssembler::speedLabel(10_000_000_000));
        $this->assertSame('2.5G', GraphAssembler::speedLabel(2_500_000_000));
        $this->assertSame('100M', GraphAssembler::speedLabel(100_000_000));
    }

    public function testDownSinceFromPortLastChange(): void
    {
        $devices = [$this->device(1, 'sw-a', 'DC'), $this->device(2, 'sw-b', 'DC'), $this->device(3, 'sw-c', 'DC')];
        $ports = [
            11 => $this->port(11, 1, 'Ethernet49/1', oper: 'down') + ['changed_at' => 1_000_500],
            21 => $this->port(21, 2, 'Ethernet49/1', oper: 'down') + ['changed_at' => 1_000_900],
            12 => $this->port(12, 1, 'Ethernet50/1') + ['changed_at' => 900_000],
            31 => $this->port(31, 3, 'Ethernet50/1'),
        ];
        $g = (new GraphAssembler(new Config()))->assemble($devices, $ports, [$this->link(11, 1, 21, 2), $this->link(12, 1, 31, 3)], [], []);
        $down = $this->edge($g, 'd1', 'd2');
        $this->assertSame('down', $down['state']);
        $this->assertSame(1_000_900, $down['down_since'], 'linki son düşüren uç');
        $this->assertSame(1_000_900, $down['members'][0]['down_since']);
        $up = $this->edge($g, 'd1', 'd3');
        $this->assertNull($up['down_since'], 'up linkte süre yok');
        $this->assertNull($up['members'][0]['down_since']);
    }

    public function testDownSinceUnknownWhenDeviceDown(): void
    {
        $devices = [$this->device(1, 'sw-a', 'DC'), $this->device(2, 'sw-b', 'DC', ['up' => false])];
        $ports = [11 => $this->port(11, 1, 'Ethernet49/1', oper: 'down') + ['changed_at' => 5], 21 => $this->port(21, 2, 'Ethernet49/1')];
        $g = (new GraphAssembler(new Config()))->assemble($devices, $ports, [$this->link(11, 1, 21, 2)], [], []);
        $this->assertNull($this->edge($g, 'd1', 'd2')['down_since'], 'cihaz down ise port zamanı linkin düşüşünü göstermez');
    }

    public function testPortChangeTimeFromUptime(): void
    {
        $f = [\Arya\PharusTopology\Topology\TopologyRepository::class, 'degisimZamani'];
        $this->assertSame(4400, $f([1000, 5000], 40_000), 'uptime 1000 sn, değişim 400. saniyede, yoklama 5000');
        $this->assertNull($f([1000, 5000], 0), 'ifLastChange yok');
        $this->assertNull($f([1000, 5000], 200_000), 'sayaç uptimedan büyük: cihaz yeniden başlamış');
        $this->assertNull($f(null, 40_000), 'cihaz saati yok');
        $this->assertNull($f([600 * 86400, 5000], 40_000), 'uptime 497 günü aştı: sysUpTime sarmış olabilir, süre uydurulmaz');
        $this->assertSame(5000 - (42_949_671 - 400), $f([42_949_671, 5000], 40_000), 'sınırın hemen altı hâlâ hesaplanır');
    }

    public function testNocBackboneExcludesOobAndExternal(): void
    {
        $o = GraphAssembler::omurga([
            ['state' => 'up'], ['state' => 'down'], ['state' => 'degraded'],
            ['state' => 'down', 'oob' => true], ['state' => 'up', 'external' => true],
        ]);
        $this->assertSame(['backbone' => 3, 'backbone_down' => 1, 'backbone_degraded' => 1], $o);
    }
}
