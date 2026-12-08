<div class="container-fluid" style="max-width: 980px">
    <h3>Pharus Topology ayarları</h3>
    <p class="text-muted">
        Topoloji ekranı: <a href="{{ route('pharus-topology.page') }}">{{ route('pharus-topology.page') }}</a> ·
        NOC ekranı: <a href="{{ route('pharus-topology.noc') }}">{{ route('pharus-topology.noc') }}</a>
    </p>

    <form method="post" action="{{ route('plugin.update', ['plugin' => $plugin_name]) }}" class="form-horizontal">
        @csrf

        <div class="panel panel-default">
            <div class="panel-heading"><strong>Katman kuralları</strong> <span class="text-muted">({{ $rules_ok }} geçerli kural)</span></div>
            <div class="panel-body">
                <p class="text-muted">
                    Her satır: <code>regex =&gt; Katman</code>. Cihaz adı ve hostname üzerinde, büyük/küçük harf duyarsız denenir; ilk eşleşen kazanır.
                    Firewall tipindeki cihazlar kurallardan önce <em>Firewall</em> katmanına gider. Eşleşmeyen ağ cihazları <em>Access</em>, sunucular <em>Server</em> olur.
                    Geçerli katmanlar: <code>{{ implode(', ', $layers) }}</code>
                </p>
                <textarea name="settings[layer_rules]" rows="9" class="form-control" style="font-family: monospace">{{ $values['layer_rules'] }}</textarea>
            </div>
        </div>

        <div class="panel panel-default">
            <div class="panel-heading"><strong>Gruplama</strong></div>
            <div class="panel-body">
                <div class="form-group">
                    <label class="col-sm-4 control-label" for="pt-grouping">Varsayılan gruplama</label>
                    <div class="col-sm-6">
                        <select id="pt-grouping" name="settings[default_grouping]" class="form-control">
                            <option value="group" @selected($values['default_grouping'] == 'group')>LibreNMS cihaz grupları</option>
                            <option value="cluster" @selected($values['default_grouping'] == 'cluster')>Bağlantı kümeleri (LLDP/CDP ile birbirine bağlı cihazlar)</option>
                            <option value="location" @selected($values['default_grouping'] == 'location')>Lokasyon alanı</option>
                            <option value="none" @selected($values['default_grouping'] == 'none')>Gruplama yok</option>
                        </select>
                        <span class="help-block">Topoloji ekranında "Grupla" menüsünden her an değiştirilebilir.</span>
                    </div>
                </div>
                <div class="form-group">
                    <label class="col-sm-4 control-label" for="pt-group-ignore">Kutu olarak kullanılmayacak gruplar (regex)</label>
                    <div class="col-sm-8">
                        <input id="pt-group-ignore" type="text" name="settings[group_ignore]" value="{{ $values['group_ignore'] }}" class="form-control" style="font-family: monospace">
                        <span class="help-block">Firewalls, ESXi Server gibi işlev grupları. Bir cihaz birden çok gruptaysa en dar grubunun kutusuna girer; buradaki gruplar yalnızca cihazın başka grubu yoksa kullanılır.</span>
                    </div>
                </div>
            </div>
        </div>

        <div class="panel panel-default">
            <div class="panel-heading"><strong>Site birleştirme (lokasyona göre gruplamada)</strong></div>
            <div class="panel-body">
                <p class="text-muted">
                    Lokasyonlar haritada site kutusu olur. Büyük/küçük harf, boşluk ve tire farkı zaten tek sitede toplanır;
                    farklı yazılışları burada eşleyin: <code>Yazılış =&gt; Site adı</code>
                </p>
                <textarea name="settings[site_aliases]" rows="6" class="form-control" style="font-family: monospace">{{ $values['site_aliases'] }}</textarea>
            </div>
        </div>

        <div class="panel panel-default">
            <div class="panel-heading"><strong>Linkler ve komşular</strong></div>
            <div class="panel-body">
                <div class="form-group">
                    <label class="col-sm-4 control-label" for="pt-sources">Bağlantı kaynakları</label>
                    <div class="col-sm-6">
                        <select id="pt-sources" name="settings[link_sources]" class="form-control">
                            <option value="xdp" @selected($values['link_sources'] == 'xdp')>Yalnızca LLDP/CDP (önerilen: gerçek kablolar)</option>
                            <option value="xdp_mac" @selected($values['link_sources'] == 'xdp_mac')>LLDP/CDP + ARP/MAC (yalnızca LLDP komşusu olmayan cihazlar için)</option>
                            <option value="auto" @selected($values['link_sources'] == 'auto')>LibreNMS network_map_items ayarını izle</option>
                        </select>
                        <span class="help-block">ARP/MAC eşleşmesi kablo değildir; iki cihazın aynı ağda olduğunu gösterir (ör. firewall yönetim VLAN'ının ağ geçidiyse tüm switch'lerle "komşu" görünür). Bu yüzden yalnızca hiç LLDP/CDP komşusu olmayan bir cihazı haritaya tek bağlantıyla iliştirmek için kullanılır.</span>
                    </div>
                </div>
                <div class="form-group">
                    <label class="col-sm-4 control-label" for="pt-util-warn">Doluluk uyarı eşiği (%)</label>
                    <div class="col-sm-3"><input id="pt-util-warn" type="number" min="1" max="100" name="settings[util_warn]" value="{{ $values['util_warn'] }}" class="form-control"></div>
                </div>
                <div class="form-group">
                    <label class="col-sm-4 control-label" for="pt-util-crit">Doluluk kritik eşiği (%)</label>
                    <div class="col-sm-3"><input id="pt-util-crit" type="number" min="1" max="100" name="settings[util_crit]" value="{{ $values['util_crit'] }}" class="form-control"></div>
                </div>
                <div class="form-group">
                    <label class="col-sm-4 control-label" for="pt-ext">Pharus'ta izlenmeyen komşular</label>
                    <div class="col-sm-5">
                        <select id="pt-ext" name="settings[show_external]" class="form-control">
                            <option value="1" @selected($values['show_external'] == '1')>Göster (ISP, yönetilmeyen cihazlar)</option>
                            <option value="0" @selected($values['show_external'] != '1')>Gösterme</option>
                        </select>
                    </div>
                </div>
                <div class="form-group">
                    <label class="col-sm-4 control-label" for="pt-ext-ignore">Gösterilmeyecek dış komşular (regex)</label>
                    <div class="col-sm-8">
                        <input id="pt-ext-ignore" type="text" name="settings[external_ignore]" value="{{ $values['external_ignore'] }}" class="form-control" style="font-family: monospace">
                        <span class="help-block">Uzak cihaz adı ve platformunda aranır. IP telefon, yazıcı, kamera gibi uç cihazları gizler.</span>
                    </div>
                </div>
                <div class="form-group">
                    <label class="col-sm-4 control-label" for="pt-refresh">Topoloji yenileme (sn)</label>
                    <div class="col-sm-3"><input id="pt-refresh" type="number" min="15" name="settings[refresh_seconds]" value="{{ $values['refresh_seconds'] }}" class="form-control"></div>
                </div>
            </div>
        </div>

        <div class="panel panel-default">
            <div class="panel-heading"><strong>NOC ekranı</strong></div>
            <div class="panel-body">
                <div class="form-group">
                    <label class="col-sm-4 control-label" for="pt-noc-refresh">Yenileme (sn)</label>
                    <div class="col-sm-3"><input id="pt-noc-refresh" type="number" min="10" name="settings[noc_refresh_seconds]" value="{{ $values['noc_refresh_seconds'] }}" class="form-control"></div>
                </div>
                <div class="form-group">
                    <label class="col-sm-4 control-label" for="pt-noc-hide">Listede gizlenecek alarm kuralları (regex)</label>
                    <div class="col-sm-8">
                        <input id="pt-noc-hide" type="text" name="settings[noc_hide_rules]" value="{{ $values['noc_hide_rules'] }}" class="form-control" style="font-family: monospace">
                        <span class="help-block">Alarm kuralı adında aranır. Eşleşenler NOC listesinde gösterilmez, yalnızca sayısı yazılır.</span>
                    </div>
                </div>
            </div>
        </div>

        <button type="submit" class="btn btn-primary">Kaydet</button>
    </form>
</div>
