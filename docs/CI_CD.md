# CI/CD – développer, tester et livrer en ligne

> Tout le cycle (qualité, tests, build, déploiement, migrations) tourne sur GitHub Actions.
> Aucun poste de développement local n'est nécessaire pour livrer.

## 1. Vue d'ensemble

```
feature / fix ──► push develop ──► CI ──► Deploy preview (Vercel)   ◄── recette
                        │
                        └── PR develop → main ──► CI ──► merge ──► Deploy production (Vercel)
                                                                     └── Database migrations (manuel)
```

| Workflow | Fichier | Déclencheur | Rôle |
|----------|---------|-------------|------|
| **CI** | `.github/workflows/ci.yml` | push / PR sur `develop` et `main` | ESLint (ratchet), `tsc`, Vitest, `next build`, Playwright sur le build de prod |
| **Deploy** | `.github/workflows/deploy.yml` | appelé par CI en fin de pipeline vert sur `develop` (preview) ou `main` (production) ; manuel possible | Build + déploiement Vercel, URL postée en commentaire de commit. Reste vert (« skipped ») tant que les secrets Vercel ne sont pas renseignés |
| **Database migrations** | `.github/workflows/db-migrate.yml` | manuel (`workflow_dispatch`) | Applique `frontend/supabase/migrations/*.sql` manquants, dry run par défaut |

Les commandes exécutées par la CI sont les mêmes qu'en local (`frontend/package.json`) :

```bash
npm run lint:ci       # ESLint, échoue seulement si le nombre d'erreurs dépasse .lint-baseline.json
npm run type-check    # tsc --noEmit (0 erreur attendu)
npm run test          # Vitest
npm run build         # next build
npm run test:e2e:ci   # Playwright (reporter GitHub + HTML), serveur = `next start`
npm run ci            # lint:ci + type-check + test (raccourci)
```

## 2. Qualité : le « ratchet » ESLint

Le code hérite de ~460 erreurs ESLint (surtout `any` dans les providers). Plutôt que de bloquer
toute la CI, `scripts/ci/lint-ratchet.mjs` compare le nombre d'erreurs à `frontend/.lint-baseline.json` :

- plus d'erreurs que la baseline → ❌ la CI échoue et liste les fichiers fautifs ;
- autant → ✅ ;
- moins → ✅ et le script invite à abaisser la baseline : `npm run lint:baseline` (à committer).

Règle d'équipe : **la baseline ne remonte jamais**. Chaque nettoyage la fait descendre.

## 3. Tests E2E en CI

- Le job `build` produit `.next` et le transmet au job `e2e` (artefact), qui lance `next start`
  avec des variables Supabase factices : les suites Playwright mockent toutes les routes `/api/**`.
- Le rapport HTML Playwright est publié en artefact (`playwright-report`, 14 jours) même en cas d'échec.
- En local, `npm run test:e2e` garde le comportement historique (`next dev`, serveur réutilisé).

## 4. Déploiement Vercel

### 4.1 Pré-requis (une fois)

