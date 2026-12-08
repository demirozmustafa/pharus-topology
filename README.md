# Pharus Topology

PharusNMS (LibreNMS) için LLDP/CDP komşuluklarından otomatik üretilen ağ topolojisi eklentisi.

Eklenti üç ekran getirir:

- **Topoloji** (`/plugin/topology`): Cihazlar tiplerine göre simgeyle gösterilir: switch, core/L3 switch, router, firewall, load balancer, sunucu, hypervisor, depolama, kablosuz AP ve ISP bulutu. Tip, LibreNMS'teki cihaz tipi, OS ve donanım bilgisinden otomatik çıkarılır. "Simge" seçeneğiyle Pharus'un kendi üretici/OS simgelerine (Arista, Fortinet, HPE…) geçilebilir; seçim tarayıcıda hatırlanır. LibreNMS'in eşleştiremediği LLDP/CDP komşuları ad (hostname/sysName, domain'siz kısa ad ya da IP) ile Pharus'taki cihaza bağlanır; eşleşmeyenler switch simgesiyle, yalnızca ISP/PE/CE olduğu anlaşılanlar bulutla çizilir. Cihazlar site kutularında ve katmanlarda (ISP → Edge → Firewall → Core → Dağıtım → Cloud → Erişim → Sunucu → OOB) dizilir. Linkler duruma göre renklenir: yeşil up, turuncu yüksek doluluk, kırmızı kesik çizgi down. Port-channel ve MLAG üyeleri tek kenarda toplanır. Bir üye düştüğünde kenar "eksik üye" olarak işaretlenir. Bir cihaza tıklayınca sağ panelde bilgileri, komşuları ve sorunları görünür; çift tıklayınca cihaz sayfası açılır. Ekranda ayrıca:
  - "Yolu izle" ile iki cihaz arasındaki yolu bulma,
  - arama,
  - site, OOB ve dış komşu filtreleri,
  - "Sadece sorunlu yollar" görünümü,
  - PNG, SVG ve JSON dışa aktarma,
  - yöneticiler için elle düzenlenen yerleşimi kaydetme

  bulunur. Üç görünüm vardır:
  - **Katmanlı:** Katmanlar tüm sitelerde aynı hizada durur.
  - **Lokasyon:** Siteler sıkı bir ızgarada yer alır.
  - **Serbest:** Kuvvet tabanlı yerleşim kullanılır.
- **Kablo tipleri**: Her linkin kablo tipi Pharus'un SFP/transceiver kaydından (tip, konnektör, kablo, dalga boyu) ve port tipinden çıkarılır: Fiber SM, Fiber MM, DAC, Bakır, Kablosuz, Sanal/tünel. Çizginin rengi link durumunu, kılıfı kablo tipini gösterir (SM sarı, MM turkuaz, DAC gri kılıf; bakır ince düz çizgi; kablosuz noktalı). Etikette "SM 10G", "Bakır 1G" gibi yazar; link panelinde her üyenin SFP modeli görünür. SFP kaydı olmayan portlarda tip hız ve port adından tahmin edilir ve panelde "tahmini" diye belirtilir.
- **Bağlantı kaynağı**: Varsayılan yalnızca LLDP/CDP'dir, yani gerçek kablolar. ARP/MAC eşleşmesi kablo değildir; iki cihazın aynı ağda olduğunu gösterir. Ayardan açılırsa yalnızca hiç LLDP/CDP komşusu olmayan cihazları tek bağlantıyla haritaya iliştirmek için kullanılır.
- **Cihaz çevresi** (`/plugin/topology?device=ID&depth=2`): Pharus'un cihaz sayfasındaki Neighbours › Map ekranının yerini tutar. Seçilen cihazın komşuları 1–3 atlama derinliğe kadar, aynı veriyle (LibreNMS `network_map_items`) ama simgeli ve katmanlı çizilir. Haritada bir cihaza çift tıklamak o cihazın çevresine geçer.
- **Gruplama**: Kutular varsayılan olarak LibreNMS **cihaz gruplarıdır**. Bir cihaz birden çok gruptaysa en dar grubuna konur; Firewalls gibi işlev grupları ayardan dışarıda bırakılabilir. "Bağlantı kümesi" (birbirine kablolu cihazlar), "Lokasyon" ya da "Gruplama yok" da seçilebilir. Lokasyon kaydı, bağlı olduğu cihazların çoğundan farklı olan cihazlar özet panelinde "Lokasyon kaydı tutarsız" diye listelenir.
- **Kayıtlı haritalar** ("Haritalar" menüsü): Ekrandaki görünüm (gruplama, filtreler, cihaz çevresi, haritadan çıkarılan cihazlar, elle düzenlenen yerleşim) adıyla kaydedilir ve listeden tek tıkla açılır. Harita içeriği her açılışta güncel LLDP/CDP verisinden yeniden çizilir. Kaydetmek için global okuma yetkisi yeterlidir; haritayı oluşturan kişi ya da yönetici güncelleyip silebilir. Haritalar `storage/app/pharus-topology/maps.json` dosyasında tutulur.
- **Visio ve draw.io dışa aktarma**: Ekrandaki (filtrelenmiş) görünüm `.vsdx` ya da `.drawio` olarak iner. Cihazlar simgeleriyle, linkler port ve doluluk etiketleriyle, gruplar kutu olarak gelir. Visio'da bağlantı uçları cihazlara yapışıktır, cihaz taşınınca bağlantı da gelir. Cihaz şekillerinde IP, OS, donanım, lokasyon ve katman "Shape Data" olarak bulunur.
- **Cihaz sayfasında "Komşular" kartı**: Cihazın küçük komşuluk haritası ile yerel port, komşu, uzak port, hız ve doluluk tablosu. LLDP/CDP komşusu olmayan cihazlarda kart görünmez.
- **NOC modu** (`/plugin/topology/noc`): Duvar ekranı için tam ekran, koyu, 30 saniyede bir yenilenen özet. Üstte büyük sayılar (up cihaz, kritik alarm, uyarı, sorunlu link) yer alır. Altında site sağlık kartları ve aktif sorun listesi bulunur. SSL sertifikası gibi düşük öncelikli alarmlar listede gizlenir, yalnızca sayıları gösterilir.

