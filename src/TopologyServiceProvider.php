<?php

namespace Arya\PharusTopology;

use Arya\PharusTopology\Hooks\DeviceOverview;
use Arya\PharusTopology\Hooks\Menu;
use Arya\PharusTopology\Hooks\Settings;
use Arya\PharusTopology\Topology\Config;
use Illuminate\Support\ServiceProvider;
use LibreNMS\Interfaces\Plugins\Hooks\DeviceOverviewHook;
use LibreNMS\Interfaces\Plugins\Hooks\MenuEntryHook;
use LibreNMS\Interfaces\Plugins\Hooks\SettingsHook;
use LibreNMS\Interfaces\Plugins\PluginManagerInterface;

class TopologyServiceProvider extends ServiceProvider
{
    public function boot(PluginManagerInterface $pluginManager): void
    {
        $name = Config::PLUGIN_NAME;

        $pluginManager->publishHook($name, MenuEntryHook::class, Menu::class);
        $pluginManager->publishHook($name, DeviceOverviewHook::class, DeviceOverview::class);
        $pluginManager->publishHook($name, SettingsHook::class, Settings::class);

        // Görünümler her zaman yüklenir (ayar sayfası plugin kapalıyken de açılabilsin)
        $this->loadViewsFrom(__DIR__ . '/../resources/views', $name);

        if (! $pluginManager->pluginEnabled($name)) {
            return;
        }

        $this->loadRoutesFrom(__DIR__ . '/../routes/web.php');
    }
}
