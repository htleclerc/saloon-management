# Tester le booking

> Guide pratique pour vérifier le parcours de réservation : page publique sans compte, réservation connectée, extras, acompte, prestation partagée et sa répartition, prestations en pause, rappels. Toutes les commandes se lancent dans `frontend/`.

---

## 1. Les trois niveaux de test

| Niveau | Commande | Ce qui est couvert | Prérequis |
|--------|----------|--------------------|-----------|
| Unitaires (Vitest) | `npm run test` | Règles de prix et d'acompte, calcul des créneaux, catalogue, périodes d'indisponibilité, répartition du revenu, rappels (échéance, canaux, traitement complet sur une base simulée, route protégée), services métier (add-ons, acompte, équipe), validation Zod | Aucun |
| E2E (Playwright, API mockées ou mode `demo-local`) | `npx playwright test e2e/public-booking.spec.ts e2e/public-booking-manage.spec.ts e2e/team-schedule.spec.ts e2e/booking-revenue-split.spec.ts e2e/staff-booking-hours.spec.ts` | Parcours complet d'une cliente sur `/book/[slug]` (prestation → extra → styliste → créneau → coordonnées → mentions → confirmation), catalogue par catégories avec photos et recherche, prestation en pause sur une période, accord pour le rappel SMS, liste d'attente quand aucun créneau, lien de gestion (déplacer, annuler, délai dépassé, lien inconnu), répartition du revenu saisie par le manager et reprise dans le revenu | Node + Chromium Playwright, variables Supabase factices (voir § 3) |
| Manuel sur données réelles | navigateur | Création en base, acompte Stripe, webhook, affichage côté salon | Projet Supabase + migrations, clés Stripe test |

Les tests unitaires du booking :

```
lib/domain/rules/pricingRules.test.ts        totaux, snapshots, acompte
lib/domain/rules/availabilityRules.test.ts   créneaux, stylistes occupées, « n'importe qui », passé, dernière heure de début
lib/services/BookingService.addons.test.ts   extras figés sur la réservation
lib/services/BookingService.deposit.test.ts  règle d'acompte et confirmation au paiement
lib/services/BookingService.team.test.ts     seconde styliste, disponibilité, synchronisation des jonctions
lib/services/ServiceService.addons.test.ts   catalogue d'extras
lib/domain/rules/publicBookingRules.test.ts  annulation / déplacement par la cliente, sort de l'acompte
lib/public-booking/rateLimit.test.ts         limitation de débit des routes publiques
lib/services/WaitlistService.test.ts         liste d'attente (statuts, réservation liée)
lib/domain/rules/catalogRules.test.ts        regroupement par catégorie, recherche, descriptions longues
lib/services/ServiceService.catalog.test.ts  photo et périodes d'indisponibilité d'une prestation
lib/domain/rules/serviceAvailabilityRules.test.ts  périodes, prochaine date ouverte
lib/public-booking/server.closure.test.ts    prestation fermée à la date demandée (page publique)
lib/services/BookingService.closure.test.ts  même refus pour une réservation saisie par le salon
lib/domain/rules/revenueSplitRules.test.ts   parts égales, prorata des heures, total à 100 %
lib/services/BookingService.split.test.ts    enregistrement, remise à zéro, conservation de la répartition
lib/domain/rules/reminderRules.test.ts       échéance du rappel, canaux, numéro et texte du SMS
lib/public-booking/reminders.test.ts         un seul envoi, reprise après échec, salons inactifs
lib/public-booking/reminders.run.test.ts     traitement complet sur une base simulée (filtres, pagination, trace)
lib/email/templates.reminder.test.ts         e-mail de rappel en/fr/es, mentions, ligne d'acompte
app/api/cron/booking-reminders/route.test.ts route protégée par CRON_SECRET (503, 401, 200, 500)
lib/validators/publicBooking.schemas.test.ts langue et accord SMS de la réservation, prestations de la recherche de créneaux
```

---

## 2. Page publique de réservation (sans compte)

Chaque salon a une page publique à l'adresse **`/book/<slug-du-salon>`**, par exemple `https://votre-domaine/book/demo-salon`. Le lien et son QR code sont affichés dans **Configuration > Atelier > Votre lien public de réservation**.

