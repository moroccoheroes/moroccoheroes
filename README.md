# MoroccoHeroes

Moteur de recherche sur les figures marocaines — sport, culture, histoire, savoir.
Projet de stage · Ministère de la Culture et des Sports.

**Stack :** Laravel 13 · Inertia · React · Tailwind · SQLite · Laravel AI SDK
**Langues :** Français · العربية · ⵜⴰⵎⴰⵣⵉⵖⵜ · English

---

## 1. Principe

L'utilisateur cherche **dans la base locale**. Il ne voit que des fiches relues
et publiées, servies en quatre langues.

Quand une recherche ne trouve rien, aucun service externe n'est appelé : la
demande est enregistrée et remonte à l'administrateur, qui lance la recherche
documentaire, relit la fiche produite, puis la publie. La demande sort alors de
la file d'elle-même.

```
Visiteur                              Administrateur
   │                                        │
Recherche sans résultat                /admin/requests
   │                                        │   la file, triée par demande
HeroNotFound (événement)                    │
   │                                   « Lancer »  →  ExtractHeroFromWeb (job)
RecordSearchRequest (listener)              │   recherche, extraction, brouillon
   │                                        │
   │                                   /admin/heroes/{slug}/edit
   │                                        │   relecture, puis « Publier »
   │                                        │
   └──────▶  search_requests  ◀─────────────┘
             normalize() regroupe        resolveFor()
             hits_count +1               statut resolved + hero_id
```

Les deux côtés ne s'appellent jamais directement : la table est leur seul point
de contact. Le front public se contentera de signaler l'échec, l'écran
d'administration de lire la file.

Aucun contenu généré automatiquement n'est visible sans validation humaine.

---

## 2. Installation

