<?php

namespace Arya\PharusTopology\Hooks;

use Arya\PharusTopology\Topology\Config;
use LibreNMS\Interfaces\Plugins\Hooks\SettingsHook;

class Settings implements SettingsHook
{
    public function authorize(): bool
    {
        return true; // ayar sayfası zaten LibreNMS tarafından plugin.admin yetkisiyle korunuyor
    }

    /**
     * @param  array<string, mixed>  $settings
     * @return array<string, mixed>
     */
    public function handle(string $pluginName, array $settings): array
    {
        $config = new Config($settings);

        return [
            'content_view' => Config::PLUGIN_NAME . '::settings',
            'settings' => [
                'values' => $config->all(),
                'plugin_name' => $pluginName,
                'layers' => Config::LAYERS,
                'rules_ok' => count($config->layerRules()),
            ],
        ];
    }
}
