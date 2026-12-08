<?php

namespace Arya\PharusTopology\Hooks;

use App\Models\Device;
use App\Models\Link;
use Arya\PharusTopology\Http\TopologyController;
use Arya\PharusTopology\Topology\Config;
use Illuminate\Contracts\View\View;
use LibreNMS\Interfaces\Plugins\Hooks\DeviceOverviewHook;

/**
 * Cihaz ana sayfasına "Komşular" kartı ekler. LLDP/CDP komşusu olmayan cihazlarda kart görünmez.
 */
class DeviceOverview implements DeviceOverviewHook
{
    public function authorize(Device $device): bool
    {
        return Link::where('local_device_id', $device->device_id)
            ->orWhere('remote_device_id', $device->device_id)
            ->exists();
    }

    public function handle(string $pluginName, Device $device): View
    {
        return view(Config::PLUGIN_NAME . '::device-overview', [
            'device' => $device,
            'version' => TopologyController::version(),
        ]);
    }
}
