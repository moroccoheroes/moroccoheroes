<?php

use App\Http\Controllers\Admin\HeroController;
use App\Http\Controllers\Admin\SearchRequestController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::inertia('/', 'welcome')->name('home');

Route::middleware(['auth', 'verified'])->group(function () {
    Route::inertia('dashboard', 'dashboard')->name('dashboard');
});

Route::post('/locale/{locale}', function (Request $request, string $locale) {
    abort_unless(array_key_exists($locale, config('locales.supported')), 404);

    $request->session()->put('locale', $locale);

    return back();
})->name('locale.switch');

/*
|--------------------------------------------------------------------------
| Espace d'administration
|--------------------------------------------------------------------------
|
| Tout ce qui touche aux fiches et aux demandes passe par ici. Les routes
| vivent dans le groupe : c'est lui qui pose le prefixe /admin, le prefixe
| de nom « admin. » et l'authentification. Une route ecrite en dehors
| repond sans prefixe et sans garde, ce qui ne se voit pas tout de suite.
|
*/

Route::middleware(['auth', 'verified'])
    ->prefix('admin')
    ->name('admin.')
    ->group(function () {
        Route::get('requests', [SearchRequestController::class, 'index'])
            ->name('requests.index');

        Route::post('requests/{searchRequest}/run', [SearchRequestController::class, 'run'])
            ->name('requests.run');

        Route::get('heroes', [HeroController::class, 'index'])
            ->name('heroes.index');

        // Hero::getRouteKeyName() renvoie 'slug' : /admin/heroes/touria-chaoui/edit
        Route::get('heroes/{hero}/edit', [HeroController::class, 'edit'])
            ->name('heroes.edit');

        Route::patch('heroes/{hero}', [HeroController::class, 'update'])
            ->name('heroes.update');

        Route::post('heroes/{hero}/publish', [HeroController::class, 'publish'])
            ->name('heroes.publish');

        Route::post('heroes/{hero}/unpublish', [HeroController::class, 'unpublish'])
            ->name('heroes.unpublish');
            
            Route::post('heroes/{hero}/research', [HeroController::class, 'research'])
    ->name('heroes.research');
    });

require __DIR__.'/settings.php';