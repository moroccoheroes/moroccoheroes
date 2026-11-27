<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Hero;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Les fiches, cote administration.
 *
 * Trois filtres cumulables : statut, categorie, nom. Chacun n'entre dans
 * la requete que s'il est renseigne, via when() : une page sans filtre
 * ne paie pas de conditions inutiles.
 */
class HeroController extends Controller
{
    public function index(Request $request): Response
    {
        $filters = [
            'status' => $request->string('status')->toString() ?: null,
            'category' => $request->string('category')->toString() ?: null,
            'search' => $request->string('search')->toString() ?: null,
        ];

        $heroes = Hero::query()
            ->with(['translations', 'category.translations'])
            ->when(
                $filters['status'],
                fn ($query, $status) => $query->where('status', $status),
            )
            ->when(
                $filters['category'],
                fn ($query, $slug) => $query->whereHas(
                    'category',
                    fn ($category) => $category->where('slug', $slug),
                ),
            )
            // La recherche porte sur les traductions : taper un nom arabe
            // doit trouver la fiche autant qu'un nom francais.
            ->when(
                $filters['search'],
                fn ($query, $term) => $query->whereHas(
                    'translations',
                    fn ($translation) => $translation->where('name', 'like', "%{$term}%"),
                ),
            )
            ->latest('updated_at')
            ->paginate(20)
            ->withQueryString();

        return Inertia::render('admin/heroes/index', [
            'heroes' => $heroes,
            'filters' => $filters,

            // Seules les categories qui portent des fiches : un menu de
            // vingt entrees dont seize vides n'aide personne.
            'categories' => Category::whereHas('heroes')
                ->with('translations')
                ->get()
                ->map(fn (Category $category) => [
                    'slug' => $category->slug,
                    'name' => $category->tr('name'),
                ])
                ->sortBy('name')
                ->values(),

            'counts' => Hero::query()
                ->selectRaw('status, count(*) as total')
                ->groupBy('status')
                ->pluck('total', 'status'),
        ]);
    }
}