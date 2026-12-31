# Pharus Topology

PharusNMS (LibreNMS) için LLDP/CDP komşuluklarından otomatik üretilen ağ topolojisi eklentisi.

Eklenti üç ekran getirir:

- **Topoloji** (`/plugin/topology`): Solda görünüm ve filtreler (yerleşim, gruplama, aranabilir grup listesi, göster/gizle anahtarları, simge stili), ortada harita, sağda seçilen cihazın ya da linkin ayrıntısı. Açık ve koyu tema (sağ üstteki düğme; tarayıcıda hatırlanır). Cihazlar tiplerine göre simgeyle gösterilir: switch, core/L3 switch, router, firewall, load balancer, sunucu, hypervisor, depolama, kablosuz AP ve ISP bulutu; elle seçim için ayrıca VPN, IPsec, SSL VPN, MFA, kimlik sunucusu, WAF, proxy ve istemci / PC. Dört cihaz görünümü vardır: **Kart** (renkli simge rozeti, ad, IP ve durum noktası; varsayılan), **Düz** (tip rengine göre yuvarlak), **3B** (renkli izometrik çizim) ve **Üretici** (Pharus'un kendi OS simgeleri). Otomatik tahmin yanlışsa yönetici cihaza **sağ tıklayıp** açılan menüden ya da cihaza tıklayıp sağ paneldeki **Simge** listesinden türü (switch, router, firewall, sunucu…) elle seçer; seçim herkes için geçerlidir, çizimlere de yansır, "Otomatik" ile geri alınır (`storage/app/pharus-topology/icons.json`). Down linkin üzerinde ne zamandan beri down olduğu yazar (LibreNMS olay kaydından; yoksa portun `ifLastChange` değerinden). Brocade FabricOS/NOS cihazları (FC/SAN switch) switch sayılır. Alarmı olan cihazın simgesinde uyarı/kritik rozeti ve hafif bir hale çıkar. Tip, LibreNMS'teki cihaz tipi, OS ve donanım bilgisinden otomatik çıkarılır. LibreNMS'in eşleştiremediği LLDP/CDP komşuları ad (hostname/sysName, domain'siz kısa ad ya da IP) ile Pharus'taki cihaza bağlanır; eşleşmeyenler tiplerine göre çizilir, yalnızca ISP/PE/CE olduğu anlaşılanlar bulutla ve en üstte gösterilir. Cihazlar grup kutularında ve katmanlarda (ISP → Edge → Firewall → Core → Dağıtım → Cloud → Erişim → Sunucu → OOB) dizilir; birbirine bağlı gruplar yan yana gelir. Linkler mavidir; yüksek doluluk turuncu, down kırmızı kesik çizgiyle gösterilir. Port-channel ve MLAG üyeleri tek kenarda toplanır. Bir üye düştüğünde kenar "eksik üye" olarak işaretlenir. Bir cihaza tıklayınca sağ panelde bilgileri, komşuları ve sorunları görünür; çift tıklayınca cihazın çevresi açılır. Ekranda ayrıca:
  - "Yolu izle" ile iki cihaz arasındaki yolu bulma,
  - arama,
  - grup, OOB ve Pharus dışı komşu filtreleri,
  - "Yalnızca sorunlu yollar" görünümü,
  - açılıp kapanan lejant,
  - Visio, draw.io, PNG, SVG ve JSON dışa aktarma,
  - yöneticiler için elle düzenlenen yerleşimi kaydetme

  bulunur. **Trafik akışı** açıkken (varsayılan) linkler doluluğa göre maviden kırmızıya renklenir ve üzerlerinde akan ışık trafiğin yönünü gösterir; hız doluluğa göre artar. Link panelinde iki yöndeki trafik bit/sn olarak yazılır. Üç yerleşim vardır:
  - **Katmanlı:** Katmanlar tüm gruplarda aynı hizada durur.
  - **Kompakt:** Gruplar sıkı bir ızgarada yer alır.
  - **Serbest:** Kuvvet tabanlı yerleşim kullanılır.