Fonctionnement :
- La page lit `GET /api/public/salons/<slug>` : fiche du salon, règles (acompte, mentions, horaires, intervalle de créneau), prestations actives avec leurs extras, stylistes actives.
- Les créneaux viennent de `GET /api/public/salons/<slug>/availability?date=&duration=&workerId=&serviceIds=` et tiennent compte des réservations existantes, des horaires d'ouverture, de la durée totale (prestations + extras) et de la styliste choisie. Si une des prestations est en pause ce jour-là, la réponse ne contient aucun créneau et un objet `closure` (prestation, période, prochaine date ouverte).
- Catalogue : dès qu'un salon a plusieurs catégories, la première étape montre les catégories (vignette, nombre de styles, prix « à partir de ») puis les prestations de la catégorie, avec photo et description repliable ; une recherche apparaît au-delà de 6 prestations.
- La réservation est créée par `POST /api/public/salons/<slug>/bookings`. Le serveur recalcule prix, durée et acompte, vérifie que le créneau est encore libre (409 sinon), retrouve ou crée la cliente (e-mail ou téléphone), et renvoie une URL de paiement Stripe si un acompte est dû.
- Ces routes utilisent la clé service Supabase côté serveur : `SUPABASE_SERVICE_ROLE_KEY` doit être définie. Le mode `demo-local` (localStorage) ne s'applique pas à la page publique, qui lit toujours Supabase.

Scénario manuel :
1. Dans l'application, aller dans Configuration > Atelier, régler l'acompte (ex. 25 %) et ajouter deux mentions, enregistrer.
2. Configuration > Extras : créer « Lower back » (+30, +60 min). Prestations > modifier une prestation > cocher l'extra.
3. Ouvrir le lien public dans une fenêtre privée (aucune session).
4. Choisir la prestation, l'extra, une styliste, une date : les créneaux déjà pris doivent être barrés.
5. Saisir prénom, nom, téléphone, cocher les mentions, confirmer.
   - Sans fournisseur de paiement configuré : écran « Réservation reçue », acompte signalé « simulé » ou « à encaisser ».
   - Avec Stripe test : redirection vers Checkout, carte `4242 4242 4242 4242`, retour sur `/book/<slug>?deposit=success`.
6. Côté salon, Rendez-vous : la réservation apparaît en `Pending` avec le badge d'acompte ; après le webhook Stripe elle passe en `Confirmed`.
7. Si `BREVO_API_KEY` est définie (ou une clé Brevo propre au salon dans Configuration > E-mails) et que « e-mails de confirmation » est actif : la cliente reçoit « Réservation reçue » avec le lien de gestion, le salon (adresse e-mail du salon) reçoit « Nouvelle réservation en ligne ». Quand l'acompte est payé, le webhook envoie « Rendez-vous confirmé ».

### 2b. Lien de gestion cliente (annuler / déplacer)

Chaque réservation porte un jeton secret (`bookings.manage_token`). Le lien **`/book/<slug>/manage/<token>`** est affiché à la confirmation et envoyé par e-mail.

- `GET /api/public/salons/<slug>/manage/<token>` : détail du rendez-vous et ce que la cliente peut encore faire (`canCancel`, `canReschedule`, `blockedReason` : `past`, `tooLate`, `status`).
- `POST .../manage/<token>/reschedule` `{ date, time }` : vérifie le délai, la fenêtre de réservation et la disponibilité (la réservation elle-même ne bloque pas son nouveau créneau), puis déplace. Un rendez-vous `Confirmed` repasse en `Rescheduled` pour que le salon le reconfirme.
- `POST .../manage/<token>/cancel` `{ reason? }` : passe en `Cancelled`, renseigne `cancelled_at` et `cancellation_reason`. Sort de l'acompte renvoyé dans `depositOutcome` : `refundable` (délai respecté), `kept` (annulation tardive), `dropped` (jamais payé), `none`.
- Le délai se règle dans Configuration > Atelier > « Délai d'annulation en ligne (heures) » (`salon_settings.cancellation_hours`, défaut 24, 0 = jusqu'au début du rendez-vous).

Scénario manuel : réserver depuis la page publique, ouvrir le lien de gestion, déplacer vers un autre créneau (le créneau initial doit redevenir libre pour les autres clientes), puis annuler ; vérifier côté salon le statut et l'historique « cancelled / rescheduled » (`interaction_history`, `user_code = PUBLIC`).

### 2c. Liste d'attente

Quand aucun créneau n'est libre à la date choisie, la page publique propose « Rejoindre la liste d'attente » (prénom, nom, téléphone, e-mail). `POST /api/public/salons/<slug>/waitlist` crée une ligne `booking_waitlist` (prestations, extras, styliste souhaitée, durée et prix recalculés, cliente retrouvée ou créée).

