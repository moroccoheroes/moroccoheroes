<?php

namespace App\Concerns;

use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Gere les modeles dont le texte vit dans une table `xxx_translations`.
 *
 *   $hero->tr('name')              -> langue courante, sinon fallback
 *   $hero->tr('name', 'ar')        -> force l'arabe
 *   Hero::withTranslation()->get() -> evite le N+1
 *
 * Le fallback se fait CHAMP par CHAMP : si la fiche amazighe existe mais
 * que sa biographie est vide, on retombe sur la biographie francaise
 * plutot que de renvoyer du vide.
 */
trait HasTranslations
{
    public function translations(): HasMany
    {
        return $this->hasMany($this->translationModel(), $this->translationForeignKey());
    }

    public function scopeWithTranslation($query, ?string $locale = null)
    {
        return $query->with('translations');
    }

    public function tr(string $field, ?string $locale = null): ?string
    {
        $locale = $locale ?: app()->getLocale();
        $fallback = config('app.fallback_locale', 'fr');

        foreach (array_unique([$locale, $fallback]) as $try) {
            $value = $this->translations->firstWhere('locale', $try)?->{$field};

            if (filled($value)) {
                return $value;
            }
        }

        return $this->translations->pluck($field)->filter()->first();
    }

    /**
     * Ecrit les traductions fournies, une langue a la fois.
     *
     * Une langue dont tous les champs sont vides n'est pas enregistree, et
     * sa ligne est supprimee si elle existait. Sans cela, tr() trouverait
     * cette ligne vide, lirait null et renverrait null sans jamais essayer
     * le francais : le fallback serait silencieusement casse.
     *
     * Le cas se presente des deux cotes : le modele renvoie toujours zgh
     * entierement nul, et un relecteur peut vider une langue a la main.
     *
     * @param  array<string, array<string, mixed>>  $translations  indexe par locale
     */
    public function syncTranslations(array $translations): void
    {
        foreach ($translations as $locale => $fields) {
            $fields = array_filter($fields, fn ($value) => filled($value));

            if ($fields === []) {
                $this->translations()->where('locale', $locale)->delete();

                continue;
            }

            $this->translations()->updateOrCreate(['locale' => $locale], $fields);
        }

        // La relation en memoire date d'avant l'ecriture.
        $this->unsetRelation('translations');
    }

    protected function translationModel(): string
    {
        return static::class.'Translation';
    }

    protected function translationForeignKey(): string
    {
        return str(class_basename(static::class))->snake()->toString().'_id';
    }
}