- **Elle çizim** ("Yeni çizim" düğmesi): Boş bir sayfaya kendi haritanızı çizersiniz.
  - Soldaki listeden Pharus cihazlarını sürükleyip bırakın ya da **bir grubun tamamını** tek seçimle ekleyin (katman sırasıyla dizilir ve etrafına bölge çizilir). Ekrandaki otomatik görünüm de tek tıkla çizime kopyalanabilir.
  - Aynı iki cihaz arasına birden fazla link çizilebilir (ör. SAN ↔ ESX iki port): her link kendi port çiftiyle yan yana çizilir, başka linkte kullanılan portlar listede işaretlenir. Link panelindeki "Tek link olarak grupla" ile linkler tek bir "2× link" kenarı olarak (çift çizgi, toplam hız ve doluluk) gösterilir; "Ayrı ayrı göster" ile açılır.
  - Haritadaki Pharus cihazları arasındaki LLDP/CDP linkleri kendiliğinden çizilir ve canlı güncellenir (araç çubuğundaki "LLDP linkleri" ile kapatılabilir). Bir cihazın Pharus'taki komşuları "Komşularını ekle" ile eklenir.
  - **Bağla** (L) aracıyla bir öğeden diğerine sürükleyerek ya da sırayla iki öğeye tıklayarak link çizilir; etiket, kablo tipi (Bakır, Fiber SM/MM, DAC, Kablosuz, VPN/tünel) ve çizgi stili sağ panelden seçilir.
  - **Gerçek port bağlama**: elle çizilen linkin Pharus cihazı olan ucuna o cihazın gerçek portu seçilir (arama kutulu liste: port adı, hız, durum, açıklama). Port seçilen link, otomatik linkler gibi canlı trafiği (iki yön ayrı), doluluğu, hızı ve durumu gösterir; doluluğa göre renklenir, trafik akışı animasyonu çalışır, port down ise link down çizilir. Tek uç yeterlidir — ör. firewall'un WAN portu ↔ ISP şekli. Panelden portun Pharus grafiğine gidilir.
  - **Şekiller** sekmesi Pharus'ta olmayan cihazlar içindir (ISP, karşı taraf, planlanan cihaz): ad, tip, IP ve açıklama girilir. Altyapı türlerinin yanında güvenlik ve erişim simgeleri de vardır: VPN gateway, IPsec tünel, SSL VPN, MFA / OTP, kimlik sunucusu (AD/RADIUS), WAF, proxy ve istemci / PC. Şeklin tipi sağ panelden ya da şekle **sağ tıklayarak** değiştirilir (geri alınabilir).
  - Çizimdeki Pharus cihazına sağ tıklayınca otomatik haritadaki simge menüsü açılır; seçim cihaza bağlıdır, tüm haritalarda geçerlidir.
  - **Bölge** (B) lokasyon, VLAN ya da müşteri kutusudur; taşındığında içindekiler de taşınır, köşesinden boyutlandırılır, rengi seçilir. **Not** (N) sarı yapışkan nottur.
  - Geri al/yinele (Ctrl+Z / Ctrl+Shift+Z), çoğalt (Ctrl+D), sil (Delete), hizalama ve eşit dağıtma, ızgaraya yapışma (G), ok tuşlarıyla ince ayar, Shift+sürükleme ile alan seçimi vardır. Ctrl+S kaydeder.
  - Çizimler "Haritalar" menüsünde **Çizim** etiketiyle listelenir; açıldığında cihaz durumları canlıdır, "Düzenle" ile yeniden düzenlenir. Visio ve draw.io dışa aktarma çizimlerde de çalışır (bölge ve notlar dahil).
