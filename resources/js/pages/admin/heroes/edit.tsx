import { Head, Link, router, useForm } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    edit,
    index as adminHeroes,
    publish,
    research,
    unpublish,
    update,
} from '@/routes/admin/heroes';

interface LocaleConfig {
    name: string;
    native: string;
    dir: 'ltr' | 'rtl';
    script: string;
}

interface TranslationFields {
    name: string;
    nickname: string;
    birth_place: string;
    summary: string;
    biography: string;
}

interface Props {
    hero: {
        id: number;
        slug: string;
        status: string;
        category_id: number | null;
        gender: string | null;
        birth_year: number | null;
        death_year: number | null;
        is_alive: boolean;
        published_at: string | null;
        updated_at: string | null;
        translations: Record<string, TranslationFields>;
        achievements: { year: number | null; type: string; title: string | null }[];
        sources: { url: string; title: string | null; is_verified: boolean }[];
    };
    categories: { id: number; slug: string; name: string }[];
    locales: Record<string, LocaleConfig>;
    missing: string[];
}

/** Intervalle entre deux coups d'oeil pendant qu'un job tourne. */
const POLL_MS = 5000;

export default function HeroEdit({ hero, categories, locales, missing }: Props) {
    const [locale, setLocale] = useState('fr');

    const form = useForm({
        category_id: hero.category_id,
        gender: hero.gender,
        birth_year: hero.birth_year,
        death_year: hero.death_year,
        is_alive: hero.is_alive,
        translations: hero.translations,
    });

    const current = form.data.translations[locale];
    const direction = locales[locale]?.dir ?? 'ltr';

    function setField(field: keyof TranslationFields, value: string) {
        form.setData('translations', {
            ...form.data.translations,
            [locale]: { ...current, [field]: value },
        });
    }

    function save() {
        form.patch(update(hero.slug).url, { preserveScroll: true });
    }

    const canPublish = missing.length === 0;

    return (
        <>
            <Head title={current?.name || hero.slug} />

            <div className="flex h-full flex-1 flex-col gap-6 p-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h1 className="text-xl font-semibold">
                            {hero.translations.fr?.name || hero.slug}
                        </h1>
                        <p className="flex items-center gap-2 text-sm text-muted-foreground">
                            {hero.slug}
                            <Badge variant={hero.status === 'published' ? 'default' : 'secondary'}>
                                {hero.status}
                            </Badge>
                        </p>
                    </div>

                    <div className="flex items-center gap-2">
                        <Link
                            href={adminHeroes().url}
                            className="text-sm text-muted-foreground hover:text-foreground"
                        >
                            Retour
                        </Link>

                        {hero.status === 'published' ? (
                            <Button
                                variant="secondary"
                                onClick={() => router.post(unpublish(hero.slug).url, {}, { preserveScroll: true })}
                            >
                                Repasser en brouillon
                            </Button>
                        ) : (
                            <Button
                                disabled={!canPublish}
                                title={canPublish ? undefined : `Il manque : ${missing.join(', ')}`}
                                onClick={() => router.post(publish(hero.slug).url, {}, { preserveScroll: true })}
                            >
                                Publier
                            </Button>
                        )}

                        <Button onClick={save} disabled={form.processing}>
                            {form.processing ? 'Enregistrement…' : 'Enregistrer'}
                        </Button>
                    </div>
                </div>

                <ResearchPanel hero={hero} />

                {missing.length > 0 && hero.status !== 'published' && (
                    <div className="rounded-xl border border-sidebar-border/70 bg-muted/30 px-4 py-3 text-sm dark:border-sidebar-border">
                        Avant publication, il manque : {missing.join(', ')}.
                    </div>
                )}

                <section className="rounded-xl border border-sidebar-border/70 p-4 dark:border-sidebar-border">
                    <h2 className="mb-3 text-sm font-medium">Donnees communes</h2>

                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Field label="Categorie" error={form.errors.category_id}>
                            <select
                                value={form.data.category_id ?? ''}
                                onChange={(event) =>
                                    form.setData(
                                        'category_id',
                                        event.target.value ? Number(event.target.value) : null,
                                    )
                                }
                                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                            >
                                <option value="">—</option>
                                {categories.map((category) => (
                                    <option key={category.id} value={category.id}>
                                        {category.name}
                                    </option>
                                ))}
                            </select>
                        </Field>

                        <Field label="Naissance" error={form.errors.birth_year}>
                            <Input
                                type="number"
                                value={form.data.birth_year ?? ''}
                                onChange={(event) =>
                                    form.setData(
                                        'birth_year',
                                        event.target.value ? Number(event.target.value) : null,
                                    )
                                }
                            />
                        </Field>

                        <Field label="Deces" error={form.errors.death_year}>
                            <Input
                                type="number"
                                value={form.data.death_year ?? ''}
                                disabled={form.data.is_alive}
                                onChange={(event) =>
                                    form.setData(
                                        'death_year',
                                        event.target.value ? Number(event.target.value) : null,
                                    )
                                }
                            />
                        </Field>

                        <Field label="Statut vital" error={form.errors.is_alive}>
                            <label className="flex h-9 items-center gap-2 text-sm">
                                <input
                                    type="checkbox"
                                    checked={form.data.is_alive}
                                    onChange={(event) => {
                                        form.setData('is_alive', event.target.checked);

                                        if (event.target.checked) {
                                            form.setData('death_year', null);
                                        }
                                    }}
                                />
                                En vie
                            </label>
                        </Field>
                    </div>
                </section>

                <section className="rounded-xl border border-sidebar-border/70 dark:border-sidebar-border">
                    <div className="flex flex-wrap gap-1 border-b border-sidebar-border/70 p-2 dark:border-sidebar-border">
                        {Object.entries(locales).map(([code, config]) => (
                            <button
                                key={code}
                                type="button"
                                onClick={() => setLocale(code)}
                                className={[
                                    'rounded-lg px-3 py-1.5 text-sm transition-colors',
                                    locale === code
                                        ? 'bg-primary text-primary-foreground'
                                        : 'text-muted-foreground hover:bg-muted',
                                ].join(' ')}
                            >
                                {config.native}
                                {!form.data.translations[code]?.name && (
                                    <span className="ml-1.5 opacity-50">·</span>
                                )}
                            </button>
                        ))}
                    </div>

                    <div className="flex flex-col gap-4 p-4" dir={direction}>
                        <div className="grid gap-4 sm:grid-cols-3">
                            <Field label="Nom">
                                <Input
                                    dir={direction}
                                    value={current?.name ?? ''}
                                    onChange={(event) => setField('name', event.target.value)}
                                />
                            </Field>

                            <Field label="Surnom">
                                <Input
                                    dir={direction}
                                    value={current?.nickname ?? ''}
                                    onChange={(event) => setField('nickname', event.target.value)}
                                />
                            </Field>

                            <Field label="Lieu de naissance">
                                <Input
                                    dir={direction}
                                    value={current?.birth_place ?? ''}
                                    onChange={(event) => setField('birth_place', event.target.value)}
                                />
                            </Field>
                        </div>

                        <Field label="Resume" hint="Deux ou trois phrases, affichees dans les listes.">
                            <textarea
                                dir={direction}
                                rows={3}
                                value={current?.summary ?? ''}
                                onChange={(event) => setField('summary', event.target.value)}
                                className="w-full rounded-lg border border-input bg-background p-3 text-sm"
                            />
                        </Field>

                        <Field label="Biographie">
                            <textarea
                                dir={direction}
                                rows={16}
                                value={current?.biography ?? ''}
                                onChange={(event) => setField('biography', event.target.value)}
                                className="w-full rounded-lg border border-input bg-background p-3 text-sm leading-relaxed"
                            />
                        </Field>
                    </div>
                </section>

                <div className="grid gap-4 lg:grid-cols-2">
                    <section className="rounded-xl border border-sidebar-border/70 p-4 dark:border-sidebar-border">
                        <h2 className="mb-3 text-sm font-medium">
                            Palmares
                            <span className="ml-2 font-normal text-muted-foreground">
                                lecture seule
                            </span>
                        </h2>

                        {hero.achievements.length === 0 ? (
                            <p className="text-sm text-muted-foreground">Aucun.</p>
                        ) : (
                            <ul className="flex flex-col gap-2 text-sm">
                                {hero.achievements.map((achievement, index) => (
                                    <li key={index} className="flex gap-3">
                                        <span className="w-12 shrink-0 tabular-nums text-muted-foreground">
                                            {achievement.year ?? '—'}
                                        </span>
                                        <span>{achievement.title}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <section className="rounded-xl border border-sidebar-border/70 p-4 dark:border-sidebar-border">
                        <h2 className="mb-3 text-sm font-medium">Sources</h2>

                        {hero.sources.length === 0 ? (
                            <p className="text-sm text-muted-foreground">Aucune.</p>
                        ) : (
                            <ul className="flex flex-col gap-2 text-sm">
                                {hero.sources.map((source) => (
                                    <li key={source.url} className="flex items-center gap-2">
                                        <a
                                            href={source.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="truncate hover:underline"
                                        >
                                            {source.title ?? source.url}
                                        </a>
                                        {source.is_verified && (
                                            <Badge variant="secondary">verifiee</Badge>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            </div>
        </>
    );
}

/**
 * Relancer la recherche depuis la fiche.
 *
 * Le job tourne en file d'attente : la reponse HTTP revient tout de
 * suite, la fiche est reecrite une ou deux minutes plus tard. Le panneau
 * surveille donc hero.updated_at jusqu'a ce qu'il bouge.
 *
 * Deux rechargements differents, et la distinction compte :
 *
 *   - pendant l'attente, un rechargement partiel (only: ['hero']) qui
 *     laisse intactes les modifications en cours dans le formulaire ;
 *   - une fois le job passe, une vraie visite avec preserveState: false,
 *     pour que useForm reparte des nouvelles valeurs. Un rechargement
 *     partiel aurait mis a jour les props sans toucher au formulaire :
 *     la biographie serait en base et les champs resteraient vides.
 */
function ResearchPanel({ hero }: { hero: Props['hero'] }) {
    const [open, setOpen] = useState(false);
    const [context, setContext] = useState('');

    // La date relevee au lancement. Tant que hero.updated_at lui est
    // egal, le job n'a pas encore ecrit.
    const [startedAt, setStartedAt] = useState<string | null>(null);

    const running = startedAt !== null;

    useEffect(() => {
        if (startedAt === null) {
            return;
        }

        if (hero.updated_at !== startedAt) {
            setStartedAt(null);

            // Remontage complet : le formulaire doit repartir de zero.
            router.get(edit(hero.slug).url, {}, {
                preserveState: false,
                preserveScroll: true,
            });

            return;
        }

        const timer = setTimeout(() => {
            router.reload({ only: ['hero', 'missing'] });
        }, POLL_MS);

        return () => clearTimeout(timer);
    }, [startedAt, hero.updated_at, hero.slug]);

    function launch() {
        router.post(
            research(hero.slug).url,
            { context: context || undefined },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setStartedAt(hero.updated_at);
                    setOpen(false);
                    setContext('');
                },
            },
        );
    }

    if (running) {
        return (
            <div className="flex items-center gap-3 rounded-xl border border-sidebar-border/70 bg-muted/30 px-4 py-3 text-sm dark:border-sidebar-border">
                <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-primary" />
                <span>
                    Recherche en cours. La page s'actualise d'elle-meme des que la fiche
                    est reecrite — une ou deux minutes.
                </span>
                <button
                    type="button"
                    onClick={() => setStartedAt(null)}
                    className="ml-auto shrink-0 text-muted-foreground hover:text-foreground"
                >
                    Arreter d'attendre
                </button>
            </div>
        );
    }

    return (
        <div className="rounded-xl border border-sidebar-border/70 px-4 py-3 dark:border-sidebar-border">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm">
                    <p className="font-medium">Recherche documentaire</p>
                    <p className="text-muted-foreground">
                        Rejoue l'extraction et reecrit resume, biographie, palmares et
                        sources.
                        {hero.status === 'published' && (
                            <span className="text-foreground">
                                {' '}
                                La fiche repassera en brouillon et devra etre republiee.
                            </span>
                        )}
                    </p>
                </div>

                {open ? (
                    <div className="flex items-center gap-2">
                        <Input
                            autoFocus
                            value={context}
                            onChange={(event) => setContext(event.target.value)}
                            onKeyDown={(event) => event.key === 'Enter' && launch()}
                            placeholder="Indice : athlete, ecrivain…"
                            className="w-56"
                        />
                        <Button onClick={launch}>Lancer</Button>
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="text-sm text-muted-foreground hover:text-foreground"
                        >
                            Annuler
                        </button>
                    </div>
                ) : (
                    <Button variant="secondary" onClick={() => setOpen(true)}>
                        Relancer la recherche
                    </Button>
                )}
            </div>
        </div>
    );
}

function Field({
    label,
    hint,
    error,
    children,
}: {
    label: string;
    hint?: string;
    error?: string;
    children: React.ReactNode;
}) {
    return (
        <div className="flex flex-col gap-1.5">
            <label className="text-xs text-muted-foreground">{label}</label>
            {children}
            {hint && !error && <p className="text-xs text-muted-foreground/70">{hint}</p>}
            {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
    );
}

HeroEdit.layout = {
    breadcrumbs: [{ title: 'Fiches', href: adminHeroes() }],
};