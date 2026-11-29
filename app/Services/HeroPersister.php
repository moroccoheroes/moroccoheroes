<?php

namespace App\Services;

use App\Models\Category;
use App\Models\Hero;
use Illuminate\Support\Facades\DB;

/**
 * Enregistre une fiche extraite, toujours en brouillon.
 *
 * Rien de ce qui vient de l'extraction automatique n'est publie
 * directement : la fiche attend une relecture humaine.
 */
class HeroPersister
{
    public function save(array $data): Hero
    {
        return DB::transaction(function () use ($data) {
            $hero = Hero::updateOrCreate(
                ['slug' => $data['slug']],
                [
                    'category_id' => $this->categoryId($data['category'] ?? null),
                    'gender' => $data['gender'] ?? null,
                    'birth_date' => $data['birth_date'] ?? null,
                    'birth_year' => $data['birth_year'] ?? null,
                    'death_year' => $data['death_year'] ?? null,
                    'is_alive' => $data['is_alive'] ?? true,
                    'status' => 'draft',
                    'ai_chat_enabled' => false,
                ],
            );

            // La regle sur les langues vides vit dans le modele : le
            // formulaire d'administration ecrit par le meme chemin.
            $hero->syncTranslations($data['translations'] ?? []);

            $this->saveAchievements($hero, $data['achievements'] ?? []);
            $this->saveSources($hero, $data['sources'] ?? []);

            return $hero->load('translations', 'achievements', 'sources');
        });
    }

    private function categoryId(?string $slug): ?int
    {
        return $slug ? Category::where('slug', $slug)->value('id') : null;
    }

    private function saveAchievements(Hero $hero, array $achievements): void
    {
        $hero->achievements()->delete();

        foreach ($achievements as $index => $achievement) {
            if (blank($achievement['title'] ?? null)) {
                continue;
            }

            $hero->achievements()->create([
                'year' => $achievement['year'] ?? null,
                'type' => $achievement['type'] ?? 'other',
                'title' => $achievement['title'],
                'sort_order' => $index,
            ]);
        }
    }

    /**
     * Suppression selective, et non remise a zero : une source deja
     * validee par un moderateur doit conserver son statut quand la
     * recherche est relancee.
     */
    private function saveSources(Hero $hero, array $urls): void
    {
        $hero->sources()->whereNotIn('url', $urls)->delete();

        foreach ($urls as $url) {
            $hero->sources()->updateOrCreate(
                ['url' => $url],
                [
                    'title' => parse_url($url, PHP_URL_HOST),
                    'is_verified' => false,
                ],
            );
        }
    }
}