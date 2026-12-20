# ADR 002 : Rappels de rendez-vous par tâche planifiée externe

## Statut
Accepté

## Contexte
Le lot 4b de la réservation V2 demande un rappel à la cliente avant son rendez-vous (e-mail, et SMS si elle l'a accepté).
L'application est une application Next.js sans serveur permanent : Supabase est le backend, l'hébergement cible est Vercel.
Rien dans l'architecture ne s'exécute « tout seul » à heure fixe. Les e-mails partent déjà par Brevo.

## Décision
1. **Une route protégée, appelée par un planificateur externe.** `GET /api/cron/booking-reminders` fait tout le travail
   et exige `Authorization: Bearer <CRON_SECRET>` (comparaison en temps constant, 503 si le secret n'est pas configuré).
   Le workflow GitHub Actions `Booking reminders` l'appelle chaque heure. La route ne dépend pas de ce planificateur :
   Vercel Cron, un cron système ou `pg_cron` conviennent sans changer le code.
2. **Marquer avant d'envoyer.** Chaque réservation porte `reminder_sent_at`. Le traitement pose la marque par une mise à jour
   conditionnelle (`WHERE reminder_sent_at IS NULL`) et n'envoie que s'il a obtenu la ligne : deux passages simultanés
   ne peuvent pas envoyer deux fois. Si tous les canaux échouent, la marque est retirée et le passage suivant réessaie.
   Un déclencheur en base (`trg_bookings_reset_reminder`) retire aussi la marque quand la date ou l'heure change :
   un rendez-vous déplacé, par la cliente ou par le salon, est rappelé pour son nouveau créneau.
3. **Règles pures séparées du transport.** L'échéance (fuseau du salon, délai par salon, garde-fous) et le choix des canaux
   vivent dans `lib/domain/rules/reminderRules.ts` ; `lib/public-booking/reminders.ts` orchestre avec des dépendances
   injectées, ce qui permet de tester le traitement sans base ni fournisseur.
4. **SMS par Brevo, avec consentement.** Même compte que les e-mails (`lib/sms/service.ts`), pas de nouveau fournisseur.
   Un SMS ne part que si le salon a activé l'option **et** si la cliente a coché l'accord sur la page de réservation
   (`bookings.sms_opt_in`). La langue de la réservation est mémorisée (`bookings.locale`) pour écrire le rappel.

## Alternatives écartées
- **Vercel Cron** (`vercel.json`) : le plan gratuit était limité à une exécution par jour au moment de la décision
  (à revérifier), insuffisant pour un délai en heures, et lie la tâche à l'hébergeur.
- **`pg_cron` + `pg_net` dans Supabase** : garde tout côté base mais demande des extensions, un secret stocké en base
  et de la logique d'envoi en SQL ou en Edge Function, hors de l'architecture pages → services → providers.
- **Envoi programmé chez Brevo à la réservation** (`scheduledAt`) : pas de tâche planifiée, mais le rappel partirait
  même après une annulation ou un déplacement, sauf à suivre et annuler chaque message programmé.

## Conséquences

### Positives
- Aucun nouveau service à héberger, aucun nouveau fournisseur.
- Un rappel au plus par rendez-vous, même si le planificateur passe deux fois ou saute un tour.
- Annulations et déplacements pris en compte : l'état est lu au moment de l'envoi.

### Négatives
- La précision dépend de la fréquence du planificateur (une heure) et de la ponctualité de GitHub Actions.
- GitHub ne lance les workflows planifiés que depuis la branche par défaut et peut les suspendre sur un dépôt resté
  longtemps sans activité.
- Un secret de plus à tenir identique à deux endroits (hébergement et GitHub).
- Si le processus s'arrête entre la marque et l'envoi, ce rappel n'est pas renvoyé (choix assumé : mieux vaut un rappel
  manquant qu'un rappel en double).

## Notes
- Mise en route et variables : [docs/CI_CD.md](../CI_CD.md) § 5b. Vérification : [docs/booking/TESTING_BOOKING.md](../booking/TESTING_BOOKING.md) § 2e.
- Aux États-Unis et au Canada, l'expéditeur d'un SMS doit être un numéro enregistré (`BREVO_SMS_SENDER`), pas un nom.

---
Date: 2026-12-20