1. Créer le projet sur [vercel.com](https://vercel.com) **sans** lier le dépôt Git (le déploiement est piloté par GitHub Actions)
   ou, si lié, désactiver les déploiements automatiques Git. **Root Directory** du projet : `frontend`.
2. Récupérer les identifiants : `vercel login` puis `vercel link` dans `frontend/` donne `.vercel/project.json`
   (`orgId`, `projectId`). Créer un token sur *Account Settings → Tokens*.
3. Dans Vercel, renseigner les variables d'environnement du projet (onglet *Environments* : `Preview` et `Production`) :

| Variable | Obligatoire | Usage |
|----------|-------------|-------|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | URL du projet Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | Clé anon Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Routes serveur (`/api/public/**`, webhooks) |
| `NEXT_PUBLIC_APP_URL` | ✅ | URL publique (liens e-mail, retour Stripe) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | si acomptes | Paiement des acomptes |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` | si e-mails | Envoi des e-mails de réservation |
| `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` | optionnel | PayPal |
| `CRON_SECRET` | optionnel | Routes `/api/cron/**` |

   Utiliser un projet Supabase **distinct** pour `Preview` (recette) et `Production`.

### 4.2 Secrets et variables GitHub

*Settings → Secrets and variables → Actions* du dépôt :

| Nom | Type | Rôle |
|-----|------|------|
| `VERCEL_TOKEN` | secret | Token Vercel |
| `VERCEL_ORG_ID` | secret | `orgId` de `.vercel/project.json` |
| `VERCEL_PROJECT_ID` | secret | `projectId` de `.vercel/project.json` |
| `STAGING_ALIAS` | variable (optionnelle) | Domaine stable pour la recette, ex. `staging-saloon.vercel.app` ; chaque preview de `develop` y est aliasée |

Créer aussi deux **environments** GitHub (*Settings → Environments*) : `preview` et `production`.
Sur `production`, activer *Required reviewers* : un déploiement production attend alors une approbation
humaine dans l'onglet Actions. Chaque environment porte son secret `DATABASE_URL` (voir §5).

### 4.3 Flux

1. **Développer** : commits sur `develop` (ou une branche + PR vers `develop`). La CI tourne.
2. **Recette** : CI verte sur `develop` → `Deploy` publie une preview Vercel ; l'URL est postée en
   commentaire sur le commit et dans le résumé du run (et sur `STAGING_ALIAS` si défini).
   Appliquer d'abord les migrations sur la base de recette (§5) si le commit en contient.
3. **Livrer** : ouvrir une PR `develop → main`, la CI tourne, merger. CI verte sur `main` → `Deploy production`
   (approbation requise si configurée). Appliquer les migrations production **avant** d'approuver le déploiement.
4. **Rollback** : *Vercel → Deployments → Promote to Production* sur le déploiement précédent, ou
   `Deploy` manuel (`workflow_dispatch`, target `production`) depuis `main` après un `git revert`.

## 5. Migrations de base de données

Les fichiers `frontend/supabase/migrations/*.sql` sont appliqués dans l'ordre alphabétique par
`scripts/ci/migrate.sh`, qui mémorise chaque fichier dans `public.schema_migrations` (créée au premier run).
Les fichiers déjà joués ne sont jamais rejoués ; chaque fichier s'exécute dans sa propre transaction.

1. Secret `DATABASE_URL` sur chaque environment GitHub (`preview`, `production`) : chaîne de connexion
   Postgres du projet Supabase (*Project Settings → Database → Connection string*, mode *Session*, port 5432,
   avec `?sslmode=require`).
2. *Actions → Database migrations → Run workflow* : choisir l'environment, laisser `apply` décoché → **dry run**
   qui liste les fichiers en attente.
3. Relancer avec `apply` coché pour appliquer.

Première exécution sur une base existante : les migrations historiques sont déjà en base. Insérer leurs
noms dans `public.schema_migrations` avant le premier `apply` (une ligne par fichier déjà appliqué),
sinon le dry run les listera comme pendantes.

## 6. Mise en service (checklist)

1. ☐ Secrets GitHub `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` (§4.2). Sans eux, le job Deploy est ignoré proprement.
2. ☐ Environments GitHub `preview` et `production`, chacun avec son secret `DATABASE_URL` ; *Required reviewers* sur `production`.
3. ☐ Variables d'environnement du projet Vercel (§4.1), Root Directory = `frontend`.
4. ☐ Première PR `develop → main` : GitHub n'enregistre les workflows manuels (`Deploy`, `Database migrations`) que lorsqu'ils existent sur la branche par défaut. Le pipeline CI + déploiement preview fonctionne dès `develop`.
5. ☐ Protection de `main` : PR obligatoire, check `CI` requis.
6. ☐ Amorcer `public.schema_migrations` sur les bases existantes (§5).

## 7. Conventions

- Branche de travail : `develop`. `main` = production, protégée (PR obligatoire, CI requise).
- Commits conventionnels (`feat`, `fix`, `docs`, `chore`, `test`…).
- Toute nouvelle migration : un fichier `YYYYMMDD_sujet.sql` **idempotent** (`IF NOT EXISTS`, `DROP POLICY IF EXISTS`…),
  reflété dans `frontend/supabase/schema_v2.sql`.
- Les secrets ne sont jamais committés : `.env*` est ignoré, les valeurs vivent dans Vercel et GitHub.