Côté salon : Rendez-vous > bouton **Liste d'attente** (`/appointments/waitlist`). Statuts : en attente → contactée → réservée (avec le numéro du rendez-vous créé) ou annulée. En mode `demo-local` la liste vit dans le navigateur ; les demandes publiques, elles, arrivent toujours dans Supabase.

### 2d. Prestation en pause sur une période

Prestations > modifier une prestation > **Périodes d'indisponibilité** : ajouter une période (début, fin, motif facultatif) et enregistrer (`services.unavailable_periods`).

- Page publique : la prestation porte une mention « Non disponible du … au … » ; sur une date de la période, aucun créneau n'est proposé, un message nomme la prestation et un bouton saute à la première date ouverte. La liste d'attente n'est pas proposée ces jours-là.
- Le serveur refuse aussi la date à la création, au déplacement par le lien de gestion et à l'inscription en liste d'attente (`409`), et `BookingService` la refuse pour une réservation saisie par le salon.

Scénario manuel : mettre une prestation en pause sur la semaine prochaine, ouvrir la page publique, choisir la prestation puis une date de cette semaine ; vérifier le message et le saut à la date de reprise.

### 2e. Rappels de rendez-vous

Réglages dans **Configuration > Atelier > Rappels de rendez-vous** : délai (2 à 72 h avant, 24 h par défaut) et « Rappeler aussi par SMS ». Quand le SMS est activé, la page publique affiche une case d'accord à l'étape coordonnées ; seules les clientes qui la cochent reçoivent un SMS.

- `GET /api/cron/booking-reminders` avec l'en-tête `Authorization: Bearer <CRON_SECRET>` envoie les rappels dus et répond par un décompte : `checked`, `due`, `emailed`, `texted`, `skipped` (aucun canal possible), `failed` (réessayé au passage suivant). Sans `CRON_SECRET` la route répond `503`, avec un mauvais secret `401`.
- Un rappel est dû quand le rendez-vous est `Confirmed` (ou `Pending` sans acompte en attente), commence dans moins que le délai du salon et dans plus d'une heure (heure du salon, `salons.timezone`), et n'a pas été pris dans l'heure qui précède.
- Chaque rendez-vous n'est rappelé qu'une fois (`bookings.reminder_sent_at`) ; l'envoi laisse une ligne `reminder_sent` dans `interaction_history`. Si le rendez-vous est déplacé (date ou heure), un déclencheur en base vide `reminder_sent_at` : il sera rappelé pour son nouveau créneau.
- L'e-mail reprend les détails, les mentions du salon et le lien de gestion, dans la langue de la réservation (`bookings.locale`). Le SMS passe par le même compte Brevo que les e-mails (crédits SMS nécessaires, `BREVO_SMS_SENDER`).

Scénario manuel (base de recette, `CRON_SECRET` défini) : réserver un créneau pour demain à la même heure avec une adresse e-mail, attendre une heure (ou mettre `created_at` deux heures en arrière en base), puis

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<recette>/api/cron/booking-reminders
```

La réponse doit compter `emailed: 1` ; un second appel ne renvoie plus rien pour ce rendez-vous. Le planificateur (workflow *Booking reminders*) est décrit dans [CI_CD.md](../CI_CD.md) § 5b.

### 2f. Limitation de débit

Les routes publiques refusent au-delà de 120 lectures par minute et 10 écritures par 10 minutes par adresse IP (`429`, en-tête `Retry-After`). La fenêtre est en mémoire par processus : sur un déploiement multi-instances ou serverless, ajouter une limite au niveau du proxy ou du WAF.

---

## 3. Lancer le test E2E de la page publique

Le test mocke les trois routes API : pas besoin de Supabase ni de Stripe, mais le serveur Next doit démarrer, et le middleware exige des variables Supabase (des valeurs factices suffisent).

```bash
cd frontend
npm install
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy \
  npx playwright test e2e/public-booking.spec.ts e2e/public-booking-manage.spec.ts e2e/team-schedule.spec.ts