- **Kablo tipleri**: Her linkin kablo tipi Pharus'un SFP/transceiver kaydından (tip, konnektör, kablo, dalga boyu) ve port tipinden çıkarılır: Fiber SM, Fiber MM, DAC, Bakır, Kablosuz, Sanal/tünel. Çizginin rengi link durumunu, kılıfı kablo tipini gösterir (SM sarı, MM turkuaz, DAC gri kılıf; bakır ince düz çizgi; kablosuz noktalı). Etikette "SM 10G", "Bakır 1G" gibi yazar; link panelinde her üyenin SFP modeli görünür. SFP kaydı olmayan portlarda tip hız ve port adından tahmin edilir ve panelde "tahmini" diye belirtilir.
- **Bağlantı kaynağı**: Varsayılan yalnızca LLDP/CDP'dir, yani gerçek kablolar. ARP/MAC eşleşmesi kablo değildir; iki cihazın aynı ağda olduğunu gösterir. Ayardan açılırsa yalnızca hiç LLDP/CDP komşusu olmayan cihazları tek bağlantıyla haritaya iliştirmek için kullanılır.
- **Cihaz çevresi** (`/plugin/topology?device=ID&depth=2`): Pharus'un cihaz sayfasındaki Neighbours › Map ekranının yerini tutar. Seçilen cihazın komşuları 1–3 atlama derinliğe kadar, aynı veriyle (LibreNMS `network_map_items`) ama simgeli ve katmanlı çizilir. Haritada bir cihaza çift tıklamak o cihazın çevresine geçer.
- **Gruplama**: Kutular varsayılan olarak LibreNMS **cihaz gruplarıdır**. Bir cihaz birden çok gruptaysa en dar grubuna konur; Firewalls gibi işlev grupları ayardan dışarıda bırakılabilir. "Bağlantı kümesi" (birbirine kablolu cihazlar), "Lokasyon" ya da "Gruplama yok" da seçilebilir. Lokasyon kaydı, bağlı olduğu cihazların çoğundan farklı olan cihazlar özet panelinde "Lokasyon kaydı tutarsız" diye listelenir.
- **Kayıtlı haritalar** ("Haritalar" menüsü): Ekrandaki görünüm (gruplama, filtreler, cihaz çevresi, haritadan çıkarılan cihazlar, elle düzenlenen yerleşim) adıyla kaydedilir ve listeden tek tıkla açılır. Harita içeriği her açılışta güncel LLDP/CDP verisinden yeniden çizilir. Kaydetmek için global okuma yetkisi yeterlidir; haritayı oluşturan kişi ya da yönetici güncelleyip silebilir. Haritalar `storage/app/pharus-topology/maps.json` dosyasında tutulur.
- **Visio ve draw.io dışa aktarma**: Ekrandaki (filtrelenmiş) görünüm `.vsdx` ya da `.drawio` olarak iner. Cihazlar simgeleriyle, linkler port ve doluluk etiketleriyle, gruplar kutu olarak gelir. Visio'da bağlantı uçları cihazlara yapışıktır, cihaz taşınınca bağlantı da gelir. Cihaz şekillerinde IP, OS, donanım, lokasyon ve katman "Shape Data" olarak bulunur.
- **Cihaz sayfasında "Komşular" kartı**: Solda cihazın komşuluk haritası, sağda yerel port, komşu, uzak port ve doluluk tablosu; port-channel tek satırda "Po1 (4)" olarak, başlıkta LLDP/CDP komşu sayıları. LLDP/CDP komşusu olmayan cihazlarda kart görünmez.
- **NOC modu** (`/plugin/topology/noc`): Duvar ekranı için tek sayfaya sığan, ekran çözünürlüğüyle ölçeklenen koyu pano; veriler LibreNMS'in kendi tablolarından gelir. Varsayılan **özet pano**: dört gösterge (cihazlar up, kritik alarm, uyarı, omurga linkleri), site sağlığı kutuları ve aktif sorunlar. Sağ üstteki düğmeyle (ya da `?pano=ayrintili`) aşağıdaki **ayrıntılı panoya** geçilir; seçim tarayıcıda hatırlanır.
  - Üst şerit: erişilebilirlik (şimdi + LibreNMS'in 24 saat / 7 gün SLA'sı, saat saat down cihaz sayısı), kritik alarm ve uyarı (saatlik açılan alarm grafiği, `alert_log`), down cihazlar ve ne kadar süredir down oldukları (`device_outages`), son 24 saatin kesinti sayısı ile ortalama/en uzun süresi, link sağlığı ve en dolu linkler.
  - Cihaz durumu: her cihaz, cihaz grubuna göre küçük bir kare; down olanlar yanıp söner, sorunlu cihazlar ve alarmları grup altında yazılır, grubun 24 saatlik SLA'sı başlıkta. Kareye gelince cihaz bilgisi çıkar, tıklayınca cihaz sayfası açılır.
  - Aktif sorunlar: ne zamandan beri sürdüğü, yeni olanlar "YENİ", onaylananlar (acknowledged) "ONAYLI" etiketiyle. Yeni bir kritik alarm ya da down cihaz geldiğinde ekranın kenarı kısa süre kırmızı yanar.
  - Son 24 saatin olay akışı (cihaz düştü/geldi, alarm açıldı/kapandı), kesinti zaman çizelgesi (cihaz başına kırmızı çubuklar, süren kesintiler hareketli) ve saat saat alarm yoğunluğu, anlık en çok trafik taşıyan arayüzler (giriş/çıkış).
  - SSL sertifikası gibi düşük öncelikli alarmlar ayardan gizlenir, yalnızca sayıları gösterilir.

