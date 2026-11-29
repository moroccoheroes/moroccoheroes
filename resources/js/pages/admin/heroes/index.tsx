import { Head, Link, router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { edit, index as adminHeroes } from '@/routes/admin/heroes';

interface Translation {
    locale: string;
    name: string | null;
    summary: string | null;
    biography: string | null;
}

interface CategorySummary {
    slug: string;
    translations: { locale: string; name: string }[];
}

interface HeroRow {
    id: number;
    slug: string;
    status: string;
    birth_year: number | null;
    death_year: number | null;
    is_alive: boolean;
    translations: Translation[];
    category: CategorySummary | null;
}

interface Props {
    heroes: {
        data: HeroRow[];
        total: number;
        current_page: number;
        last_page: number;
    };
    filters: {
        status: string | null;
        category: string | null;
        search: string | null;
    };
    categories: { slug: string; name: string }[];
    counts: Record<string, number>;
}

const STATUSES = ['draft', 'pending_review', 'published', 'archived'] as const;

const STATUS_LABELS: Record<string, string> = {
    draft: 'Brouillons',
    pending_review: 'A relire',
    published: 'Publiees',
    archived: 'Archivees',
};

const LOCALES = ['fr', 'ar', 'zgh', 'en'] as const;

const LOCALE_LABELS: Record<string, string> = {
    fr: 'FR',
    ar: 'AR',
    zgh: 'ⵣ',
    en: 'EN',
};

function nameOf(hero: HeroRow): string {
    const translations = hero.translations ?? [];

    return (
        translations.find((t) => t.locale === 'fr')?.name ??
        translations.find((t) => t.name)?.name ??
        hero.slug
    );
}

function categoryOf(hero: HeroRow): string {
    const translations = hero.category?.translations ?? [];

    return (
        translations.find((t) => t.locale === 'fr')?.name ??
        translations[0]?.name ??
        '—'
    );
}

function years(hero: HeroRow): string {
    if (!hero.birth_year) return '—';

    return hero.is_alive
        ? `${hero.birth_year} –`
        : `${hero.birth_year} – ${hero.death_year ?? '?'}`;
}

export default function HeroesIndex({ heroes, filters, categories, counts }: Props) {
    const [search, setSearch] = useState(filters.search ?? '');
    const isFirstRender = useRef(true);

    /**
     * On attend que la frappe se calme avant d'interroger le serveur :
     * sans ce delai, « Mernissi » enverrait huit requetes.
     */
    useEffect(() => {
        if (isFirstRender.current) {
            isFirstRender.current = false;

            return;
        }

        const timer = setTimeout(() => {
            router.get(
                adminHeroes().url,
                { ...queryFrom(filters), search: search || undefined },
                { preserveState: true, preserveScroll: true, replace: true },
            );
        }, 350);

        return () => clearTimeout(timer);
    }, [search]);

    function applyFilter(key: 'status' | 'category', value: string | null) {
        router.get(
            adminHeroes().url,
            { ...queryFrom(filters), [key]: value || undefined },
            { preserveState: true, preserveScroll: true },
        );
    }

    const hasFilters = Boolean(filters.status || filters.category || filters.search);

    return (
        <>
            <Head title="Fiches" />

            <div className="flex h-full flex-1 flex-col gap-6 p-4">
                <div>
                    <h1 className="text-xl font-semibold">Fiches</h1>
                    <p className="text-sm text-muted-foreground">
                        {heroes.total} figure{heroes.total > 1 ? 's' : ''}
                        {hasFilters ? ' pour ces filtres' : ' au total'}.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <FilterPill
                        active={!filters.status}
                        onClick={() => applyFilter('status', null)}
                    >
                        Toutes
                    </FilterPill>

                    {STATUSES.map((status) => (
                        <FilterPill
                            key={status}
                            active={filters.status === status}
                            onClick={() => applyFilter('status', status)}
                        >
                            {STATUS_LABELS[status]}
                            {counts[status] ? (
                                <span className="ml-1.5 opacity-70">{counts[status]}</span>
                            ) : null}
                        </FilterPill>
                    ))}

                    <div className="ml-auto flex items-center gap-2">
                        <select
                            value={filters.category ?? ''}
                            onChange={(event) =>
                                applyFilter('category', event.target.value || null)
                            }
                            className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
                        >
                            <option value="">Toutes categories</option>
                            {categories.map((category) => (
                                <option key={category.slug} value={category.slug}>
                                    {category.name}
                                </option>
                            ))}
                        </select>

                        <Input
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Chercher un nom…"
                            className="w-56"
                        />
                    </div>
                </div>

                {heroes.data.length === 0 ? (
                    <div className="rounded-xl border border-sidebar-border/70 p-8 text-center text-sm text-muted-foreground dark:border-sidebar-border">
                        {hasFilters
                            ? 'Aucune fiche ne correspond a ces filtres.'
                            : 'Aucune fiche pour le moment.'}
                    </div>
                ) : (
                    <div className="overflow-hidden rounded-xl border border-sidebar-border/70 dark:border-sidebar-border">
                        <table className="w-full text-sm">
                            <thead className="border-b border-sidebar-border/70 bg-muted/40 dark:border-sidebar-border">
                                <tr className="text-left">
                                    <th className="px-4 py-2.5 font-medium">Nom</th>
                                    <th className="px-4 py-2.5 font-medium">Categorie</th>
                                    <th className="px-4 py-2.5 font-medium">Dates</th>
                                    <th className="px-4 py-2.5 font-medium">Statut</th>
                                    <th className="px-4 py-2.5 font-medium">Langues</th>
                                </tr>
                            </thead>

                            <tbody>
                                {heroes.data.map((hero) => (
                                    <tr
                                        key={hero.id}
                                        className="border-b border-sidebar-border/40 last:border-0"
                                    >
                                        <td className="px-4 py-3">
                                            <Link
                                                href={edit(hero.slug).url}
                                                className="font-medium hover:underline"
                                            >
                                                {nameOf(hero)}
                                            </Link>
                                            <div className="text-xs text-muted-foreground">
                                                {hero.slug}
                                            </div>
                                        </td>

                                        <td className="px-4 py-3 text-muted-foreground">
                                            {categoryOf(hero)}
                                        </td>

                                        <td className="px-4 py-3 tabular-nums text-muted-foreground">
                                            {years(hero)}
                                        </td>

                                        <td className="px-4 py-3">
                                            <Badge
                                                variant={
                                                    hero.status === 'published'
                                                        ? 'default'
                                                        : 'secondary'
                                                }
                                            >
                                                {hero.status}
                                            </Badge>
                                        </td>

                                        <td className="px-4 py-3">
                                            <LanguageDots hero={hero} />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {heroes.last_page > 1 && (
                    <Pagination
                        current={heroes.current_page}
                        last={heroes.last_page}
                        filters={filters}
                    />
                )}
            </div>
        </>
    );
}

/** Les filtres actifs, pour les reporter d'une requete a l'autre. */
function queryFrom(filters: Props['filters']) {
    return {
        status: filters.status || undefined,
        category: filters.category || undefined,
        search: filters.search || undefined,
    };
}

function FilterPill({
    active,
    onClick,
    children,
}: {
    active: boolean;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={[
                'rounded-lg px-3 py-1.5 text-sm transition-colors',
                active
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/70',
            ].join(' ')}
        >
            {children}
        </button>
    );
}

function Pagination({
    current,
    last,
    filters,
}: {
    current: number;
    last: number;
    filters: Props['filters'];
}) {
    const query = queryFrom(filters);

    function pageUrl(page: number): string {
        const params = new URLSearchParams();

        Object.entries({ ...query, page }).forEach(([key, value]) => {
            if (value) params.set(key, String(value));
        });

        return `${adminHeroes().url}?${params.toString()}`;
    }

    return (
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
            {current > 1 && (
                <Link href={pageUrl(current - 1)} preserveScroll className="hover:text-foreground">
                    Precedent
                </Link>
            )}

            <span>
                Page {current} sur {last}
            </span>

            {current < last && (
                <Link href={pageUrl(current + 1)} preserveScroll className="hover:text-foreground">
                    Suivant
                </Link>
            )}
        </div>
    );
}

/**
 * Ce qui manque, d'un coup d'oeil.
 *
 * Une langue compte comme presente si elle a un nom et un resume ; la
 * biographie est signalee a part, car c'est le champ qui echoue le plus
 * souvent a l'extraction et celui qu'on reprend a la main.
 */
function LanguageDots({ hero }: { hero: HeroRow }) {
    const translations = hero.translations ?? [];

    return (
        <div className="flex gap-1.5">
            {LOCALES.map((locale) => {
                const translation = translations.find((t) => t.locale === locale);
                const hasText = Boolean(translation?.name && translation?.summary);
                const hasBio = Boolean(translation?.biography);

                return (
                    <span
                        key={locale}
                        title={
                            hasText
                                ? hasBio
                                    ? 'Nom, resume et biographie'
                                    : 'Nom et resume, sans biographie'
                                : 'Absente'
                        }
                        className={[
                            'rounded px-1.5 py-0.5 text-xs font-medium',
                            hasText
                                ? hasBio
                                    ? 'bg-primary/15 text-primary'
                                    : 'bg-muted text-foreground'
                                : 'bg-transparent text-muted-foreground/40',
                        ].join(' ')}
                    >
                        {LOCALE_LABELS[locale]}
                    </span>
                );
            })}
        </div>
    );
}

HeroesIndex.layout = {
    breadcrumbs: [{ title: 'Fiches', href: adminHeroes() }],
};