<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Validation du formulaire de relecture.
 *
 * Tous les champs de texte sont nullables : une fiche en cours de
 * relecture est forcement incomplete, et refuser d'enregistrer un
 * travail a moitie fait ferait perdre ce qui a deja ete corrige.
 * Les garde-fous qui comptent se trouvent a la publication.
 */
class UpdateHeroRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'category_id' => ['nullable', 'integer', 'exists:categories,id'],
            'gender' => ['nullable', Rule::in(['male', 'female', 'other'])],

            'birth_year' => ['nullable', 'integer', 'min:1', 'max:'.date('Y')],
            'death_year' => ['nullable', 'integer', 'min:1', 'max:'.date('Y')],
            'is_alive' => ['required', 'boolean'],

            'translations' => ['required', 'array', $this->knownLocalesOnly()],
            'translations.*' => ['array'],
            'translations.*.name' => ['nullable', 'string', 'max:255'],
            'translations.*.nickname' => ['nullable', 'string', 'max:255'],
            'translations.*.birth_place' => ['nullable', 'string', 'max:255'],
            'translations.*.summary' => ['nullable', 'string', 'max:2000'],
            'translations.*.biography' => ['nullable', 'string', 'max:50000'],
        ];
    }

    /**
     * Une langue hors de la liste configuree creerait une ligne que le
     * selecteur de langue n'afficherait jamais : invisible, mais bien la.
     */
    private function knownLocalesOnly(): callable
    {
        $locales = array_keys(config('locales.supported'));

        return function (string $attribute, mixed $value, callable $fail) use ($locales) {
            $unknown = array_diff(array_keys((array) $value), $locales);

            if ($unknown !== []) {
                $fail('Langue inconnue : '.implode(', ', $unknown));
            }
        };
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator) {
            $birth = $this->integer('birth_year');
            $death = $this->integer('death_year');

            if ($birth && $death && $death < $birth) {
                $validator->errors()->add('death_year', 'Le deces precede la naissance.');
            }

            if ($death && $this->boolean('is_alive')) {
                $validator->errors()->add('is_alive', 'Une annee de deces est renseignee.');
            }
        });
    }
}