Eklenti dependency map'i (elle girilen parent/child ilişkileri) kullanmaz. Kablolamayı LLDP/CDP komşuluklarından (`links` tablosu) otomatik çıkarır; isteğe bağlı olarak ARP/MAC eşleşmesi (`ipv4_mac`, `ipv4_addresses`) yalnızca LLDP'siz cihazları iliştirmek için kullanılabilir.

Eklenti LibreNMS tablolarına yazmaz, yalnızca okur. Kullandığı tablolar: `links`, `ipv4_mac`, `ipv4_addresses`, `ports`, `transceivers`, `ports_stack`, `devices`, `locations`, `alerts` ve `alert_rules`. Kullanıcı yalnızca yetkisi olan cihazları görür. Elle kaydedilen yerleşim ve elle seçilen cihaz simgeleri `storage/app/pharus-topology/` altında JSON olarak tutulur.

## Gereksinimler

- LibreNMS 24.x ve üzeri, plugin sistemi v2 (`lnms plugin:add` komutu). 26.10.2 üzerinde test edildi; 26.11 ile uyumlu olacak şekilde yazıldı.
- PHP 8.2 ve üzeri.
- Cihazlarda LLDP veya CDP keşfi açık olmalı. Bunun için LibreNMS'te `discovery_modules.discovery-protocols` açık olmalı.

## Kurulum

Eklenti Packagist'te `demirozmustafa/pharus-topology` paketi olarak yayınlanır ve LibreNMS'in kendi eklenti komutuyla kurulur. LibreNMS eklentiyi `composer.plugins.json` dosyasına yazar; gece güncellemesi (`daily.sh`) `composer.json`'ı sıfırlasa da bu listeyi geri yükler. Böylece eklenti güncellemelerden sonra yerinde kalır ve yeni sürümleri gece güncellemesinde kendisi alır.

### MasterPharus'a bağlı kurulumlar

MasterPharus › Filo İşlemleri › Toplu Yayın ekranında **Topoloji eklentisi**ni seçip müşterileri işaretleyin. Ajan (2.103.0+) bir sonraki yoklamada eklentiyi kurar, etkinleştirir ve üç kanıtla doğrular: paket dosyaları, `composer.plugins.json` kaydı ve `/plugin/topology` rotası. Aynı işlem kurulu olanları günceller. Tablodaki "Topoloji eklentisi" sütunu her müşteride kaç kurulumda eklentinin olduğunu, sürümünü ve gece güncellemesine karşı korunmayan eski elle kurulumları gösterir.