```

Playwright démarre `npm run dev` tout seul (voir `playwright.config.ts`). Pour voir le navigateur : ajouter `--headed`, ou `--ui`.

Ce que le test vérifie : sélection d'une prestation, ajout d'un extra, choix d'une styliste, créneau indisponible désactivé, total recalculé (240 + 30 = 270), bouton bloqué tant que les mentions ne sont pas cochées, libellé « payer l'acompte 67,50 », écran de confirmation, et le corps exact envoyé à l'API.

---

## 4. Tester l'acompte avec Stripe en mode test

1. `.env.local` : `PAYMENT_PROVIDERS=stripe`, `STRIPE_SECRET_KEY=sk_test_...`, `STRIPE_WEBHOOK_SECRET=whsec_...`.
2. Rediriger les webhooks vers la machine locale :
   ```bash
   stripe listen --forward-to localhost:3000/api/payment/webhook/stripe
   ```
   et copier le `whsec_` affiché dans `STRIPE_WEBHOOK_SECRET`.
3. Réserver depuis la page publique ou depuis `/appointments/book` en tant que cliente connectée.
4. Payer avec `4242 4242 4242 4242` (succès) ou `4000 0000 0000 9995` (refus).
5. Vérifier en base : `bookings.deposit_status = 'paid'`, `status = 'Confirmed'`, une ligne `interaction_history` « deposit_paid », et une ligne `payment_events` pour l'idempotence.

Événements Stripe écoutés : `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`. Les sessions portent `metadata.kind = booking_deposit` et `metadata.booking_id`.

---

## 5. Réservation connectée (cliente avec compte ou salon)

- Cliente connectée : `/appointments/book`. Salon listé avec ville et adresse (auto-sélection s'il n'y en a qu'un), prestations + extras, styliste ou « n'importe qui », date, récapitulatif avec mentions et acompte. En mode `demo-local` l'acompte est simulé ; sinon redirection Stripe.
- Salon (manager ou owner) : même page, l'étape cliente en premier, pas d'acompte.
- Rendez-vous > détail : ajouter une seconde styliste (prestation longue). Une styliste déjà prise sur le créneau est refusée avec un message.
- Rendez-vous > détail > **Répartition du revenu** (dès deux stylistes, owner ou manager) : parts égales par défaut ; « Modifier la répartition » permet de saisir un pourcentage par styliste (total 100 %, montants affichés), « Parts égales » remet à zéro, « Au prorata des heures » calcule les pourcentages à partir des heures saisies. La répartition est gardée tant que l'équipe ne change pas et pré-remplit les parts lors de la création du revenu depuis le rendez-vous (`/income/add?booking=<id>`). E2E : `e2e/booking-revenue-split.spec.ts`.

### 5b. Planning styliste

- Manager / owner : **Équipe → Plannings**. La grille semaine affiche, par styliste et par jour, le nombre de rendez-vous, les heures réservées / libres et une jauge de charge ; « Off » quand la styliste ne travaille pas (son `weeklySchedule`, sinon les horaires d'ouverture du salon). Cliquer un jour met à jour la timeline du dessous, où chaque rendez-vous est un bloc coloré par statut, cliquable vers le détail du rendez-vous. Flèches pour changer de semaine.
- Styliste (rôle `worker`) : entrée **Mon planning** dans le menu. Semaine en 7 cartes avec horaires, rendez-vous (avec « Renfort » quand elle n'est pas la styliste réservée et le nom des collègues sur une prestation partagée) et totaux. Si le compte n'est pas relié à une fiche styliste (lien `users` ↔ `workers.user_id`, sinon même e-mail), un message l'explique.
- Notification : depuis le détail d'un rendez-vous, ajouter une seconde styliste reliée à un compte crée une notification in-app « Nouveau rendez-vous attribué » pour elle (cloche en haut à droite).
- Horaires de travail : bouton **Horaires de travail** sur la page Plannings. Choisir la styliste (ou cocher « Appliquer à toutes »), activer / désactiver chaque jour et saisir les heures. Enregistré dans `workers.weekly_schedule` ; le planning et la réservation en ligne en tiennent compte (une styliste hors de ses heures n'est plus proposée sur le créneau).
- Congés : bouton **Ajouter un congé** (manager, approuvé immédiatement) ou **Demander un congé** depuis « Mon planning » (styliste, en attente). La carte « Congés et demandes » de la page Plannings liste les demandes en attente et les congés à venir, avec approuver / refuser / supprimer ; la styliste reçoit une notification à la décision. Un congé approuvé affiche « Congé » dans la grille et retire la styliste des disponibilités publiques ce jour-là. Un chevauchement avec un congé existant est refusé.
- E2E : `e2e/team-schedule.spec.ts` (mode `demo-local`, données de démo du jour).

### 5c. Réservation par le salon et horaires des stylistes

- **Rendez-vous → Nouveau rendez-vous**, étape « Choisissez une date et une heure » : les créneaux sont calculés par `AvailabilityService.getDaySlots` (horaires d'ouverture du salon et intervalle `bookingSlotDuration`, horaires hebdomadaires et congés approuvés des stylistes choisies, rendez-vous existants, durée des prestations et extras). Un créneau pris est grisé et barré ; « Le salon est fermé à cette date » un jour de fermeture ; « Aucun créneau libre… » quand aucune des stylistes choisies n'est disponible. Sous la date, une ligne par styliste choisie rappelle ses heures (« Nadine : travaille de 10:00 à 14:00 ») ou son congé avec le motif.
- Avec « N'importe quelle professionnelle », un créneau est proposé dès qu'une styliste en service est libre. Avec deux stylistes (prestation partagée), seuls les créneaux où toutes sont libres sont proposés.
- En modification d'un rendez-vous, son propre créneau reste disponible et son équipe est reprise une fois les stylistes chargées.
- Garde-fou service : `BookingService` refuse une création, un déplacement (`update` avec `date`, `time`, `duration` ou `workerIds`) ou l'ajout d'une styliste (`setWorkers`) hors de ses heures ou pendant un congé, avec un message explicite (« Nadine works 10:00-14:00 on 2026-10-19 », « Kevine is off on 2026-10-19 (Holiday) »). La page affiche ce message en erreur au lieu d'un faux succès.
- Tests : `lib/domain/rules/scheduleRules.hours.test.ts`, `lib/services/AvailabilityService.test.ts`, `lib/services/BookingService.hours.test.ts` ; E2E `e2e/staff-booking-hours.spec.ts` (mode `demo-local`, congé injecté dans `saloon-data`).

---

## 6. Prérequis base de données

Exécuter dans l'ordre sur Supabase :
```
supabase/migrations/20261017_service_addons.sql
supabase/migrations/20261018_booking_deposit.sql
supabase/migrations/20261019_booking_team.sql
supabase/migrations/20261020_public_booking_manage_waitlist.sql
supabase/migrations/20261021_worker_time_off.sql
supabase/migrations/20261220_service_photos.sql
supabase/migrations/20261221_service_unavailability.sql
supabase/migrations/20261222_booking_revenue_split.sql
supabase/migrations/20261223_booking_reminders.sql
```
Le workflow *Database migrations* les applique dans cet ordre ([CI_CD.md](../CI_CD.md) § 5). Les quatre dernières ajoutent seulement des colonnes : l'application déployée avant elles reste utilisable, sans enregistrer les nouvelles données.
Les seeds `seed_v2.sql` créent le salon `demo-salon` (slug utilisable sur la page publique).

---

## 7. Points connus

- La limitation de débit est en mémoire par processus (voir § 2f) : prévoir une limite au proxy pour un déploiement multi-instances.
- Les e-mails partent en anglais, français ou espagnol selon la langue de la page publique, mémorisée sur la réservation (`bookings.locale`) : la confirmation du webhook Stripe et le rappel l'utilisent. Les réservations antérieures à la migration `20261223` restent en anglais.
- Rappels : les réservations saisies par le salon sont rappelées par e-mail si la cliente a une adresse ; le SMS demande l'accord donné sur la page publique. L'envoi réel de SMS n'a été vérifié que par tests automatisés (fournisseur simulé) : à valider avec un compte Brevo crédité, et un numéro expéditeur pour les États-Unis et le Canada.
- Le planificateur GitHub ne tourne que depuis la branche par défaut et peut avoir quelques minutes de retard ; un passage manqué est rattrapé au suivant.
- Photos de prestation : la migration `20261220` crée le bucket public `services` et ses règles ; si elle affiche « Storage bucket "services" not configured », créer ce bucket public à la main (Supabase > Storage). Comme pour les autres buckets, tout compte connecté peut y écrire : à resserrer avec la consolidation RLS.
- Les quatre migrations de décembre ont été jouées sur un PostgreSQL 16 local (script `scripts/ci/migrate.sh`, rejouables, tables touchées identiques à une installation neuve depuis `schema_v2.sql`), pas encore sur un projet Supabase.
- Le remboursement d'un acompte « remboursable » reste une action manuelle du salon (pas de refund Stripe automatique).

**Dernière mise à jour** : 2026-12-20
