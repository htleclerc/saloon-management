# Tester le booking

> Guide pratique pour vérifier le parcours de réservation : page publique sans compte, réservation connectée, extras, acompte, prestation partagée. Toutes les commandes se lancent dans `frontend/`.

---

## 1. Les trois niveaux de test

| Niveau | Commande | Ce qui est couvert | Prérequis |
|--------|----------|--------------------|-----------|
| Unitaires (Vitest) | `npm run test` | Règles de prix et d'acompte, calcul des créneaux, services métier (add-ons, acompte, équipe), validation Zod | Aucun |
| E2E page publique (Playwright, API mockées) | `npx playwright test e2e/public-booking.spec.ts e2e/public-booking-manage.spec.ts e2e/team-schedule.spec.ts` | Parcours complet d'une cliente sur `/book/[slug]` (prestation → extra → styliste → créneau → coordonnées → mentions → confirmation), liste d'attente quand aucun créneau, lien de gestion (déplacer, annuler, délai dépassé, lien inconnu) | Node + Chromium Playwright, variables Supabase factices (voir § 3) |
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
```

---

## 2. Page publique de réservation (sans compte)

Chaque salon a une page publique à l'adresse **`/book/<slug-du-salon>`**, par exemple `https://votre-domaine/book/demo-salon`. Le lien et son QR code sont affichés dans **Configuration > Atelier > Votre lien public de réservation**.

Fonctionnement :
- La page lit `GET /api/public/salons/<slug>` : fiche du salon, règles (acompte, mentions, horaires, intervalle de créneau), prestations actives avec leurs extras, stylistes actives.
- Les créneaux viennent de `GET /api/public/salons/<slug>/availability?date=&duration=&workerId=` et tiennent compte des réservations existantes, des horaires d'ouverture, de la durée totale (prestations + extras) et de la styliste choisie.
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

### 2d. Limitation de débit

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

### 5b. Planning styliste

- Manager / owner : **Équipe → Plannings**. La grille semaine affiche, par styliste et par jour, le nombre de rendez-vous, les heures réservées / libres et une jauge de charge ; « Off » quand la styliste ne travaille pas (son `weeklySchedule`, sinon les horaires d'ouverture du salon). Cliquer un jour met à jour la timeline du dessous, où chaque rendez-vous est un bloc coloré par statut, cliquable vers le détail du rendez-vous. Flèches pour changer de semaine.
- Styliste (rôle `worker`) : entrée **Mon planning** dans le menu. Semaine en 7 cartes avec horaires, rendez-vous (avec « Renfort » quand elle n'est pas la styliste réservée et le nom des collègues sur une prestation partagée) et totaux. Si le compte n'est pas relié à une fiche styliste (lien `users` ↔ `workers.user_id`, sinon même e-mail), un message l'explique.
- Notification : depuis le détail d'un rendez-vous, ajouter une seconde styliste reliée à un compte crée une notification in-app « Nouveau rendez-vous attribué » pour elle (cloche en haut à droite).
- Horaires de travail : bouton **Horaires de travail** sur la page Plannings. Choisir la styliste (ou cocher « Appliquer à toutes »), activer / désactiver chaque jour et saisir les heures. Enregistré dans `workers.weekly_schedule` ; le planning et la réservation en ligne en tiennent compte (une styliste hors de ses heures n'est plus proposée sur le créneau).
- Congés : bouton **Ajouter un congé** (manager, approuvé immédiatement) ou **Demander un congé** depuis « Mon planning » (styliste, en attente). La carte « Congés et demandes » de la page Plannings liste les demandes en attente et les congés à venir, avec approuver / refuser / supprimer ; la styliste reçoit une notification à la décision. Un congé approuvé affiche « Congé » dans la grille et retire la styliste des disponibilités publiques ce jour-là. Un chevauchement avec un congé existant est refusé.
- E2E : `e2e/team-schedule.spec.ts` (mode `demo-local`, données de démo du jour).

---

## 6. Prérequis base de données

Exécuter dans l'ordre sur Supabase :
```
supabase/migrations/20261017_service_addons.sql
supabase/migrations/20261018_booking_deposit.sql
supabase/migrations/20261019_booking_team.sql
supabase/migrations/20261020_public_booking_manage_waitlist.sql
supabase/migrations/20261021_worker_time_off.sql
```
Les seeds `seed_v2.sql` créent le salon `demo-salon` (slug utilisable sur la page publique).

---

## 7. Points connus

- La limitation de débit est en mémoire par processus (voir § 2d) : prévoir une limite au proxy pour un déploiement multi-instances.
- Les e-mails partent en anglais, français ou espagnol selon la langue de la page publique ; la confirmation envoyée par le webhook Stripe est en anglais (la langue n'est pas stockée sur la réservation).
- Les rappels SMS ne sont pas branchés sur les réservations publiques.
- Le remboursement d'un acompte « remboursable » reste une action manuelle du salon (pas de refund Stripe automatique).

**Dernière mise à jour** : 2026-12-19