### Elle kurulum

```bash
cd /opt/pharus
sudo -u pharus ./lnms plugin:add demirozmustafa/pharus-topology '^1.0'
sudo -u pharus ./lnms plugin:enable pharus-topology
sudo -u pharus php artisan optimize:clear
sudo systemctl reload php8.4-fpm   # kurulumdaki PHP sürümü
```

Eklenti **Plugins › Topoloji** menüsünde görünür.

### Eski "path deposu" kurulumundan geçiş

İlk kurulumlar eklentiyi `/opt/pharus-topology` klasöründen, `pharus` kullanıcısının global Composer ayarındaki bir path deposuyla (`@dev`) aldı. MasterPharus'un kurulum işi bu tanımı kendisi kaldırır. Elle geçiş için:

```bash
cd /opt/pharus
sudo -u pharus php scripts/composer_wrapper.php config --global --unset repositories.pharus-topology
sudo -u pharus ./lnms plugin:add demirozmustafa/pharus-topology '^1.0'
sudo -u pharus php artisan optimize:clear
```

`/opt/pharus-topology` klasörü artık kullanılmaz; silinebilir.

### Güncelleme

Gece güncellemesi yeni sürümü kendisi alır. Beklemeden almak için kurulum komutunu (`plugin:add`) yeniden çalıştırın ya da MasterPharus'tan işi tekrar gönderin.

### Kaldırma

```bash
cd /opt/pharus
sudo -u pharus ./lnms plugin:disable pharus-topology
sudo -u pharus ./lnms plugin:remove demirozmustafa/pharus-topology
```

### Sürüm yayınlama

Otomatik: `VERSION` dosyasını değiştirip main'e push etmek yeterli. `.github/workflows/surum.yml`
etiketi (`v<sürüm>`) ve GitHub release'ini açar; Packagist GitHub bağlantısıyla yeni etiketi kendisi alır.
İş kendi sunucumuzdaki self-hosted çalıştırıcıda koşar; bu depoya bağlı bir çalıştırıcı yoksa iş "Queued" bekler.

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
src/Topology/MapStore.php          Kayıtlı haritalar ve çizimler (içerik doğrulaması dahil)
resources/assets/                  topology.js, editor.js (elle çizim), noc.js, neighbors.js, icons.js (cihaz simgeleri), export.js (Visio/draw.io), CSS ve kütüphaneler
```

### JSON uçları

Tüm uçlar oturum gerektirir.

- `GET /plugin/topology/data?view=layered|location|free`: Topoloji grafiği.
- `GET /plugin/topology/device/{id}/neighbors`: Tek cihazın komşuları.
- `GET /plugin/topology/noc/data`: NOC özeti.
- `GET|DELETE /plugin/topology/maps/{id}`, `POST /plugin/topology/maps`: Kayıtlı harita ve çizimler (global okuma yetkisi; güncelleme/silme yalnızca oluşturan ya da admin).
- `POST /plugin/topology/layout`, `POST /plugin/topology/layout/reset`: Yerleşimi kaydeder ya da sıfırlar. Yalnızca admin kullanabilir.

## Üçüncü taraf kütüphaneler

`resources/assets/` altında şu kütüphaneler bulunur:

- [Cytoscape.js](https://js.cytoscape.org/) 3.35 (MIT)
- cytoscape-fcose 2.2, cose-base 2.2, layout-base 2.0 (MIT)
- cytoscape-svg 0.4 (GPL-3.0)
- JSZip 3.10 (MIT veya GPL-3.0)

Eklenti LibreNMS ile aynı lisansla, GPL-3.0-or-later olarak dağıtılır.
