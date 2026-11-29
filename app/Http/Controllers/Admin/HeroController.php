<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateHeroRequest;
use App\Models\Category;
use App\Models\Hero;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Les fiches, cote administration : lister, relire, publier.
 *
 * La relecture est le seul moment ou un humain voit ce que le modele a
 * ecrit. Tout ce qui sort d'ici engage le Ministere, d'ou les conditions
 * posees sur publish() plutot que sur update().
 */
class HeroController extends Controller
{
    /** Ce qu'une fiche doit avoir pour etre mise en ligne. */
    private const PUBLISH_LOCALE = 'fr';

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
            'categories' => $this->categoryOptions(onlyUsed: true),
            'counts' => Hero::query()
                ->selectRaw('status, count(*) as total')
                ->groupBy('status')
                ->pluck('total', 'status'),
        ]);
    }

    public function edit(Hero $hero): Response
    {
        $hero->load(['translations', 'achievements', 'sources']);

        return Inertia::render('admin/heroes/edit', [
            'hero' => [
                'id' => $hero->id,
                'slug' => $hero->slug,
                'status' => $hero->status,
                'category_id' => $hero->category_id,
                'gender' => $hero->gender,
                'birth_year' => $hero->birth_year,
                'death_year' => $hero->death_year,
                'is_alive' => (bool) $hero->is_alive,
                'published_at' => $hero->published_at?->toDateString(),

                // Toutes les langues, meme vides : le formulaire a besoin
                // d'un onglet par langue, pas seulement des existantes.
                'translations' => $this->translationFields($hero),

                'achievements' => $hero->achievements->map(fn ($achievement) => [
                    'year' => $achievement->year,
                    'type' => $achievement->type,
                    'title' => $achievement->title[self::PUBLISH_LOCALE] ?? null,
                ]),

                'sources' => $hero->sources->map(fn ($source) => [
                    'url' => $source->url,
                    'title' => $source->title,
                    'is_verified' => (bool) $source->is_verified,
                ]),
            ],

            'categories' => $this->categoryOptions(),
            'locales' => config('locales.supported'),
            'missing' => $this->missingForPublication($hero),
        ]);
    }

    public function update(UpdateHeroRequest $request, Hero $hero): RedirectResponse
    {
        $hero->update($request->safe()->except('translations'));

        // Meme chemin que l'extraction automatique : une langue videe
        // disparait au lieu de rester en ligne fantome.
        $hero->syncTranslations($request->validated('translations'));

        return back()->with('success', 'Fiche enregistree.');
    }

    /**
     * Met la fiche en ligne, si elle est en etat.
     *
     * Les conditions sont verifiees ici et pas a l'enregistrement : on
     * veut pouvoir sauvegarder une relecture en cours, mais pas publier
     * une fiche sans nom, sans resume ou sans source.
     */
    public function publish(Hero $hero): RedirectResponse
    {
        $missing = $this->missingForPublication($hero);

        if ($missing !== []) {
            return back()->with('error', 'Publication impossible : '.implode(', ', $missing).'.');
        }

        $hero->update([
            'status' => 'published',
            'published_at' => $hero->published_at ?? now(),
        ]);

        return back()->with('success', 'Fiche publiee.');
    }

    public function unpublish(Hero $hero): RedirectResponse
    {
        $hero->update(['status' => 'draft']);

        return back()->with('success', 'Fiche repassee en brouillon.');
    }

    /** @return string[] */
    private function missingForPublication(Hero $hero): array
    {
        $hero->loadMissing('translations', 'sources');

        $french = $hero->translations->firstWhere('locale', self::PUBLISH_LOCALE);

        return array_values(array_filter([
            blank($french?->name) ? 'nom en francais' : null,
            blank($french?->summary) ? 'resume en francais' : null,
            $hero->sources->isEmpty() ? 'au moins une source' : null,
            $hero->category_id === null ? 'une categorie' : null,
        ]));
    }

    /** @return array<string, array<string, mixed>> */
    private function translationFields(Hero $hero): array
    {
        $fields = ['name', 'nickname', 'birth_place', 'summary', 'biography'];

        return collect(array_keys(config('locales.supported')))
            ->mapWithKeys(function (string $locale) use ($hero, $fields) {
                $translation = $hero->translations->firstWhere('locale', $locale);

                return [
                    $locale => collect($fields)
                        ->mapWithKeys(fn (string $field) => [
                            $field => $translation?->{$field} ?? '',
                        ])
                        ->all(),
                ];
            })
            ->all();
    }

    private function categoryOptions(bool $onlyUsed = false)
    {
        return Category::query()
            ->when($onlyUsed, fn ($query) => $query->whereHas('heroes'))
            ->with('translations')
            ->get()
            ->map(fn (Category $category) => [
                'id' => $category->id,
                'slug' => $category->slug,
                'name' => $category->tr('name'),
            ])
            ->sortBy('name')
            ->values();
    }
}