Prérequis : PHP 8.4 (via [Laravel Herd](https://herd.laravel.com)), Node 20+, Composer.

```bash
git clone https://github.com/<ORGANISATION>/moroccoheroes.git
cd moroccoheroes

composer install
npm install

cp .env.example .env
php artisan key:generate

touch database/database.sqlite
php artisan migrate --seed

herd link
php artisan dev
```

Le site est servi sur `http://moroccoheroes.test`.

> `php artisan dev` lance ensemble le serveur, **le worker de file d'attente**
> et Vite. Sans le worker, les recherches lancées depuis l'interface restent en
> attente indéfiniment : le travail est déposé mais personne ne le prend.

> `herd link` agit sur le dossier courant ; l'argument optionnel change le
> sous-domaine, pas le chemin.

### Configuration

```env
DB_CONNECTION=sqlite
QUEUE_CONNECTION=database

APP_LOCALE=fr
APP_FALLBACK_LOCALE=fr

TAVILY_API_KEY=
GROQ_API_KEY=
AI_PROVIDER=groq
GROQ_MODEL=openai/gpt-oss-120b
```

Les deux services ont un palier gratuit suffisant pour le développement.

Le fournisseur de modèle passe par le **Laravel AI SDK** et se change dans la
configuration, sans toucher au code applicatif. Ce choix vient d'un incident
réel : un premier fournisseur a coupé l'accès en cours de développement et tout
l'appel avait dû être réécrit.

---

## 3. L'espace d'administration

Trois écrans, tous sous `auth` et préfixés `/admin`.

| Route | Écran |
|---|---|
| `/admin/requests` | la file des demandes, par statut |
| `/admin/heroes` | la liste des fiches, filtrable |
| `/admin/heroes/{slug}/edit` | la relecture, une langue par onglet |

### Les demandes

Les lignes sont triées par nombre de demandes : l'administrateur voit d'abord ce
que le public cherche le plus. Le bouton « Lancer » ouvre un champ de contexte —
`athlète`, `écrivain`, `résistante` — qui est ajouté à la requête web. Un
contexte précis change nettement la qualité des sources trouvées.

Une recherche demande environ une minute, bien plus qu'une requête HTTP ne peut
attendre. Le travail part donc en file d'attente et la main est rendue aussitôt.
L'écran interroge le serveur toutes les cinq secondes **tant qu'une ligne est en
cours**, et cesse de lui-même ensuite : il n'y a rien à désactiver à la main.

### La liste des fiches

Filtres par statut, par catégorie et par nom. La recherche porte sur la table
des traductions, pas sur la table des fiches : taper un nom arabe doit trouver
la fiche autant qu'un nom français. La frappe est amortie de 350 ms, sinon
« Mernissi » enverrait huit requêtes.

Chaque ligne porte quatre indicateurs — FR · AR · ZGH · EN. Une langue compte
comme présente si elle a un nom **et** un résumé ; la biographie est signalée à
part, car c'est le champ qui échoue le plus souvent à l'extraction et celui
qu'on reprend à la main.

### La relecture

Un onglet par langue, avec `dir="rtl"` sur l'arabe. Palmarès et sources sont en
lecture seule : ce sont des tables liées, et les modifier depuis ce formulaire
demanderait une gestion de lignes dont la relecture n'a pas besoin aujourd'hui.

Un bouton **« Relancer la recherche »** rejoue le pipeline sur la fiche, sans
terminal. L'écran surveille `updated_at` et se recharge de lui-même quand le
travail a écrit.

### Ce qui bloque la publication

```php
private function missingForPublication(Hero $hero): array
{
    return array_values(array_filter([
        blank($french?->name)       ? 'nom en francais'    : null,
        blank($french?->summary)    ? 'resume en francais' : null,
        $hero->sources->isEmpty()   ? 'au moins une source': null,
        $hero->category_id === null ? 'une categorie'      : null,
    ]));
}
```

Ces conditions sont vérifiées **à la publication, pas à l'enregistrement**. Un
relecteur doit pouvoir sauvegarder une fiche à moitié corrigée et y revenir le
lendemain ; s'il fallait une fiche complète pour enregistrer, il perdrait son
travail ou saisirait n'importe quoi pour passer la validation. Les exigences
portent donc sur le seul moment où elles engagent quelque chose : la mise en
ligne.

Le bouton « Publier » est désactivé tant qu'il manque quelque chose, et dit quoi
au survol.

---

## 4. Le travail en file d'attente

```php
class ExtractHeroFromWeb implements ShouldQueue
{
    public int $timeout = 300;
    public int $tries   = 2;
    public int $backoff = 120;
}
```

Le job enveloppe `HeroResearchService`, qui est le même code que celui appelé par
`hero:search`. Le service ignore qui l'appelle : il signale son avancement par un
`$report`, que la commande transforme en lignes de terminal et que le job
ignore. Séparer le travail de son compte rendu évite d'avoir deux copies du
pipeline qui divergeront à la première correction.

Quand le job échoue définitivement, `failed()` remet la demande en `pending` et
écrit la raison dans `review_note`. L'administrateur voit donc l'échec et son
motif à l'endroit même où il relancera.

> **Une fiche publiée qu'on relance repasse en brouillon.** `HeroPersister` écrit
> `status = 'draft'` en dur, à chaque écriture. Ce n'est pas un défaut : du texte
> produit par un modèle ne retourne jamais en ligne sans qu'un humain l'ait relu.
> L'écran prévient avant le clic.

---

## 5. Le moteur d'extraction

```bash
php artisan hero:search "Nezha Bidouane" --context="athlete 400m haies" [--force]
```

| # | Étape | Rôle |
|---|---|---|
| 0 | Fiche existante ? | s'arrête, sauf `--force` |
| 1 | `WebSearchService` | recherche web, deux passages, tri par pertinence |
| 2 | Filtre — pages vides | réseaux sociaux, banques d'images, forums |
| 3 | `ContentCleaner` | 110 000 → 6 000 caractères |
| 4 | Filtre — après nettoyage | ce qui reste réellement exploitable |
| 5 | `HeroExtractor` | fiche structurée, schéma strict |
| 6 | `BiographyWriter` | biographie longue, trois langues |
| 7 | Filtre — sources citées | seulement celles transmises au modèle |
| 8 | `HeroPersister` | quatre tables, transaction, `status = draft` |
| 9 | `resolveFor()` | ferme la demande correspondante |

### Ne pas faire confiance au moteur de recherche

Restreindre la recherche aux domaines de référence paraissait suffisant. Ce ne
l'est pas : quand la figure ne s'y trouve pas sous cette orthographe exacte, le
moteur ne renvoie pas moins de résultats, il en renvoie de hors sujet. Une
recherche sur une sociologue a ainsi ramené la page d'accueil de Britannica et
deux articles sur les Jeux Olympiques, et la fiche produite était vide.

Les deux passages — domaines de référence puis web ouvert — sont donc
systématiques, et leurs résultats passent par un contrôle de pertinence : une
page doit nommer la personne pour être retenue, et plus elle la nomme, mieux
elle est classée.

### Trois filtres, trois problèmes distincts

Le premier travaille sur le HTML brut : certains sites bloquent les robots et
renvoient zéro caractère. Le deuxième mesure ce qui subsiste **après**
nettoyage : une page de fédération pesait 16 000 caractères et n'était faite que
d'images encodées. Le troisième restreint les sources citées à celles réellement
transmises — sur un site institutionnel, « d'où vient cette information » n'est
pas un détail.

### Deux agents plutôt qu'un

Demander en une seule réponse quatre langues, un palmarès, des sources **et**
une biographie de plusieurs paragraphes conduit le modèle à sacrifier le champ
le plus coûteux : la biographie ressortait systématiquement `null`, quel que
soit le modèle et quelles que soient les instructions.

Séparer en deux appels donne à chacun une tâche et une seule. Le second reçoit
un contexte plus court et réessaie avec une attente croissante en cas de
limitation de débit. Si la biographie échoue malgré tout, le pipeline avertit et
continue : une fiche sans biographie reste exploitable.

### Le contexte est réparti, pas tronqué d'un bloc

Le plafond de contexte a été abaissé de 18 000 à 12 000 caractères après une
série d'échecs : à la limite haute, le modèle renvoyait du JSON invalide plutôt
qu'un refus franc. Tronquer l'ensemble laissait aussi une dernière source coupée
en plein milieu, et un texte interrompu ajouté à un schéma strict suffit à faire
déraper la génération. Chaque source reçoit donc sa part du plafond et se
termine proprement.

---

## 6. La file des demandes

```bash
php artisan hero:requests [--status=pending] [--limit=15]
```

La commande reste utile en déploiement ou pour un diagnostic rapide ; l'écran
`/admin/requests` lit la même file, par les mêmes scopes du modèle.

### Un événement, pas un appel direct

Le code qui constate l'échec se contente de le signaler :

```php
HeroNotFound::dispatch($query, auth()->id());
```

Il ignore ce qui en sera fait. Aujourd'hui un listener enregistre la demande ;
en ajouter un second — prévenir un modérateur, alimenter des statistiques — ne
demandera pas de toucher au code qui déclenche la recherche.

Ce listener reste synchrone : deux requêtes courtes ne justifient pas une file
d'attente et un worker à surveiller. Un listener plus lourd, comme un envoi de
courriel, implémenterait `ShouldQueue`.

### Une ligne par demande, pas par recherche

`SearchRequest::normalize()` ramène les variantes à une clé unique : minuscules,
espaces normalisés, signes diacritiques retirés. « Said Aouita », « said aouita »
et « SAÏD AOUITA » comptent pour une seule ligne, dont le compteur donne à
l'administrateur son ordre de travail.

La normalisation ne translittère pas. `Str::ascii()` aurait transformé « Saïd »
en « Said », mais aurait vidé tout texte arabe — et avec une contrainte d'unicité
sur la colonne, **toutes les requêtes arabes se seraient confondues en une seule
ligne**. La décomposition Unicode suivie du retrait des marques non espaçantes
retire les accents latins et les harakat arabes sans toucher aux lettres.

La même normalisation sert au rapprochement : l'administrateur peut lancer la
recherche avec une casse différente de ce qu'avait tapé le visiteur, les deux
retombent sur la même clé et la demande se ferme.

Restent à traiter les variantes proprement arabes — hamza, ta marbouta — qui
demandent des règles dédiées et attendent la recherche sémantique.

---

## 7. Le multilingue

Le texte vit dans des tables dédiées (`hero_translations`,
`category_translations`), une ligne par langue. Une colonne JSON aurait été plus
rapide à écrire mais interdit de trier ou d'indexer par langue, et chaque langue
ajoutée deviendrait une migration.

Le trait `app/Concerns/HasTranslations.php` fournit `tr('champ')` avec un
**fallback champ par champ** : si la fiche amazighe existe mais que sa
biographie est vide, la biographie française s'affiche plutôt qu'un blanc.

`syncTranslations()` vit dans le même trait, et c'est par là qu'écrivent **à la
fois** le pipeline et le formulaire de relecture. Une ligne de traduction
entièrement vide n'est jamais écrite : elle serait pire que pas de ligne du
tout, car le fallback la trouverait, y lirait `null` et renverrait `null` sans
jamais essayer le français. Le repli par champ ne fonctionne que si l'absence
est une vraie absence.

Le tamazight s'écrit en tifinagh (`zgh`), de gauche à droite, police
*Noto Sans Tifinagh*. L'extraction laisse ces champs vides : la transcription
des noms propres en tifinagh n'a pas de norme stable et ne doit pas être devinée
par un modèle. Elle est saisie à la main après validation.

---

## 8. Schéma de données

| Table | Rôle |
|---|---|
| `categories` + `category_translations` | arbre à 2 niveaux (Sport → Football) |
| `heroes` | données non traduisibles : dates, statut, compteurs |
| `hero_translations` | tout le texte, une ligne par langue |
| `achievements` | palmarès (titres, records, œuvres) |
| `timeline_events` | frise chronologique |
| `media` / `sources` | images et références, avec licence et fiabilité |
| `tags` + `hero_tag` | étiquettes transversales |
| `hero_relations` | mentor, rival, coéquipier, famille |
| `search_requests` | recherches sans résultat, regroupées et comptées |
| `hero_submissions` | fiches en attente de modération |
| `hero_chunks` | fragments indexés pour la recherche sémantique |
| `chat_sessions` / `chat_messages` | conversations avec l'agent, avec citations |
| `favorites` | héros mis de côté par un utilisateur |

### Idempotence

Le pipeline peut être relancé sur une fiche existante pour l'enrichir. Chaque
méthode d'enregistrement gère la reprise à sa manière : `updateOrCreate` sur la
locale pour les traductions, suppression puis recréation pour le palmarès,
suppression **sélective** pour les sources — afin qu'une source déjà validée par
un modérateur conserve son statut.

La relance depuis l'interface transmet le **nom français**, pas l'identifiant :
le pipeline enregistre par `updateOrCreate` sur un identifiant que le modèle
déduit du nom, et le même nom redonne le même identifiant. Transmettre autre
chose ouvrirait la porte à une seconde fiche pour la même personne.

---

## 9. Garde-fous

`status = 'draft'` est écrit en dur, pas lu depuis la réponse du modèle. Chaque
fiche cite ses sources, avec `is_verified = false` tant qu'un humain ne les a pas
contrôlées.

Les instructions imposent de ne rien inventer et de mettre `null` en cas de
doute. Cette règle tient : sur une recherche dont les sources ne contenaient
aucune information biographique, le modèle a renvoyé un palmarès vide plutôt que
de le combler.

Les routes d'administration vivent **dans** un groupe `auth` préfixé `/admin`.
Écrire une route après la fermeture du groupe la rend accessible sans préfixe,
sans nom — et sans authentification. C'est arrivé sur quatre routes, et aucune
page cassée ne l'a signalé : `php artisan route:list --path=admin` est la seule
vérification qui le montre.

L'agent conversationnel est désactivé par défaut (`ai_chat_enabled = false`) et
s'active fiche par fiche. Pour une personne vivante, `ai_chat_mode` reste
`biographical` : l'agent parle *de* la personne, il ne se fait pas passer *pour*
elle. La règle est portée par le schéma, pas seulement par le prompt.

---

## 10. Feuille de route

- [x] **Sprint 1** — Schéma de données, models, seeders, socle multilingue
- [x] **Sprint 2** — Configuration multilingue, tamazight, switcher de langue
- [x] **Sprint 3** — Moteur d'extraction : `hero:search`, agents, persistance
- [x] **Sprint 4** — File des demandes : événement, listener, résolution
- [x] **Sprint 5** — Espace administrateur : demandes, relecture, publication
- [ ] **Sprint 6** — Front public : recherche, fiche héros, i18n, RTL
- [ ] **Sprint 7** — Déploiement (Laravel Forge) et intégration continue
- [ ] **Sprint 8** — Recherche sémantique et agent conversationnel sourcé

---

## 11. Commandes utiles

```bash
php artisan dev                 # serveur + worker + Vite
php artisan wayfinder:generate  # helpers de routes typés, après toute route ajoutée
php artisan route:list --path=admin

php artisan hero:search "Nawal El Moutawakel" --context="athlete championne olympique"
php artisan hero:requests
php artisan hero:requests --status=resolved

php artisan queue:work          # si le worker est lancé à part
php artisan queue:failed
php artisan optimize:clear
```

Vérifier le multilingue :

```php
$c = App\Models\Category::where('slug','sport')->with('translations')->first();
app()->setLocale('zgh');
$c->tr('name');   // ⴰⴷⴷⴰⵍ
```

Vérifier le regroupement des demandes :

```php
App\Events\HeroNotFound::dispatch('Said Aouita');
App\Events\HeroNotFound::dispatch('  SAÏD  AOUITA ');
App\Models\SearchRequest::first()->hits_count;   // 2
```

Déposer un travail depuis tinker — `::dispatch()` seul ne suffit pas, l'objet
`PendingDispatch` reste en vie dans `$_` et son destructeur ne s'exécute jamais :

```php
Bus::dispatch(new App\Jobs\ExtractHeroFromWeb('Touria Chaoui', 'aviatrice'));
```

---

## 12. Structure

```
app/
  Ai/Agents/
    HeroExtractor.php                 fiche structurée (schéma strict)
    BiographyWriter.php               biographie longue, trois langues
  Concerns/HasTranslations.php        traduction : lecture avec fallback, écriture
  Console/Commands/
    SearchHero.php                    le pipeline depuis le terminal
    ListSearchRequests.php            la file depuis le terminal
  Events/HeroNotFound.php             recherche restée sans résultat
  Listeners/RecordSearchRequest.php
  Http/
    Controllers/Admin/
      SearchRequestController.php     la file, et le dépôt du job
      HeroController.php              liste, relecture, relance, publication
    Requests/Admin/UpdateHeroRequest.php
    Middleware/SetLocale.php          résolution de la langue
  Jobs/ExtractHeroFromWeb.php         le pipeline en file d'attente
  Models/                             Hero, Category, SearchRequest, …
  Services/
    WebSearchService.php              recherche web, pertinence, premier filtrage
    ContentCleaner.php                réduction du HTML brut
    HeroResearchService.php           le pipeline, indépendant de son appelant
    HeroPersister.php                 écriture en base, en transaction
config/ai.php                         fournisseurs et modèles
config/locales.php                    langues supportées
database/migrations/                  migrations métier
database/seeders/                     catégories et fiches de démonstration
resources/js/pages/admin/
  requests/index.tsx                  la file, avec sondage auto-arrêté
  heroes/index.tsx                    la liste, filtres et indicateurs
  heroes/edit.tsx                     la relecture, un onglet par langue
routes/web.php                        groupe auth + préfixe /admin
```
