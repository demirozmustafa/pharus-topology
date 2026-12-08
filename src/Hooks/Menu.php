<?php

namespace Arya\PharusTopology\Hooks;

use Arya\PharusTopology\Topology\Config;
use LibreNMS\Interfaces\Plugins\Hooks\MenuEntryHook;

class Menu implements MenuEntryHook
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array{0: string, 1: array<string, mixed>}
     */
    public function handle(string $pluginName): array
    {
        return [Config::PLUGIN_NAME . '::menu', []];
    }
}
