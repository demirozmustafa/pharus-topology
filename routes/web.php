<?php

use Arya\PharusTopology\Http\TopologyController;
use Illuminate\Support\Facades\Route;

Route::middleware(['web', 'auth'])->prefix('plugin/topology')->name('pharus-topology.')->group(function (): void {
    Route::get('/', [TopologyController::class, 'page'])->name('page');
    Route::get('noc', [TopologyController::class, 'noc'])->name('noc');
    Route::get('data', [TopologyController::class, 'data'])->name('data');
    Route::get('noc/data', [TopologyController::class, 'nocData'])->name('noc.data');
    Route::get('device/{device}/neighbors', [TopologyController::class, 'neighbors'])->whereNumber('device')->name('neighbors');
    Route::get('device/{device}/ports', [TopologyController::class, 'devicePorts'])->whereNumber('device')->name('device.ports');
    Route::get('ports/stats', [TopologyController::class, 'portStats'])->name('ports.stats');
    Route::post('layout', [TopologyController::class, 'saveLayout'])->name('layout.save');
    Route::post('icon', [TopologyController::class, 'saveIcon'])->name('icon.save');
    Route::post('layout/reset', [TopologyController::class, 'resetLayout'])->name('layout.reset');
    Route::get('maps/{id}', [TopologyController::class, 'showMap'])->where('id', '[a-f0-9]{1,20}')->name('maps.show');
    Route::post('maps', [TopologyController::class, 'saveMap'])->name('maps.save');
    Route::delete('maps/{id}', [TopologyController::class, 'deleteMap'])->where('id', '[a-f0-9]{1,20}')->name('maps.delete');
    Route::get('assets/{file}', [TopologyController::class, 'asset'])->where('file', '[A-Za-z0-9._-]+')->name('asset');
});