Eklenti dependency map'i (elle girilen parent/child ilişkileri) kullanmaz. Kablolamayı LLDP/CDP komşuluklarından (`links` tablosu) otomatik çıkarır; isteğe bağlı olarak ARP/MAC eşleşmesi (`ipv4_mac`, `ipv4_addresses`) yalnızca LLDP'siz cihazları iliştirmek için kullanılabilir.

Eklenti LibreNMS tablolarına yazmaz, yalnızca okur. Kullandığı tablolar: `links`, `ipv4_mac`, `ipv4_addresses`, `ports`, `transceivers`, `ports_stack`, `devices`, `locations`, `alerts` ve `alert_rules`. Kullanıcı yalnızca yetkisi olan cihazları görür. Elle kaydedilen yerleşim `storage/app/pharus-topology/` altında JSON olarak tutulur.

## Gereksinimler

- LibreNMS 24.x ve üzeri, plugin sistemi v2. 26.10.2 üzerinde test edildi; 26.11 ile uyumlu olacak şekilde yazıldı.
- PHP 8.2 ve üzeri.
- Cihazlarda LLDP veya CDP keşfi açık olmalı. Bunun için LibreNMS'te `discovery_modules.discovery-protocols` açık olmalı.

## Kurulum (Pharus sunucusunda)

Önerilen yol, repoyu sunucuya klonlayıp Composer'a "path" deposu olarak tanıtmaktır. Bu yöntem özel (private) repoda da çalışır. Ayrıca `git pull` sonrası değişiklikler hemen geçerli olur.

```bash
# 1) Repoyu LibreNMS dizininin dışına klonla
sudo git clone https://github.com/demirozmustafa/pharus-topology.git /opt/pharus-topology
sudo chown -R librenms:librenms /opt/pharus-topology

# 2) librenms kullanıcısının Composer ayarına path deposu olarak ekle
#    (LibreNMS'in git'le güncellenen composer.json dosyasına dokunulmaz)
sudo -u librenms composer config --global repositories.pharus-topology \
  '{"type": "path", "url": "/opt/pharus-topology", "options": {"symlink": true}}'

# 3) Eklentiyi kur (LibreNMS bunu composer.plugins.json'a yazar, güncellemelerde korunur)
cd /opt/librenms
sudo -u librenms ./lnms plugin:add demirozmustafa/pharus-topology @dev

# 4) Önbellekleri temizle
sudo -u librenms php artisan optimize:clear
```

Kurulumdan sonra eklenti **Plugins › Topoloji** menüsünde görünür. Plugin Admin ekranında `pharus-topology` açık durumda olmalıdır. Kapalıysa:

```bash
sudo -u librenms ./lnms plugin:enable pharus-topology
```

### Güncelleme

```bash
cd /opt/pharus-topology && sudo -u librenms git pull
cd /opt/librenms && sudo -u librenms php artisan optimize:clear
```

### Kaldırma

```bash
cd /opt/librenms && sudo -u librenms ./lnms plugin:remove demirozmustafa/pharus-topology
```

## Üst menüye "Topoloji" ve "NOC" eklemek (isteğe bağlı)

LibreNMS'te eklentiler menüye yalnızca **Plugins** açılır listesi altından eklenebilir. Üst menüye ayrı bir giriş koymak için LibreNMS'in özel menü dosyasını kullanın: `/opt/librenms/resources/views/menu/custom.blade.php`.

Sunucunuzdaki "Other Pharus" ve "Other zerto" menüleri büyük olasılıkla bu dosyadan geliyor. Dosya zaten varsa içeriğini silmeden aşağıdaki bloğu ekleyin:

```blade
<li class="dropdown">
    <a href="{{ url('plugin/topology') }}" class="dropdown-toggle" data-hover="dropdown" data-toggle="dropdown">
        <i class="fa fa-sitemap fa-fw fa-lg fa-nav-icons" aria-hidden="true"></i>
        <span class="hidden-sm">Topoloji</span>
    </a>
    <ul class="dropdown-menu">
        <li><a href="{{ url('plugin/topology') }}"><i class="fa fa-sitemap fa-fw fa-lg" aria-hidden="true"></i> Topoloji</a></li>
        <li><a href="{{ url('plugin/topology/noc') }}" target="_blank"><i class="fa fa-tv fa-fw fa-lg" aria-hidden="true"></i> NOC modu</a></li>
    </ul>
</li>
```

## Ayarlar

Ayarlar **Plugins › Plugin Admin › pharus-topology** ekranındadır.

| Ayar | Açıklama |
|---|---|
| Katman kuralları | Her satır `regex => Katman` biçimindedir. Kurallar cihaz adı ve hostname üzerinde denenir; ilk eşleşen kazanır. Firewall tipindeki cihazlar kurallardan önce Firewall katmanına gider. Varsayılan kurallar Arya'nın adlandırmasına göre yazılmıştır (`-ext-`, `-bb-`, `cloud-`, `oob`, `esx`). |
| Site birleştirme | Lokasyonlar haritada site kutusu olur. Büyük/küçük harf, boşluk ve tire farkı zaten tek sitede toplanır. Farklı yazılışlar burada eşlenir, örneğin `Vaul-TR => Vault-TR`. |
| Bağlantı kaynakları | LibreNMS network map ile aynı (varsayılan), LLDP/CDP + ARP/MAC ya da yalnızca LLDP/CDP. |
| Doluluk eşikleri | Varsayılan değerler %70 uyarı ve %90 kritiktir. Doluluk, linkin up olan üyelerinde giriş ve çıkış hızlarından büyük olanın toplam hıza oranıdır. |
| Dış komşular | Pharus'ta izlenmeyen LLDP/CDP komşuları (ISP PE'leri gibi) kesik çerçeveli kutu olarak gösterilir. IP telefon, yazıcı ve kamera gibi uç cihazlar regex ile gizlenir. |
| NOC | Yenileme süresi ve listede gizlenecek alarm kuralları (regex). |

## Geliştirme

```bash
composer install
vendor/bin/phpunit
```

`GraphAssembler` veritabanından bağımsızdır, birim testleri onu doğrudan sınar. CI, GitHub'ın makinelerinde değil projenin kendi sunucusundaki self-hosted çalıştırıcıda koşar (`.github/workflows/ci.yml`).

### Dosya yapısı

```
src/TopologyServiceProvider.php    Hook ve route kaydı
src/Hooks/                         Menü, cihaz sayfası kartı, ayar sayfası
src/Http/TopologyController.php    Sayfalar ve JSON uçları
src/Topology/GraphAssembler.php    LLDP/CDP → düğüm/kenar (tekrar eleme, bundle, doluluk, katman, site)
src/Topology/TopologyRepository.php LibreNMS'ten yetkiye göre okuma
src/Topology/Config.php            Ayarlar ve varsayılanlar
src/Topology/LayoutStore.php       Kaydedilen yerleşim
resources/assets/                  topology.js, noc.js, neighbors.js, icons.js (cihaz simgeleri), CSS ve kütüphaneler
```

### JSON uçları

Tüm uçlar oturum gerektirir.

- `GET /plugin/topology/data?view=layered|location|free`: Topoloji grafiği.
- `GET /plugin/topology/device/{id}/neighbors`: Tek cihazın komşuları.
- `GET /plugin/topology/noc/data`: NOC özeti.
- `POST /plugin/topology/layout`, `POST /plugin/topology/layout/reset`: Yerleşimi kaydeder ya da sıfırlar. Yalnızca admin kullanabilir.

## Üçüncü taraf kütüphaneler

`resources/assets/` altında şu kütüphaneler bulunur:

- [Cytoscape.js](https://js.cytoscape.org/) 3.35 (MIT)
- cytoscape-fcose 2.2, cose-base 2.2, layout-base 2.0 (MIT)
- cytoscape-svg 0.4 (GPL-3.0)
- JSZip 3.10 (MIT veya GPL-3.0)

Eklenti LibreNMS ile aynı lisansla, GPL-3.0-or-later olarak dağıtılır.
